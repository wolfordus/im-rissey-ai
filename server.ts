import dotenv from "dotenv";
dotenv.config();

import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createServer as createViteServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

// Audio transcription and TTS require v1beta.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: "API key is not configured yet. Check Settings > Secrets.",
    };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "Invalid or unauthorized API key. Please check Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429")) {
    if (lower.includes("per day") || lower.includes("per_day") || lower.includes("daily")) {
      return {
        status: 429,
        message: "Daily free-tier limit reached (10 requests/day). Retry after reset or upgrade your API key in Settings > Secrets.",
      };
    }
    return {
      status: 429,
      message: "Rate limit reached. Please wait a few seconds and try again.",
    };
  }
  return {
    status: 500,
    message: raw.length > 260 ? raw.slice(0, 260) : raw,
  };
}

function isRetryableGeminiError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    raw.includes("api_key_invalid") ||
    raw.includes("permission_denied") ||
    raw.includes("403") ||
    raw.includes("invalid_argument") ||
    raw.includes("400")
  ) {
    return false;
  }
  return (
    raw.includes("429") ||
    raw.includes("resource_exhausted") ||
    raw.includes("rate") ||
    raw.includes("quota") ||
    raw.includes("503") ||
    raw.includes("500") ||
    raw.includes("unavailable") ||
    raw.includes("overloaded") ||
    raw.includes("timed out") ||
    raw.includes("timeout")
  );
}

const delayMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function withCallTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function createSmartTextInteraction(
  params: Record<string, unknown>,
  options: { thinkingLevel?: "minimal" | "low" | "medium"; timeoutMs?: number } = {}
): Promise<{ output_text?: string }> {
  const thinkingLevel = options.thinkingLevel ?? "low";
  const timeoutMs = options.timeoutMs ?? 25000;
  const baseGenConfig =
    params.generation_config && typeof params.generation_config === "object"
      ? (params.generation_config as Record<string, unknown>)
      : {};

  const attempts: Array<{ model: string; thinking: "minimal" | "low" | "medium"; waitBeforeMs: number; timeout: number }> = [
    { model: "gemini-3.5-flash-lite", thinking: "minimal", waitBeforeMs: 0, timeout: timeoutMs },
    { model: "gemini-3.5-flash-lite", thinking: "minimal", waitBeforeMs: 1200, timeout: Math.max(timeoutMs, 25000) },
    { model: "gemini-helium", thinking: thinkingLevel, waitBeforeMs: 600, timeout: Math.max(timeoutMs, 28000) },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.waitBeforeMs > 0) {
      await delayMs(attempt.waitBeforeMs);
    }
    try {
      const payload = {
        ...params,
        model: attempt.model,
        generation_config: {
          ...baseGenConfig,
          thinking_level: attempt.thinking,
        },
      } as unknown as Parameters<typeof ai.interactions.create>[0];
      const result = await withCallTimeout(
        ai.interactions.create(payload),
        attempt.timeout,
        attempt.model
      );
      return result as { output_text?: string };
    } catch (err) {
      lastErr = err;
      if (!isRetryableGeminiError(err) || i === attempts.length - 1) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[gemini] ${attempt.model} failed (attempt ${i + 1}/${attempts.length}), falling back:`, msg.slice(0, 140));
    }
  }
  throw lastErr;
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  "wikimedia.org",
  "staticflickr.com",
  "openverse.org",
  "rawpixel.com",
  "stocksnap.io",
  "pexels.com",
];

function isAllowedMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    const ok = ALLOWED_MEDIA_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
    return ok ? parsed : null;
  } catch {
    return null;
  }
}

const JUNK_TITLE_REGEX =
  /\b(logo|icon|map|chart|diagram|graph|flag|coat of arms|emblem|stamp|poster|book|cover|page|pdf|svg|vector|sketch|cartoon|drawing|painting|engraving|grave|tomb|plaque|sign|banner|screenshot|wiki)\b/i;

export interface RealPhotoResult {
  url: string;
  proxyUrl: string;
  title: string;
  width: number;
  height: number;
  source: "wikimedia" | "openverse";
}

async function searchWikimediaPhotos(query: string, limit = 6): Promise<RealPhotoResult[]> {
  try {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("generator", "search");
    url.searchParams.set("gsrnamespace", "6");
    url.searchParams.set("gsrlimit", String(Math.min(18, limit * 3)));
    url.searchParams.set("gsrsearch", `${query} filetype:bitmap`);
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|size|mime");
    url.searchParams.set("iiurlwidth", "1080");
    url.searchParams.set("format", "json");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url.toString(), {
      headers: { "User-Agent": "RisseyIAStudio/1.0 (https://rissey.studio)" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];

    const data: any = await resp.json();
    const pages = Object.values(data?.query?.pages || {}) as any[];
    pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));

    const results: RealPhotoResult[] = [];
    for (const p of pages) {
      const info = p?.imageinfo?.[0];
      if (!info) continue;
      const title = String(p.title || "").replace(/^File:/i, "").replace(/\.[^.]+$/, "");
      if (JUNK_TITLE_REGEX.test(title)) continue;
      const mime = String(info.mime || "");
      if (mime !== "image/jpeg" && mime !== "image/png" && mime !== "image/webp") continue;
      const width = Number(info.thumbwidth || info.width || 0);
      const height = Number(info.thumbheight || info.height || 0);
      if (width < 480 || height < 320) continue;
      const rawUrl = String(info.thumburl || info.url || "");
      if (!isAllowedMediaUrl(rawUrl)) continue;
      results.push({
        url: rawUrl,
        proxyUrl: `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`,
        title,
        width,
        height,
        source: "wikimedia",
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchOpenversePhotos(query: string, limit = 6): Promise<RealPhotoResult[]> {
  try {
    const url = new URL("https://api.openverse.org/v1/images/");
    url.searchParams.set("q", query);
    url.searchParams.set("page_size", String(Math.min(18, limit * 3)));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url.toString(), {
      headers: { "User-Agent": "RisseyIAStudio/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];

    const data: any = await resp.json();
    const items: any[] = Array.isArray(data?.results) ? data.results : [];
    const results: RealPhotoResult[] = [];
    for (const item of items) {
      const title = String(item?.title || "");
      if (JUNK_TITLE_REGEX.test(title)) continue;
      if (/\b(graffiti|stencil|mural|meme|clipart|illustration)\b/i.test(title)) continue;
      const rawUrl = String(item?.url || "");
      if (!isAllowedMediaUrl(rawUrl)) continue;
      const width = Number(item?.width || 800);
      const height = Number(item?.height || 600);
      if (width < 400 || height < 300) continue;
      results.push({
        url: rawUrl,
        proxyUrl: `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`,
        title: title || query,
        width,
        height,
        source: "openverse",
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchRealPhotos(query: string, limit = 6): Promise<RealPhotoResult[]> {
  const clean = query.trim();
  if (!clean) return [];
  const [wiki, open] = await Promise.all([
    searchWikimediaPhotos(clean, limit),
    searchOpenversePhotos(clean, limit),
  ]);
  const combined: RealPhotoResult[] = [];
  const seen = new Set<string>();
  for (const item of [...wiki, ...open]) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    combined.push(item);
    if (combined.length >= limit) break;
  }
  return combined;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "rissey-ia" });
  });

  // Free Real-World Stock Photo Search (Wikimedia Commons + Openverse)
  app.get("/api/media/search", async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || "").trim();
      const limit = Math.max(1, Math.min(12, Number(req.query.limit) || 8));
      if (!q) {
        res.status(400).json({ error: "Search query is required." });
        return;
      }
      const photos = await searchRealPhotos(q, limit);
      res.json({ query: q, photos });
    } catch {
      res.status(500).json({ error: "Could not search photos right now." });
    }
  });

  // Safe Allowlisted CORS Image Proxy (keeps Canvas untainted for WebM export!)
  app.get("/api/media/proxy", async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.query.url || "");
      const parsed = isAllowedMediaUrl(rawUrl);
      if (!parsed) {
        res.status(400).send("Disallowed media host.");
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const upstream = await fetch(parsed.toString(), {
        headers: { "User-Agent": "RisseyIAStudio/1.0 (https://rissey.studio)" },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!upstream.ok) {
        res.status(upstream.status).send("Upstream media unavailable.");
        return;
      }

      const contentType = upstream.headers.get("content-type") || "image/jpeg";
      if (!contentType.startsWith("image/") && !contentType.startsWith("video/")) {
        res.status(415).send("Unsupported media type.");
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      res.setHeader("Content-Type", contentType);
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).send("Failed to load image.");
    }
  });

  // 1. Idea / Script -> Full Multi-Scene ANIMATED CHARACTER Video Storyboard!
  app.post("/api/ai/script-to-video", async (req: Request, res: Response) => {
    try {
      const {
        prompt,
        mode = "idea",
        platform = "TikTok",
        durationSec = 60,
        tone = "Engaging & Crisp",
        language = "English",
        aspectRatio = "9:16",
        visualStyle = "cartoon",
      } = req.body ?? {};

      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ error: "Please enter an idea or script first." });
        return;
      }

      const targetDur = Math.max(20, Math.min(120, Number(durationSec) || 60));
      // Relaxed, kid-friendly storytelling pace (~2.1 words/sec + ~0.24s natural pause between speakers)
      const sceneCount =
        targetDur <= 25
          ? 5
          : targetDur <= 35
          ? 7
          : targetDur <= 50
          ? 9
          : targetDur <= 65
          ? 11
          : targetDur <= 95
          ? 15
          : Math.min(20, Math.max(17, Math.round(targetDur / 6.3)));
      const pauseBudgetSec = sceneCount * 0.22;
      const speechBudgetSec = Math.max(15, targetDur - pauseBudgetSec);
      const minTotalWords = Math.round(speechBudgetSec * 2.15);
      const wordsPerSceneMin = Math.max(8, Math.floor((minTotalWords / sceneCount) * 0.85));
      const wordsPerSceneMax = Math.max(wordsPerSceneMin + 4, Math.ceil((minTotalWords / sceneCount) * 1.18));
      const avgSceneSec = Number((targetDur / sceneCount).toFixed(1));
      const chosenStyle = "blocky";

      const actionEnum = [
        "talking", "waving", "walking", "sitting-sad", "giving", "receiving", "cheering",
        "pointing", "shrugging", "thinking", "working-laptop", "holding-phone", "eating",
        "shocked", "laughing", "sleeping", "crying", "arguing",
      ];
      const emotionEnum = ["neutral", "happy", "sad", "shocked", "angry", "kind", "tired", "determined"];
      const propEnum = [
        "none", "food-bag", "coffee-cup", "money", "phone", "laptop", "controller", "umbrella",
        "heart", "trophy", "mic", "sign-help", "book", "soccer-ball", "bouquet", "coin",
      ];
      const bgEnum = [
        "city-street-rain", "city-street-day", "small-town", "park-bench", "cafe-shop",
        "bedroom-desk", "office-work", "gym-training", "kitchen-warm", "stage-spotlight",
        "stadium-field", "school-hall", "rooftop-sunset", "snow-night", "car-road",
      ];

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "You are a creative 3D Blocky Town animated storyteller crafting fun, crystal-clear, kid-friendly viral Shorts tailored completely to the user's topic!\n" +
          "1. Plan `storyOutline` first in crisp 1-sentence beats (premise, goal, conflict, twist, payoff) with clear cause-and-effect.\n" +
          "2. Define 2–3 visually UNMISTAKABLE characters ONCE inside `cast` (different shirt colors, hair colors, hairstyles, skin tones, accessories). cast[0] is the Main Character.\n" +
          `3. Output EXACTLY ${sceneCount} scenes totaling ~${targetDur}s (~${avgSceneSec}s each). Each scene's \`narration\` MUST be ${wordsPerSceneMin}–${wordsPerSceneMax} easy, natural spoken words (at least ${minTotalWords} words total!).\n` +
          "4. Stay in the same `background` for 2–4 consecutive scenes instead of teleporting every line; use a natural spoken cue when changing location.\n" +
          "5. Alternate `speakerId` between consecutive scenes during dialogue so the camera cuts back and forth smoothly.\n" +
          "6. Use exciting `effect` values on at least 60% of scenes ('coins', 'confetti', 'sparkles', 'speed-lines', 'hearts', 'rain', 'steam', 'snow') matching what happens.\n" +
          "7. NEVER repeat the same `speakerAction` on two consecutive scenes; pick energetic movement matching the line & emotion.\n" +
          "8. Vary `cameraAngle` ('wide' establishing, 'closeup' reactions, 'two-shot' reveals, 'pan-follow' walking/action).\n" +
          "9. When the topic involves stats/money/ranks/levels/scores/IQ/followers/prices, set `speakerStat` / `listenerStat` to a short value (e.g. '$10M', '$0', 'LVL 99', 'BRONZE I') and `statColor` ('#10b981' good, '#ef4444' bad, '#facc15' legend, '#38bdf8' IQ/tech). Never put a character's name as a stat; leave \"\" otherwise.",
        input:
          mode === "script"
            ? `Direct this script as EXACTLY ${sceneCount} clear Blocky Town scenes (~${targetDur}s, ~${wordsPerSceneMin}-${wordsPerSceneMax} words/scene) for ${platform} in ${language} (${tone}):\n\n${prompt.trim()}`
            : `Create a funny, crystal-clear ${sceneCount}-scene, ${targetDur}-second ${platform} Blocky Town animated story (${language}, ${tone}). Write at least ${minTotalWords} spoken words total (~${wordsPerSceneMin}-${wordsPerSceneMax} words/scene) about:\n\n${prompt.trim()}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              storyOutline: {
                type: "object",
                properties: {
                  worldRule: { type: "string" },
                  protagonistGoal: { type: "string" },
                  conflict: { type: "string" },
                  twistOrConsequence: { type: "string" },
                  payoff: { type: "string" },
                },
                required: ["worldRule", "protagonistGoal", "conflict", "twistOrConsequence", "payoff"],
              },
              title: { type: "string" },
              caption: { type: "string" },
              hashtags: { type: "array", items: { type: "string" } },
              recommendedMusic: { type: "string", enum: ["warm", "piano", "pulse", "none"] },
              cast: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    role: { type: "string" },
                    skinHex: { type: "string" },
                    shirtHex: { type: "string" },
                    pantsHex: { type: "string" },
                    hairHex: { type: "string" },
                    hairStyle: { type: "string", enum: ["short", "spiky", "long", "curly", "bald", "bun"] },
                    accessory: {
                      type: "string",
                      enum: ["none", "beanie", "cap", "glasses", "headphones", "crown", "scarf", "tie", "beard", "hat-fedora"],
                    },
                  },
                  required: ["id", "name", "role", "skinHex", "shirtHex", "pantsHex", "hairHex", "hairStyle", "accessory"],
                },
              },
              scenes: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    durationSec: { type: "number" },
                    narration: { type: "string" },
                    background: { type: "string", enum: bgEnum },
                    timeOfDay: { type: "string", enum: ["day", "sunset", "night"] },
                    cameraAngle: { type: "string", enum: ["wide", "medium", "closeup", "two-shot", "pan-follow"] },
                    effect: {
                      type: "string",
                      enum: ["none", "rain", "snow", "sparkles", "confetti", "hearts", "coins", "speed-lines", "steam"],
                    },
                    transition: { type: "string", enum: ["punch", "flash", "slide", "fade"] },
                    speakerId: { type: "string" },
                    listenerId: { type: "string" },
                    speakerAction: { type: "string", enum: actionEnum },
                    listenerAction: { type: "string", enum: actionEnum },
                    speakerEmotion: { type: "string", enum: emotionEnum },
                    listenerEmotion: { type: "string", enum: emotionEnum },
                    speakerProp: { type: "string", enum: propEnum },
                    listenerProp: { type: "string", enum: propEnum },
                    speakerStat: { type: "string" },
                    listenerStat: { type: "string" },
                    statColor: { type: "string" },
                  },
                  required: [
                    "label", "durationSec", "narration", "background", "timeOfDay",
                    "cameraAngle", "effect", "transition", "speakerId", "speakerAction",
                    "speakerEmotion", "speakerProp",
                  ],
                },
              },
            },
            required: ["storyOutline", "title", "caption", "hashtags", "recommendedMusic", "cast", "scenes"],
          },
        },
      },
      { thinkingLevel: "low", timeoutMs: 28000 }
      );

      const parsed = safeJsonParse<Record<string, any>>(interaction.output_text, {});
      if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        res.status(502).json({ error: "Could not parse the generated storyboard. Please try again." });
        return;
      }

      const distinctShirts = ["#dc2626", "#2563eb", "#10b981", "#f59e0b", "#9333ea", "#ec4899", "#0d9488", "#ea580c"];
      const distinctHairs = ["#18181b", "#d97706", "#7c2d12", "#facc15", "#475569", "#991b1b"];
      const distinctSkins = ["#f1c27d", "#8d5524", "#e0ac69", "#c68642", "#ffdbac", "#5c3824"];
      const distinctHairStyles = ["spiky", "long", "curly", "bun", "short", "bald"];
      const distinctAccessories = ["headphones", "glasses", "cap", "beanie", "scarf", "tie", "crown"];
      const validHex = (v: unknown, fb: string) =>
        typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : fb;

      // Normalize & guarantee visually distinct cast profiles ONCE
      const rawCast: any[] = Array.isArray(parsed.cast) && parsed.cast.length > 0
        ? parsed.cast
        : [
            { id: "hero", name: "Alex", role: "Main" },
            { id: "friend", name: "Maya", role: "Friend" },
          ];
      const usedShirts = new Set<string>();
      const usedStyles = new Set<string>();
      const castProfiles = rawCast.map((c, i) => {
        let shirtHex = validHex(c.shirtHex, distinctShirts[i % distinctShirts.length]).toLowerCase();
        if (usedShirts.has(shirtHex)) {
          shirtHex = distinctShirts.find((col) => !usedShirts.has(col.toLowerCase())) || distinctShirts[i % distinctShirts.length];
        }
        usedShirts.add(shirtHex);
        let hairStyle = String(c.hairStyle || distinctHairStyles[i % distinctHairStyles.length]);
        if (usedStyles.has(hairStyle)) {
          hairStyle = distinctHairStyles.find((hs) => !usedStyles.has(hs)) || distinctHairStyles[i % distinctHairStyles.length];
        }
        usedStyles.add(hairStyle);
        return {
          id: String(c.id || `char-${i}`).trim(),
          name: String(c.name || (i === 0 ? "Alex" : "Maya")).trim(),
          role: i === 0 ? "Main" : String(c.role || "Supporting").trim(),
          skinHex: validHex(c.skinHex, distinctSkins[i % distinctSkins.length]),
          shirtHex,
          pantsHex: validHex(c.pantsHex, i % 2 === 0 ? "#1e293b" : "#1d3557"),
          hairHex: validHex(c.hairHex, distinctHairs[i % distinctHairs.length]),
          hairStyle,
          accessory:
            c.accessory && c.accessory !== "none"
              ? String(c.accessory)
              : i > 0
              ? distinctAccessories[i % distinctAccessories.length]
              : "none",
          scale: i === 0 ? 1.02 : i % 2 === 1 ? 0.94 : 1.07,
        };
      });
      const findCast = (idOrName: unknown, fallbackIdx = 0) => {
        const needle = String(idOrName || "").trim().toLowerCase();
        if (needle) {
          const hit = castProfiles.find(
            (p) => p.id.toLowerCase() === needle || p.name.toLowerCase() === needle
          );
          if (hit) return hit;
        }
        return castProfiles[Math.min(fallbackIdx, castProfiles.length - 1)];
      };
      const protagonistId = castProfiles[0].id;
      const cleanStat = (raw: unknown, charName: string) => {
        const s = String(raw || "").trim().slice(0, 18);
        if (!s || s.toLowerCase() === charName.toLowerCase()) return "";
        return s;
      };

      const actionVarietyByEmotion: Record<string, string[]> = {
        happy: ["cheering", "waving", "laughing", "walking", "giving", "pointing"],
        kind: ["waving", "giving", "receiving", "walking", "pointing"],
        sad: ["sitting-sad", "crying", "shrugging", "thinking", "walking"],
        shocked: ["shocked", "shrugging", "pointing", "arguing"],
        angry: ["arguing", "pointing", "shocked", "walking"],
        determined: ["pointing", "walking", "cheering", "giving", "arguing"],
        tired: ["thinking", "shrugging", "sitting-sad", "holding-phone"],
        neutral: ["walking", "pointing", "shrugging", "thinking", "waving", "holding-phone"],
      };
      const angleCycle = ["wide", "closeup", "two-shot", "pan-follow", "medium"];
      const fallbackPalettes = [
        { top: "#1e3a8a", bottom: "#0f172a", accent: "#38bdf8" },
        { top: "#4c1d95", bottom: "#1e1b4b", accent: "#facc15" },
        { top: "#064e3b", bottom: "#022c22", accent: "#10b981" },
        { top: "#7c2d12", bottom: "#1c1917", accent: "#fb923c" },
      ];

      let prevSpeakerAction = "";
      let prevCameraAngle = "";

      const styledScenes = parsed.scenes.map((sc: any, idx: number) => {
        const spokenLine = String(sc.narration || "").trim();
        const speakerProfile = findCast(sc.speakerId, idx % castProfiles.length);
        const listenerRaw = sc.listenerId ? findCast(sc.listenerId, (idx + 1) % castProfiles.length) : null;
        const listenerProfile =
          listenerRaw && listenerRaw.id !== speakerProfile.id
            ? listenerRaw
            : castProfiles.length > 1 && sc.cameraAngle !== "closeup"
            ? castProfiles.find((p) => p.id !== speakerProfile.id) || null
            : null;

        let spkAction = String(sc.speakerAction || "talking");
        const spkEmotion = String(sc.speakerEmotion || "neutral");
        if (spkAction === "talking") {
          if (spkEmotion === "sad") spkAction = "sitting-sad";
          else if (spkEmotion === "angry") spkAction = "arguing";
          else if (spkEmotion === "shocked") spkAction = "shocked";
          else if (spkEmotion === "happy" || spkEmotion === "kind") spkAction = "waving";
          else if (spkEmotion === "determined") spkAction = "pointing";
        }
        if (spkAction === prevSpeakerAction && spkAction !== "sitting-sad") {
          const pool = actionVarietyByEmotion[spkEmotion] || actionVarietyByEmotion.neutral;
          spkAction = pool.find((a) => a !== prevSpeakerAction) || "walking";
        }
        prevSpeakerAction = spkAction;

        const statHex = validHex(sc.statColor, "#10b981");
        const characters: any[] = [];
        if (listenerProfile) {
          const spkIsMain = speakerProfile.id === protagonistId;
          const spkChar = {
            ...speakerProfile,
            position: spkIsMain ? "left" : "right",
            facing: spkIsMain ? "right" : "left",
            speaking: true,
            action: spkAction,
            emotion: spkEmotion,
            prop: String(sc.speakerProp || "none"),
            overheadStat: cleanStat(sc.speakerStat, speakerProfile.name),
            overheadColor: statHex,
          };
          const lstChar = {
            ...listenerProfile,
            position: spkIsMain ? "right" : "left",
            facing: spkIsMain ? "left" : "right",
            speaking: false,
            action: String(sc.listenerAction || "talking"),
            emotion: String(sc.listenerEmotion || "neutral"),
            prop: String(sc.listenerProp || "none"),
            overheadStat: cleanStat(sc.listenerStat, listenerProfile.name),
            overheadColor: statHex,
          };
          // Keep Main Character consistently first/left
          if (spkIsMain) characters.push(spkChar, lstChar);
          else characters.push(lstChar, spkChar);
        } else {
          characters.push({
            ...speakerProfile,
            position: "center",
            facing: "front",
            speaking: true,
            action: spkAction,
            emotion: spkEmotion,
            prop: String(sc.speakerProp || "none"),
            overheadStat: cleanStat(sc.speakerStat, speakerProfile.name),
            overheadColor: statHex,
          });
        }

        let nextAngle = String(sc.cameraAngle || angleCycle[idx % angleCycle.length]);
        if (nextAngle === prevCameraAngle) {
          nextAngle = angleCycle.find((a) => a !== prevCameraAngle) || "closeup";
        }
        prevCameraAngle = nextAngle;
        const pal = fallbackPalettes[idx % fallbackPalettes.length];

        return {
          label: String(sc.label || `Scene ${idx + 1}`),
          durationSec: Math.max(2.5, Math.min(12, Number(sc.durationSec) || avgSceneSec)),
          narration: spokenLine,
          onScreenText: spokenLine,
          visualDirection: "",
          focalLabel: "",
          sceneKind: "story-cinema",
          transition: String(sc.transition || (idx === 0 ? "fade" : "punch")),
          cameraMotion: idx % 2 === 0 ? "zoom-in" : "pan-right",
          accentHex: pal.accent,
          paletteTopHex: pal.top,
          paletteBottomHex: pal.bottom,
          animationSpec: {
            visualStyle: chosenStyle,
            background: String(sc.background || "small-town"),
            timeOfDay: String(sc.timeOfDay || "day"),
            cameraAngle: nextAngle,
            effect: String(sc.effect || "sparkles"),
            floatingBadge: "",
            speechBubble: "",
            characters,
          },
        };
      });

      res.json({
        storyOutline: parsed.storyOutline,
        title: String(parsed.title || "Blocky Town Story"),
        hook: styledScenes[0]?.narration || "",
        caption: String(parsed.caption || ""),
        hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags : [],
        musicMood: "Upbeat animated story",
        recommendedMusic: parsed.recommendedMusic || "pulse",
        recommendedVoice: "Adam",
        cta: "Follow for more Blocky Town stories!",
        scenes: styledScenes,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. UGC Avatar Ad Script Generator
  app.post("/api/ai/ugc-script", async (req: Request, res: Response) => {
    try {
      const {
        product,
        audience = "Creators & small business owners",
        style = "Authentic testimonial",
        language = "English",
        durationSec = 30,
      } = req.body ?? {};

      if (!product || typeof product !== "string" || !product.trim()) {
        res.status(400).json({ error: "Describe your product, offer, or topic first." });
        return;
      }

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "You write realistic, conversational UGC creator ad scripts for talking-head avatars. " +
          "Sound like a real person filming on their phone — contractions, short punchy sentences, zero corporate buzzwords.",
        input: `Write a ${durationSec}-second ${style} UGC avatar script in ${language} for:\n${product.trim()}\nTarget audience: ${audience}.`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              hooks: { type: "array", items: { type: "string" } },
              script: { type: "string" },
              voiceStyle: { type: "string" },
              cta: { type: "string" },
              caption: { type: "string" },
              hashtags: { type: "array", items: { type: "string" } },
            },
            required: ["title", "hooks", "script", "voiceStyle", "cta", "caption", "hashtags"],
          },
        },
      },
      { thinkingLevel: "minimal", timeoutMs: 20000 }
      );

      const parsed = safeJsonParse<Record<string, unknown>>(interaction.output_text, {});
      if (!parsed || typeof parsed.script !== "string") {
        res.status(502).json({ error: "Could not generate the UGC script. Please retry." });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Social Carousel Generator
  app.post("/api/ai/carousel", async (req: Request, res: Response) => {
    try {
      const {
        topic,
        slideCount = 6,
        language = "English",
        tone = "Clear & Editorial",
        platform = "Instagram",
      } = req.body ?? {};

      if (!topic || typeof topic !== "string" || !topic.trim()) {
        res.status(400).json({ error: "Enter a carousel topic first." });
        return;
      }

      const clampedSlides = Math.max(3, Math.min(8, Number(slideCount) || 6));

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "You design crisp, save-worthy social carousels for creators and founders. " +
          "Keep headings under 9 words and body copy concise (under 28 words per slide) so each card breathes visually.",
        input: `Generate a ${clampedSlides}-slide ${platform} carousel in ${language} (${tone} tone) about: ${topic.trim()}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              caption: { type: "string" },
              hashtags: { type: "array", items: { type: "string" } },
              slides: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kicker: { type: "string" },
                    heading: { type: "string" },
                    body: { type: "string" },
                    footerNote: { type: "string" },
                  },
                  required: ["kicker", "heading", "body", "footerNote"],
                },
              },
            },
            required: ["title", "caption", "hashtags", "slides"],
          },
        },
      },
      { thinkingLevel: "minimal", timeoutMs: 20000 }
      );

      const parsed = safeJsonParse<Record<string, unknown>>(interaction.output_text, {});
      if (!parsed || !Array.isArray(parsed.slides)) {
        res.status(502).json({ error: "Could not generate carousel slides. Please retry." });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Multi-Platform Social Copy & Hashtag Generator
  app.post("/api/ai/social-copy", async (req: Request, res: Response) => {
    try {
      const {
        topic,
        platforms = ["Instagram", "TikTok", "LinkedIn", "X"],
        language = "English",
        tone = "Natural & Direct",
      } = req.body ?? {};

      if (!topic || typeof topic !== "string" || !topic.trim()) {
        res.status(400).json({ error: "Enter your video or post topic first." });
        return;
      }

      const list = Array.isArray(platforms) && platforms.length ? platforms.join(", ") : "Instagram, TikTok, LinkedIn";

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "You write native, ready-to-publish social media captions adapted to each platform's format and rhythm. Avoid filler emojis.",
        input: `Write tailored captions and hashtag sets in ${language} (${tone} tone) for these platforms: ${list}.\nTopic:\n${topic.trim()}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              posts: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    platform: { type: "string" },
                    hook: { type: "string" },
                    caption: { type: "string" },
                    hashtags: { type: "array", items: { type: "string" } },
                    bestTime: { type: "string" },
                  },
                  required: ["platform", "hook", "caption", "hashtags", "bestTime"],
                },
              },
            },
            required: ["posts"],
          },
        },
      },
      { thinkingLevel: "minimal", timeoutMs: 20000 }
      );

      const parsed = safeJsonParse<Record<string, unknown>>(interaction.output_text, {});
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Image & Shot Prompt Studio
  app.post("/api/ai/image-prompts", async (req: Request, res: Response) => {
    try {
      const { concept, style = "Editorial Photography", aspectRatio = "9:16" } = req.body ?? {};
      if (!concept || typeof concept !== "string" || !concept.trim()) {
        res.status(400).json({ error: "Enter a visual idea first." });
        return;
      }

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "You are a cinematographer and art director. Craft 4 concrete, filmable visual prompts with subject, lighting, lens, texture, and composition details.",
        input: `Create 4 visual shot prompts (${aspectRatio}, style: ${style}) for:\n${concept.trim()}`,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              prompts: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    lens: { type: "string" },
                    lighting: { type: "string" },
                    prompt: { type: "string" },
                  },
                  required: ["title", "lens", "lighting", "prompt"],
                },
              },
            },
            required: ["prompts"],
          },
        },
      },
      { thinkingLevel: "minimal", timeoutMs: 20000 }
      );

      const parsed = safeJsonParse<Record<string, unknown>>(interaction.output_text, {});
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Rewrite / Translate Script Helper
  app.post("/api/ai/rewrite", async (req: Request, res: Response) => {
    try {
      const { text, instruction = "Tighten and make more natural for spoken video", language = "English" } =
        req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Provide text to rewrite." });
        return;
      }

      const interaction = await createSmartTextInteraction(
        {
        system_instruction:
          "Return only the rewritten text in the requested language with clean formatting and no meta commentary.",
        input: `Instruction: ${instruction}\nOutput language: ${language}\n\nText:\n${text.trim()}`,
        store: false,
      },
      { thinkingLevel: "minimal", timeoutMs: 20000 }
      );

      res.json({ text: interaction.output_text?.trim() ?? text.trim() });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 7. Single-Speaker Neural TTS (WAV)
  app.post("/api/ai/tts", async (req: Request, res: Response) => {
    try {
      const {
        text,
        voice = "Kore",
        language = "en-US",
        style = "Natural, warm, clear creator voice",
      } = req.body ?? {};

      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Please enter narration text first." });
        return;
      }

      // Safe broadcast-style baritone mastering for 16-bit PCM WAV (adds chest warmth & crisp presence without artifacts)
      const enhanceBaritoneWav = (b64: string, mime: string): string => {
        if (!/wav|wave/i.test(mime)) return b64;
        try {
          const buf = Buffer.from(b64, "base64");
          if (buf.length < 44) return b64;
          if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return b64;
          const audioFormat = buf.readUInt16LE(20);
          const numChannels = buf.readUInt16LE(22);
          const sampleRate = buf.readUInt32LE(24);
          const bitsPerSample = buf.readUInt16LE(34);
          if (audioFormat !== 1 || bitsPerSample !== 16 || numChannels < 1 || numChannels > 2 || sampleRate < 8000) {
            return b64;
          }
          // Locate 'data' chunk safely
          let offset = 12;
          let dataStart = -1;
          let dataSize = 0;
          while (offset + 8 <= buf.length) {
            const id = buf.toString("ascii", offset, offset + 4);
            const size = buf.readUInt32LE(offset + 4);
            if (id === "data") {
              dataStart = offset + 8;
              dataSize = Math.min(size, buf.length - dataStart);
              break;
            }
            offset += 8 + size;
          }
          if (dataStart < 0 || dataSize < 4) return b64;

          const out = Buffer.from(buf);
          const lowAlpha = 1 - Math.exp((-2 * Math.PI * 190) / sampleRate);
          const lowState = new Array<number>(numChannels).fill(0);
          const prevIn = new Array<number>(numChannels).fill(0);
          const frames = Math.floor(dataSize / (2 * numChannels));

          for (let f = 0; f < frames; f++) {
            for (let ch = 0; ch < numChannels; ch++) {
              const pos = dataStart + (f * numChannels + ch) * 2;
              const x = out.readInt16LE(pos) / 32768;
              // Gentle low-end chest warmth + crisp high-mid articulation + soft studio saturation
              lowState[ch] += lowAlpha * (x - lowState[ch]);
              const air = x - prevIn[ch];
              prevIn[ch] = x;
              let y = x * 1.04 + lowState[ch] * 0.34 + air * 0.14;
              // Soft tanh-style limiter for firm, punchy loudness
              y = Math.tanh(y * 1.18) * 0.94;
              out.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(y * 32767))), pos);
            }
          }
          // Trim leading/trailing dead air from single-speaker WAV so narration starts immediately with zero subtitle gap!
          const winSamples = Math.max(1, Math.round(sampleRate * 0.01));
          let firstSpeech = 0;
          let lastSpeech = frames - 1;
          const thresh = 0.016;
          for (let f = 0; f < frames; f += winSamples) {
            let sum = 0;
            let cnt = 0;
            const end = Math.min(frames, f + winSamples);
            for (let i = f; i < end; i++) {
              const s = out.readInt16LE(dataStart + i * numChannels * 2) / 32768;
              sum += s * s;
              cnt++;
            }
            if (Math.sqrt(sum / Math.max(1, cnt)) > thresh) {
              firstSpeech = f;
              break;
            }
          }
          for (let f = frames - winSamples; f >= 0; f -= winSamples) {
            let sum = 0;
            let cnt = 0;
            const end = Math.min(frames, f + winSamples);
            for (let i = f; i < end; i++) {
              const s = out.readInt16LE(dataStart + i * numChannels * 2) / 32768;
              sum += s * s;
              cnt++;
            }
            if (Math.sqrt(sum / Math.max(1, cnt)) > thresh) {
              lastSpeech = end - 1;
              break;
            }
          }
          const startF = Math.max(0, firstSpeech - Math.round(sampleRate * 0.02));
          const endF = Math.min(frames, lastSpeech + Math.round(sampleRate * 0.04));
          const keptFrames = Math.max(1, endF - startF);
          const trimmedPcm = Buffer.from(
            out.subarray(dataStart + startF * numChannels * 2, dataStart + endF * numChannels * 2)
          );
          const fadeN = Math.min(Math.round(sampleRate * 0.008), Math.floor(keptFrames / 4));
          for (let i = 0; i < fadeN; i++) {
            const gIn = i / fadeN;
            const gOut = (fadeN - 1 - i) / fadeN;
            for (let ch = 0; ch < numChannels; ch++) {
              const pIn = (i * numChannels + ch) * 2;
              trimmedPcm.writeInt16LE(Math.round(trimmedPcm.readInt16LE(pIn) * gIn), pIn);
              const pOut = ((keptFrames - 1 - i) * numChannels + ch) * 2;
              trimmedPcm.writeInt16LE(Math.round(trimmedPcm.readInt16LE(pOut) * gOut), pOut);
            }
          }
          const hdr = Buffer.alloc(44);
          hdr.write("RIFF", 0);
          hdr.writeUInt32LE(36 + trimmedPcm.length, 4);
          hdr.write("WAVE", 8);
          hdr.write("fmt ", 12);
          hdr.writeUInt32LE(16, 16);
          hdr.writeUInt16LE(1, 20);
          hdr.writeUInt16LE(numChannels, 22);
          hdr.writeUInt32LE(sampleRate, 24);
          hdr.writeUInt32LE(sampleRate * numChannels * 2, 28);
          hdr.writeUInt16LE(numChannels * 2, 32);
          hdr.writeUInt16LE(16, 34);
          hdr.write("data", 36);
          hdr.writeUInt32LE(trimmedPcm.length, 40);
          return Buffer.concat([hdr, trimmedPcm]).toString("base64");
        } catch {
          return b64;
        }
      };

      // Map "Adam" preset (dominant, firm storytelling baritone) to higher-fidelity gemini-3.8-flash-tts + Fenrir/Charon
      const isAdamPreset = voice === "Adam";
      const allowedVoices = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"];
      const safeVoice = isAdamPreset ? "Charon" : allowedVoices.includes(voice) ? voice : "Charon";
      const effectiveStyle = isAdamPreset
        ? "Close-mic studio condenser recording. Deep, resonant, dominant chest-voice male narrator with firm authoritative confidence, crisp consonants, smooth punchy viral YouTube Shorts storytelling rhythm, zero robotic tone."
        : String(style).slice(0, 140);

      const runTts = (modelName: string) =>
        audioAi.interactions.create(
          {
            model: modelName,
            input: [
              {
                type: "text",
                text: text.trim().slice(0, 2200),
                annotations: [
                  {
                    type: "speech_metadata",
                    style: effectiveStyle,
                  },
                ],
              },
            ],
            response_format: { type: "audio" },
            generation_config: {
              speech_config: [
                {
                  language: String(language),
                  voice: safeVoice,
                },
              ],
            },
            store: false,
          },
          { maxRetries: 0 }
        );

      const withTimeoutSingle = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("TTS request timed out")), ms);
          promise.then(
            (v) => {
              clearTimeout(timer);
              resolve(v);
            },
            (e) => {
              clearTimeout(timer);
              reject(e);
            }
          );
        });

      const primaryModel = isAdamPreset ? "gemini-3.8-flash-tts" : "gemini-3.8-flash-lite-tts";
      const fallbackModel = primaryModel === "gemini-3.8-flash-tts" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";

      let interaction;
      try {
        interaction = await withTimeoutSingle(runTts(primaryModel), 22000);
      } catch (firstErr) {
        try {
          interaction = await withTimeoutSingle(runTts(fallbackModel), 18000);
        } catch {
          throw firstErr;
        }
      }

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "Voice generation did not return audio. Please try again." });
        return;
      }

      const finalMime = audio.mime_type || "audio/wav";
      const finalBase64 = isAdamPreset ? enhanceBaritoneWav(audio.data, finalMime) : audio.data;

      res.json({
        audioBase64: finalBase64,
        mimeType: finalMime,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 7b. Multi-Speaker Dialogue WAV Stitcher (every character speaks in their OWN distinct voice!)
  app.post("/api/ai/tts-dialogue", async (req: Request, res: Response) => {
    try {
      const { lines = [], language = "en-US", tone = "Engaging dialogue" } = req.body ?? {};
      if (!Array.isArray(lines) || lines.length === 0) {
        res.status(400).json({ error: "No dialogue lines provided." });
        return;
      }

      const validVoices = ["Charon", "Kore", "Fenrir", "Puck", "Zephyr"];
      const speakerVoiceMap = new Map<string, string>();
      let voiceCursor = 0;

      const parseWavPcm = (b64: string) => {
        const buf = Buffer.from(b64, "base64");
        if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
          return null;
        }
        const sampleRate = buf.readUInt32LE(24);
        const numChannels = buf.readUInt16LE(22);
        const bitsPerSample = buf.readUInt16LE(34);
        if (bitsPerSample !== 16 || numChannels < 1 || numChannels > 2) return null;
        let off = 12;
        while (off + 8 <= buf.length) {
          const id = buf.toString("ascii", off, off + 4);
          const sz = buf.readUInt32LE(off + 4);
          if (id === "data") {
            const start = off + 8;
            const end = Math.min(buf.length, start + sz);
            const raw = buf.subarray(start, end);
            const bytesPerFrame = numChannels * 2;
            const totalFrames = Math.floor(raw.length / bytesPerFrame);
            if (totalFrames < 10) return { sampleRate, numChannels, pcm: raw };
            // Strip leading/trailing silence so dialogue cuts snap tightly with zero dead-air lag!
            const win = Math.max(1, Math.round(sampleRate * 0.01));
            const rmsThresh = 0.016;
            let firstF = 0;
            let lastF = totalFrames - 1;
            for (let f = 0; f < totalFrames; f += win) {
              let sq = 0;
              let c = 0;
              const fEnd = Math.min(totalFrames, f + win);
              for (let k = f; k < fEnd; k++) {
                const v = raw.readInt16LE(k * bytesPerFrame) / 32768;
                sq += v * v;
                c++;
              }
              if (Math.sqrt(sq / Math.max(1, c)) > rmsThresh) {
                firstF = f;
                break;
              }
            }
            for (let f = totalFrames - win; f >= 0; f -= win) {
              let sq = 0;
              let c = 0;
              const fEnd = Math.min(totalFrames, f + win);
              for (let k = f; k < fEnd; k++) {
                const v = raw.readInt16LE(k * bytesPerFrame) / 32768;
                sq += v * v;
                c++;
              }
              if (Math.sqrt(sq / Math.max(1, c)) > rmsThresh) {
                lastF = fEnd - 1;
                break;
              }
            }
            const sF = Math.max(0, firstF - Math.round(sampleRate * 0.018));
            const eF = Math.min(totalFrames, lastF + Math.round(sampleRate * 0.032));
            const pcm = Buffer.from(raw.subarray(sF * bytesPerFrame, eF * bytesPerFrame));
            const framesKept = Math.floor(pcm.length / bytesPerFrame);
            const fade = Math.min(Math.round(sampleRate * 0.008), Math.floor(framesKept / 4));
            for (let i = 0; i < fade; i++) {
              const gIn = i / fade;
              const gOut = (fade - 1 - i) / fade;
              for (let ch = 0; ch < numChannels; ch++) {
                const p1 = (i * numChannels + ch) * 2;
                pcm.writeInt16LE(Math.round(pcm.readInt16LE(p1) * gIn), p1);
                const p2 = ((framesKept - 1 - i) * numChannels + ch) * 2;
                pcm.writeInt16LE(Math.round(pcm.readInt16LE(p2) * gOut), p2);
              }
            }
            return { sampleRate, numChannels, pcm };
          }
          off += 8 + sz;
        }
        return null;
      };

      const buildWavHeader = (dataLen: number, sampleRate: number, numChannels: number) => {
        const h = Buffer.alloc(44);
        h.write("RIFF", 0);
        h.writeUInt32LE(36 + dataLen, 4);
        h.write("WAVE", 8);
        h.write("fmt ", 12);
        h.writeUInt32LE(16, 16);
        h.writeUInt16LE(1, 20);
        h.writeUInt16LE(numChannels, 22);
        h.writeUInt32LE(sampleRate, 24);
        h.writeUInt32LE(sampleRate * numChannels * 2, 28);
        h.writeUInt16LE(numChannels * 2, 32);
        h.writeUInt16LE(16, 34);
        h.write("data", 36);
        h.writeUInt32LE(dataLen, 40);
        return h;
      };

      const cappedLines = lines
        .slice(0, 24)
        .map((item: any, idx: number) => ({
          speaker: String(item?.speaker || `Speaker ${idx + 1}`).trim() || `Speaker ${idx + 1}`,
          text: String(item?.text || "").trim().slice(0, 420),
          emotion: String(item?.emotion || "expressive").slice(0, 40),
          voiceHint: item?.voiceHint ? String(item.voiceHint) : undefined,
        }))
        .filter((l: { text: string }) => l.text.length > 0);

      if (cappedLines.length === 0) {
        res.status(400).json({ error: "Dialogue lines cannot be empty." });
        return;
      }

      // Assign distinct voices per character name/gender hint
      const pickVoiceForLine = (speaker: string, hint?: string) => {
        const key = (speaker || "narrator").trim().toLowerCase();
        if (speakerVoiceMap.has(key)) return speakerVoiceMap.get(key)!;
        if (hint && validVoices.includes(hint)) {
          speakerVoiceMap.set(key, hint);
          return hint;
        }
        const looksFem = /\b(maya|emma|sofia|mia|sarah|lisa|anna|chloe|zoe|elena|mom|mother|sister|girl|woman|she|her)\b/i.test(speaker);
        const looksOlder = /\b(dad|father|boss|mayor|king|arthur|coach|old|prof|sir|mr)\b/i.test(speaker);
        let picked = validVoices[voiceCursor % validVoices.length];
        if (looksFem) picked = "Kore";
        else if (looksOlder) picked = "Fenrir";
        else if (voiceCursor === 0) picked = "Charon";
        else if (voiceCursor === 1) picked = "Puck";
        voiceCursor++;
        speakerVoiceMap.set(key, picked);
        return picked;
      };

      // Use ONE single multi-speaker gemini-3.8-flash-tts call instead of 11-20 separate calls per video!
      const uniqueSpeakers: string[] = [];
      const speakerConfigs: Array<{ speaker: string; voice: string }> = [];
      for (const l of cappedLines) {
        const norm = l.speaker.toLowerCase();
        if (!uniqueSpeakers.includes(norm)) {
          uniqueSpeakers.push(norm);
          speakerConfigs.push({
            speaker: l.speaker,
            voice: pickVoiceForLine(l.speaker, l.voiceHint),
          });
        }
      }

      const withDlgTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Dialogue TTS request timed out")), ms);
          promise.then(
            (v) => {
              clearTimeout(timer);
              resolve(v);
            },
            (e) => {
              clearTimeout(timer);
              reject(e);
            }
          );
        });

      const interaction = await withDlgTimeout(
        audioAi.interactions.create(
          {
            model: "gemini-3.8-flash-tts",
            input: cappedLines.map((l) => ({
              type: "text" as const,
              text: `${l.speaker}: ${l.text}`,
              annotations: [
                {
                  type: "speech_metadata" as const,
                  speaker: l.speaker,
                  style: `Warm, clear, unhurried animated storytelling voice acting, ${l.emotion} emotion, ${String(tone).slice(0, 50)}.`,
                },
              ],
            })),
            response_format: { type: "audio" },
            generation_config: {
              speech_config: {
                speakers: speakerConfigs,
              },
            },
            store: false,
          },
          { maxRetries: 0 }
        ),
        28000
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "Could not synthesize multi-speaker dialogue." });
        return;
      }

      const parsedWav = parseWavPcm(audio.data);
      const totalDurationSec = parsedWav
        ? Number((parsedWav.pcm.length / (parsedWav.sampleRate * parsedWav.numChannels * 2)).toFixed(3))
        : Number(Math.max(2, cappedLines.reduce((acc, l) => acc + l.text.split(/\s+/).length * 0.42, 0)).toFixed(3));

      // Allocate line durations proportionally to spoken word count so cuts match the single WAV cleanly
      const wordCounts = cappedLines.map((l) => Math.max(1, l.text.split(/\s+/).filter(Boolean).length));
      const totalWords = wordCounts.reduce((a, b) => a + b, 0);
      const lineDurations = wordCounts.map((wc) => Number(((wc / Math.max(1, totalWords)) * totalDurationSec).toFixed(3)));

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        lineDurations,
        allLinesSynced: true,
        totalDurationSec,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 8. Dual-Speaker UGC / Podcast Dialogue TTS
  app.post("/api/ai/dialogue-tts", async (req: Request, res: Response) => {
    try {
      const { lines, speakerAVoice = "Puck", speakerBVoice = "Kore" } = req.body ?? {};
      if (!Array.isArray(lines) || lines.length === 0) {
        res.status(400).json({ error: "Add at least one dialogue line." });
        return;
      }

      const validLines = lines
        .filter((l: any) => l && typeof l.text === "string" && l.text.trim())
        .slice(0, 10);

      if (validLines.length === 0) {
        res.status(400).json({ error: "Dialogue lines cannot be empty." });
        return;
      }

      const speakers = Array.from(new Set(validLines.map((l: any) => String(l.speaker || "Host"))));
      const speakerConfigs = speakers.map((name, idx) => ({
        speaker: name,
        voice: idx === 0 ? speakerAVoice : speakerBVoice,
      }));

      const interaction = await audioAi.interactions.create(
        {
          model: "gemini-3.8-flash-tts",
          input: validLines.map((l: any) => ({
            type: "text" as const,
            text: `${String(l.speaker || "Host")}: ${String(l.text).trim()}`,
            annotations: [
              {
                type: "speech_metadata" as const,
                speaker: String(l.speaker || "Host"),
                style: String(l.style || "Natural conversational podcast tone"),
              },
            ],
          })),
          response_format: { type: "audio" },
          generation_config: {
            speech_config: {
              speakers: speakerConfigs,
            },
          },
          store: false,
        },
        { maxRetries: 0 }
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "Dialogue synthesis did not return audio. Please try again." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 9. Audio Transcription -> Auto Captions
  app.post("/api/ai/transcribe", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = "audio/wav" } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== "string") {
        res.status(400).json({ error: "Upload or record an audio clip first." });
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: String(mimeType),
          },
          {
            type: "text",
            text: "Transcribe this audio accurately with proper punctuation and paragraph breaks.",
          },
        ],
        store: false,
      });

      res.json({ transcript: interaction.output_text?.trim() ?? "" });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Rissey IA running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
