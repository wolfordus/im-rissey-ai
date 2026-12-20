import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import type { AspectRatio, CaptionStyle, VideoScene } from "../types";
import { formatDuration } from "../lib/storage";
import { type AmbientPresetId, createAmbientBuffer } from "../lib/ambientAudio";
import { drawAnimatedScene } from "../lib/animatedSceneRenderer";
import { preloadThreeShortsScene } from "../lib/threeShortsRenderer";

interface CanvasVideoPlayerProps {
  scenes: VideoScene[];
  aspectRatio: AspectRatio;
  captionStyle: CaptionStyle;
  captionsEnabled?: boolean;
  audioUrl?: string | null;
  voiceVolume?: number;
  voicePlaybackRate?: number;
  bgAudioUrl?: string | null;
  bgAmbientPreset?: AmbientPresetId;
  bgAudioVolume?: number;
  title?: string;
  showAvatarPulse?: boolean;
  autoPlayKey?: number;
  onExportComplete?: (filename: string) => void;
}

const CANVAS_DIMENSIONS: Record<AspectRatio, { w: number; h: number }> = {
  "9:16": { w: 720, h: 1280 },
  "16:9": { w: 1280, h: 720 },
  "1:1": { w: 864, h: 864 },
  "4:5": { w: 720, h: 900 },
};

function drawCoverImageOrVideo(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  natW: number,
  natH: number,
  w: number,
  h: number,
  motion: VideoScene["cameraMotion"],
  progress: number,
  sceneTime: number,
  sceneIndex: number,
  isPhoto: boolean
) {
  const mediaAspect = natW / natH;
  const canvasAspect = w / h;
  let drawW = w;
  let drawH = h;
  if (mediaAspect > canvasAspect) {
    drawH = h;
    drawW = h * mediaAspect;
  } else {
    drawW = w;
    drawH = w / mediaAspect;
  }

  const eased = 0.5 - Math.cos(progress * Math.PI) / 2;
  const phase = sceneIndex * 1.7;
  let scale = 1.08;
  let shiftX = Math.sin(sceneTime * 1.25 + phase) * (isPhoto ? 7 : 2);
  let shiftY = Math.cos(sceneTime * 0.95 + phase) * (isPhoto ? 5 : 2);
  let rotRad = isPhoto ? Math.sin(sceneTime * 0.7 + phase) * 0.008 : 0;

  if (motion === "zoom-in") {
    scale = isPhoto ? 1.05 + eased * 0.17 : 1.03 + eased * 0.11;
    shiftY += (0.5 - eased) * h * (isPhoto ? 0.025 : 0.01);
  } else if (motion === "zoom-out") {
    scale = isPhoto ? 1.22 - eased * 0.16 : 1.14 - eased * 0.1;
    shiftY += (eased - 0.5) * h * (isPhoto ? 0.025 : 0.01);
  } else if (motion === "pan-left") {
    scale = isPhoto ? 1.19 : 1.12;
    shiftX += (0.5 - eased) * w * (isPhoto ? 0.1 : 0.06);
  } else if (motion === "pan-right") {
    scale = isPhoto ? 1.19 : 1.12;
    shiftX += (eased - 0.5) * w * (isPhoto ? 0.1 : 0.06);
  }

  const scaledW = drawW * scale;
  const scaledH = drawH * scale;

  ctx.save();
  ctx.translate(w / 2 + shiftX, h / 2 + shiftY);
  if (rotRad !== 0) ctx.rotate(rotRad);
  ctx.drawImage(media, -scaledW / 2, -scaledH / 2, scaledW, scaledH);
  ctx.restore();

  // Subtle moving cinematic lighting & vignette so real photos feel like living footage
  if (isPhoto) {
    const sheenX = ((progress * 1.35 - 0.18) % 1.4) * w;
    const sheen = ctx.createRadialGradient(sheenX, h * 0.35, 10, sheenX, h * 0.35, w * 0.72);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0.07)");
    sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    // Subtle drifting bokeh dust specks for atmospheric depth
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    for (let i = 0; i < 10; i++) {
      const seed = sceneIndex * 31 + i * 17;
      const px = ((seed * 73 + sceneTime * (12 + (i % 4) * 5)) % (w + 40)) - 20;
      const py = ((seed * 41 - sceneTime * (8 + (i % 3) * 6)) % (h + 40) + h + 40) % (h + 40) - 20;
      const r = 1 + (i % 3) * 0.85;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.74);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
}

/**
 * Draws YouTube Shorts-style kinetic word-by-word highlighted captions.
 * Groups words into punchy 3-5 word chunks and illuminates the active spoken word.
 */
function computeWordWeights(words: string[]): { cum: number[]; total: number } {
  const cum: number[] = [];
  let sum = 0;
  for (let i = 0; i < words.length; i++) {
    const raw = words[i];
    const letters = raw.replace(/[^a-zA-Z0-9]/g, "").length;
    // Syllable-like phonetic duration weight + micro-pause after commas/periods
    let w = Math.max(0.55, Math.pow(Math.max(1, letters), 0.72) * 0.45 + 0.35);
    if (/[,.!?;:]$/.test(raw)) w += /[.!?]$/.test(raw) ? 0.55 : 0.28;
    sum += w;
    cum.push(sum);
  }
  return { cum, total: Math.max(0.01, sum) };
}

function drawShortsCaptions(
  ctx: CanvasRenderingContext2D,
  text: string,
  w: number,
  h: number,
  aspectRatio: AspectRatio,
  captionStyle: CaptionStyle,
  activeColorHex: string,
  sceneProgress: number,
  revealProgress = sceneProgress,
  fadeAlpha = 1
) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0 || fadeAlpha <= 0.02) return;

  const { cum, total } = computeWordWeights(words);
  const clampedProg = Math.max(0, Math.min(0.9999, revealProgress));
  const target = clampedProg * total;
  let activeWordIdx = 0;
  let prevCum = 0;
  for (let i = 0; i < cum.length; i++) {
    if (target <= cum[i]) {
      activeWordIdx = i;
      break;
    }
    prevCum = cum[i];
    activeWordIdx = i;
  }
  const wordSpan = Math.max(0.01, cum[activeWordIdx] - prevCum);
  const wordFrac = Math.max(0, Math.min(1, (target - prevCum) / wordSpan));
  const popScale = 1 + Math.max(0, 1 - wordFrac * 4.5) * 0.14;

  // Compact 3-word chunks on vertical video so kids can read every word easily
  const chunkSize = aspectRatio === "16:9" ? 5 : 3;
  const chunkStart = Math.floor(activeWordIdx / chunkSize) * chunkSize;
  const chunkWords = words.slice(chunkStart, chunkStart + chunkSize);
  const localActiveIdx = activeWordIdx - chunkStart;

  const uiScale = aspectRatio === "16:9" ? h / 540 : w / 540;
  const fontSize = Math.round((aspectRatio === "16:9" ? 36 : 42) * uiScale);
  ctx.font = `900 ${fontSize}px "Bricolage Grotesque", sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const spaceW = ctx.measureText(" ").width * 1.24;
  const wordWidths = chunkWords.map((word) => ctx.measureText(word.toUpperCase()).width);
  const totalW = wordWidths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, chunkWords.length - 1);

  let baseY = h - Math.round(148 * uiScale);
  if (captionStyle === "bold-center") baseY = h * 0.68;
  if (captionStyle === "minimal-top") baseY = Math.round(112 * uiScale);

  ctx.save();
  ctx.globalAlpha = Math.max(0.15, Math.min(1, fadeAlpha));

  if (captionStyle === "boxed-dark") {
    ctx.fillStyle = "rgba(8, 10, 18, 0.88)";
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = Math.max(2, 2 * uiScale);
    const bw = Math.min(w - Math.round(36 * uiScale), totalW + Math.round(48 * uiScale));
    ctx.beginPath();
    ctx.roundRect((w - bw) / 2, baseY - fontSize * 0.88, bw, fontSize * 1.76, Math.round(16 * uiScale));
    ctx.fill();
    ctx.stroke();
  }

  let cursorX = (w - totalW) / 2;
  const maxLineW = w - Math.round(52 * uiScale);
  const fitScale = totalW > maxLineW ? maxLineW / totalW : 1;

  ctx.save();
  ctx.translate(w / 2, baseY);
  ctx.scale(fitScale, fitScale);
  ctx.translate(-w / 2, -baseY);

  for (let i = 0; i < chunkWords.length; i++) {
    const word = chunkWords[i].toUpperCase();
    const isActive = i === localActiveIdx;
    const isPast = i < localActiveIdx;
    const wx = cursorX;
    const wCenter = wx + wordWidths[i] / 2;
    const wy = isActive ? baseY - 6 * uiScale : baseY;

    ctx.save();
    if (isActive) {
      ctx.translate(wCenter, wy);
      ctx.scale(popScale, popScale);
      ctx.translate(-wCenter, -wy);
    }

    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 10 * uiScale;
    ctx.strokeText(word, wx + 2 * uiScale, wy + 3 * uiScale);

    ctx.strokeStyle = "#09090b";
    ctx.lineWidth = 9 * uiScale;
    ctx.strokeText(word, wx, wy);

    // Current spoken word bright speaker highlight; already-spoken crisp white; upcoming softly dimmed
    ctx.fillStyle = isActive ? activeColorHex : isPast ? "#ffffff" : "rgba(255,255,255,0.52)";
    ctx.fillText(word, wx, wy);
    ctx.restore();

    cursorX += wordWidths[i] + spaceW;
  }

  ctx.restore();
  ctx.restore();
}

export function CanvasVideoPlayer({
  scenes,
  aspectRatio,
  captionStyle,
  captionsEnabled = true,
  audioUrl,
  voiceVolume = 1,
  voicePlaybackRate = 1,
  bgAudioUrl,
  bgAmbientPreset = "none",
  bgAudioVolume = 0.2,
  title = "rissey-video",
  showAvatarPulse = false,
  autoPlayKey = 0,
  onExportComplete,
}: CanvasVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const ambientCtxRef = useRef<AudioContext | null>(null);
  const ambientSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ambientGainRef = useRef<GainNode | null>(null);

  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const liveTimeRef = useRef<number>(0);
  const lastUiSyncRef = useRef<number>(0);
  const audioEnvRef = useRef<{ env: Float32Array; cum: Float32Array; rateHz: number; duration: number } | null>(null);
  const drawFrameRef = useRef<((timeSec: number, timingsOverride?: Array<{ start: number; end: number; dur: number }>) => void) | null>(null);
  const lastPrewarmedSceneRef = useRef<number>(-1);
  const totalDurationRef = useRef<number>(1.5);
  const prevFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRenderedSceneRef = useRef<number>(-1);
  const cutTransitionStartRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [realVoiceDuration, setRealVoiceDuration] = useState<number | null>(null);

  // Precompute a compact 50Hz real RMS energy envelope from the actual voice audio
  // for dead-accurate mouth lip-sync & zero-gap subtitle speech windowing!
  useEffect(() => {
    audioEnvRef.current = null;
    if (!audioUrl) {
      setRealVoiceDuration(null);
      return;
    }
    let cancelled = false;
    let tmpCtx: AudioContext | null = null;
    (async () => {
      try {
        const resp = await fetch(audioUrl);
        if (cancelled) return;
        const arr = await resp.arrayBuffer();
        if (cancelled) return;
        tmpCtx = new AudioContext();
        const decoded = await tmpCtx.decodeAudioData(arr);
        if (cancelled) return;
        if (Number.isFinite(decoded.duration) && decoded.duration > 0.5) {
          setRealVoiceDuration(decoded.duration);
        }
        const sr = decoded.sampleRate;
        const ch = decoded.getChannelData(0);
        const rateHz = 50;
        const hop = Math.max(1, Math.floor(sr / rateHz));
        const len = Math.ceil(ch.length / hop);
        const env = new Float32Array(len);
        let peak = 0.001;
        for (let i = 0; i < len; i++) {
          const s0 = i * hop;
          const s1 = Math.min(ch.length, s0 + hop);
          let sq = 0;
          for (let j = s0; j < s1; j++) sq += ch[j] * ch[j];
          const rms = Math.sqrt(sq / Math.max(1, s1 - s0));
          env[i] = rms;
          if (rms > peak) peak = rms;
        }
        // Normalize envelope & build gentle cumulative speech-activity curve (low threshold so quiet words never freeze!)
        const invPeak = 1 / Math.max(0.05, peak * 0.85);
        const cum = new Float32Array(len);
        let running = 0;
        for (let i = 0; i < len; i++) {
          const v = Math.min(1, env[i] * invPeak);
          env[i] = v;
          if (v > 0.04) {
            running += Math.pow(v, 0.55);
          }
          cum[i] = running;
        }
        audioEnvRef.current = { env, cum, rateHz, duration: decoded.duration };
      } catch {
        // Fallback smoothly if decode unavailable
      } finally {
        if (tmpCtx) tmpCtx.close().catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  // Compute exact word-proportional scene timings locked to the real voiceover audio length!
  const sceneTimings = useMemo(() => {
    if (scenes.length === 0) return [] as Array<{ start: number; end: number; dur: number }>;

    const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
    const effectiveVoiceDur =
      audioUrl && realVoiceDuration && Number.isFinite(realVoiceDuration) && realVoiceDuration > 0.5
        ? realVoiceDuration / rate
        : null;

    if (effectiveVoiceDur) {
      const allPositive = scenes.every((s) => Number(s.durationSec) > 0.4);
      const explicitSum = scenes.reduce((acc, s) => acc + Math.max(0.4, Number(s.durationSec) || 0), 0);
      // Use explicit measured durations when every clip was really timed and matches the audio track closely
      const useExplicit = allPositive && explicitSum > 0.5 && Math.abs(explicitSum - effectiveVoiceDur) / effectiveVoiceDur < 0.14;
      const weights = useExplicit
        ? scenes.map((s) => Math.max(0.4, Number(s.durationSec) || 1))
        : scenes.map((s) => {
            const text = (s.narration || s.onScreenText || "").trim();
            const ws = text.split(/\s+/).filter(Boolean);
            return ws.length > 0 ? computeWordWeights(ws).total : 1;
          });
      const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
      let cursor = 0;
      return scenes.map((_, i) => {
        const dur = (weights[i] / weightSum) * effectiveVoiceDur;
        const start = cursor;
        cursor += dur;
        return { start, end: cursor, dur };
      });
    }

    let cursor = 0;
    return scenes.map((s) => {
      const dur = Math.max(1.5, Number(s.durationSec) || 4);
      const start = cursor;
      cursor += dur;
      return { start, end: cursor, dur };
    });
  }, [scenes, audioUrl, realVoiceDuration, voicePlaybackRate]);

  const totalDuration = useMemo(() => {
    if (sceneTimings.length === 0) return 1.5;
    return Math.max(1.5, sceneTimings[sceneTimings.length - 1].end);
  }, [sceneTimings]);
  totalDurationRef.current = totalDuration;

  useEffect(() => {
    if (autoPlayKey > 0) {
      setCurrentTime(0);
      setIsPlaying(true);
    }
  }, [autoPlayKey]);

  const dims = CANVAS_DIMENSIONS[aspectRatio];

  // Preload photo/video assets AND pre-warm the first two 3D Blocky Town stages for instant smooth playback
  useEffect(() => {
    const imgMap = imagesRef.current;
    const vidMap = videosRef.current;
    lastRenderedSceneRef.current = -1;
    lastPrewarmedSceneRef.current = -1;
    const warmTimer = setTimeout(() => {
      for (let i = 0; i < Math.min(2, scenes.length); i++) {
        const sp = scenes[i]?.animationSpec;
        if (sp) {
          try {
            preloadThreeShortsScene(sp, scenes[i].accentHex || "#3b82f6", dims.w, dims.h);
          } catch {
            // ignore prewarm errors
          }
        }
      }
    }, 80);

    for (const scene of scenes) {
      if (scene.isProcedural || !scene.mediaUrl) continue;
      if (scene.mediaType === "video") {
        if (!vidMap.has(scene.mediaUrl)) {
          const vid = document.createElement("video");
          vid.src = scene.mediaUrl;
          vid.muted = true;
          vid.loop = true;
          vid.playsInline = true;
          vid.preload = "auto";
          vid.onloadeddata = () => drawFrame(currentTime);
          vidMap.set(scene.mediaUrl, vid);
        }
      } else if (!imgMap.has(scene.mediaUrl)) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        const url = scene.mediaUrl;
        img.onload = () => {
          imgMap.set(url, img);
          drawFrame(currentTime);
        };
        img.onerror = () => {
          imgMap.delete(url);
        };
        img.src = url;
      }
    }
    return () => clearTimeout(warmTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes]);

  const getActiveSceneInfo = (timeSec: number, timingsOverride?: Array<{ start: number; end: number; dur: number }>) => {
    const list = timingsOverride && timingsOverride.length === scenes.length ? timingsOverride : sceneTimings;
    for (let i = 0; i < scenes.length; i++) {
      const seg = list[i];
      if (!seg) continue;
      if (timeSec <= seg.end || i === scenes.length - 1) {
        const local = Math.max(0, timeSec - seg.start);
        return {
          scene: scenes[i],
          sceneIndex: i,
          sceneLocalTime: local,
          sceneProgress: Math.min(1, Math.max(0, local / Math.max(0.1, seg.dur))),
        };
      }
    }
    return {
      scene: scenes[scenes.length - 1],
      sceneIndex: scenes.length - 1,
      sceneLocalTime: 0,
      sceneProgress: 0,
    };
  };

  const stopAmbientPreview = () => {
    if (ambientSourceRef.current) {
      try {
        ambientSourceRef.current.stop();
      } catch {
        // ignore
      }
      ambientSourceRef.current = null;
    }
  };

  const startAmbientPreview = (startAt: number) => {
    stopAmbientPreview();
    if (bgAudioUrl || bgAmbientPreset === "none") return;
    try {
      if (!ambientCtxRef.current) {
        ambientCtxRef.current = new AudioContext();
      }
      const ctx = ambientCtxRef.current;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const buf = createAmbientBuffer(ctx, bgAmbientPreset, Math.max(totalDuration, 45));
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = isMuted ? 0 : bgAudioVolume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0, startAt % buf.duration);
      ambientSourceRef.current = src;
      ambientGainRef.current = gain;
    } catch {
      // AudioContext unavailable
    }
  };

  const drawFrame = (timeSec: number, timingsOverride?: Array<{ start: number; end: number; dur: number }>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w, h } = dims;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    if (scenes.length === 0) {
      ctx.fillStyle = "#0b0d11";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#7c8599";
      ctx.font = '500 18px "DM Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("Generate a video or add clips to preview", w / 2, h / 2);
      return;
    }

    const activeTimings = timingsOverride && timingsOverride.length === scenes.length ? timingsOverride : sceneTimings;
    const { scene: activeScene, sceneIndex, sceneLocalTime, sceneProgress } = getActiveSceneInfo(timeSec, activeTimings);

    // Capture outgoing clip's ACTUAL rendered pixels BEFORE clearing the canvas (fixes black flash bug!)
    const sceneChanged = lastRenderedSceneRef.current !== -1 && lastRenderedSceneRef.current !== sceneIndex;
    if (sceneChanged) {
      if (isPlaying || isExporting) {
        if (!prevFrameCanvasRef.current) {
          prevFrameCanvasRef.current = document.createElement("canvas");
        }
        const pfc = prevFrameCanvasRef.current;
        if (pfc.width !== w || pfc.height !== h) {
          pfc.width = w;
          pfc.height = h;
        }
        const pctx = pfc.getContext("2d");
        if (pctx) {
          pctx.clearRect(0, 0, w, h);
          pctx.drawImage(canvas, 0, 0, w, h);
        }
        cutTransitionStartRef.current = performance.now();
      } else {
        cutTransitionStartRef.current = 0;
      }
    }
    lastRenderedSceneRef.current = sceneIndex;

    ctx.fillStyle = "#0b0d11";
    ctx.fillRect(0, 0, w, h);

    // Apply silky clip transition on entry (first 0.36s)
    const transDur = 0.36;
    const transT = Math.min(1, sceneLocalTime / transDur);
    const transEase = 1 - Math.pow(1 - transT, 3);
    const transType = activeScene.transition || "punch";

    ctx.save();
    if (transType === "punch" && transT < 1) {
      const punchScale = 1.07 - transEase * 0.07;
      ctx.translate(w / 2, h / 2);
      ctx.scale(punchScale, punchScale);
      ctx.translate(-w / 2, -h / 2);
    } else if (transType === "slide" && transT < 1) {
      const offsetX = (1 - transEase) * w * 0.16;
      const slideScale = 1.03 - transEase * 0.03;
      ctx.translate(w / 2 + offsetX, h / 2);
      ctx.scale(slideScale, slideScale);
      ctx.translate(-w / 2, -h / 2);
    } else if (transT < 1) {
      const gentleScale = 1.04 - transEase * 0.04;
      ctx.translate(w / 2, h / 2);
      ctx.scale(gentleScale, gentleScale);
      ctx.translate(-w / 2, -h / 2);
    }

    // Real waveform RMS lip-sync & tight speech-aligned subtitle progress (+0.05s perceptual lead)
    const textForLipSync = (activeScene.narration || activeScene.onScreenText || "").trim();
    const hasNarration = textForLipSync.length > 0;
    const isCurrentlySpeaking = (isPlaying || isExporting) && hasNarration;
    const seg = activeTimings[sceneIndex];
    const envPack = audioEnvRef.current;
    const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));

    let speechEnvelope = 0;
    let captionProgress = sceneProgress;
    let captionAlpha = 1;

    if (envPack && seg) {
      const audioPosSec = (timeSec + 0.05) * rate;
      const idxF = audioPosSec * envPack.rateHz;
      const i0 = Math.max(0, Math.min(envPack.env.length - 1, Math.floor(idxF)));
      const i1 = Math.max(0, Math.min(envPack.env.length - 1, i0 + 1));
      const frac = idxF - i0;
      const realAmp = envPack.env[i0] * (1 - frac) + envPack.env[i1] * frac;
      speechEnvelope = isCurrentlySpeaking ? (realAmp > 0.09 ? Math.min(1, realAmp * 1.28) : 0) : 0;

      // Hybrid real-energy + linear time alignment inside the actual spoken window
      const sStartIdx = Math.max(0, Math.floor(seg.start * rate * envPack.rateHz));
      const sEndIdx = Math.min(envPack.env.length - 1, Math.ceil(seg.end * rate * envPack.rateHz));
      let onsetIdx = sStartIdx;
      let offsetIdx = sEndIdx;
      for (let k = sStartIdx; k <= sEndIdx; k++) {
        if (envPack.env[k] > 0.05) {
          onsetIdx = k;
          break;
        }
      }
      for (let k = sEndIdx; k >= onsetIdx; k--) {
        if (envPack.env[k] > 0.05) {
          offsetIdx = k;
          break;
        }
      }
      if (offsetIdx > onsetIdx + 4) {
        const curIdx = Math.max(onsetIdx, Math.min(offsetIdx, Math.round(idxF)));
        const linearProg = (curIdx - onsetIdx) / Math.max(1, offsetIdx - onsetIdx);
        const baseCum = envPack.cum[onsetIdx];
        const spanCum = envPack.cum[offsetIdx] - baseCum;
        const energyProg = spanCum > 1.5 ? (envPack.cum[curIdx] - baseCum) / spanCum : linearProg;
        captionProgress = Math.max(0, Math.min(0.9999, energyProg * 0.65 + linearProg * 0.35));
        captionAlpha = 1;
      } else {
        captionProgress = sceneProgress;
        captionAlpha = 1;
      }
    } else if (isCurrentlySpeaking) {
      const wordCount = Math.max(1, textForLipSync.split(/\s+/).filter(Boolean).length);
      speechEnvelope = Math.max(
        0.1,
        Math.min(
          1,
          Math.abs(Math.sin(sceneLocalTime * 11.5)) * 0.52 +
            Math.abs(Math.sin(sceneProgress * wordCount * Math.PI)) * 0.48
        )
      );
    }

    // 1. Render either live animated talking-character cartoon scene OR uploaded PC photo/video
    if (activeScene.isProcedural || activeScene.animationSpec) {
      if (activeScene.isProcedural) {
        drawAnimatedScene({
          ctx,
          w,
          h,
          kind: activeScene.sceneKind || "story-cinema",
          topHex: activeScene.paletteTopHex || "#131b2e",
          bottomHex: activeScene.paletteBottomHex || "#090c14",
          accentHex: activeScene.accentHex || "#3b82f6",
          focalLabel: activeScene.focalLabel,
          sceneTime: sceneLocalTime,
          sceneProgress,
          sceneIndex,
          animationSpec: activeScene.animationSpec,
          label: activeScene.label,
          speechLevel: speechEnvelope,
          isSpeaking: isCurrentlySpeaking,
        });
      } else if (activeScene.mediaType === "video") {
        const vid = videosRef.current.get(activeScene.mediaUrl);
        if (vid && vid.videoWidth > 0) {
          drawCoverImageOrVideo(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, activeScene.cameraMotion, sceneProgress, sceneLocalTime, sceneIndex, false);
        }
      } else {
        const img = imagesRef.current.get(activeScene.mediaUrl);
        if (img && img.naturalWidth > 0) {
          drawCoverImageOrVideo(ctx, img, img.naturalWidth, img.naturalHeight, w, h, activeScene.cameraMotion, sceneProgress, sceneLocalTime, sceneIndex, true);
        } else {
          drawAnimatedScene({
            ctx,
            w,
            h,
            kind: activeScene.sceneKind || "story-cinema",
            topHex: activeScene.paletteTopHex || "#131b2e",
            bottomHex: activeScene.paletteBottomHex || "#090c14",
            accentHex: activeScene.accentHex || "#3b82f6",
            focalLabel: activeScene.focalLabel,
            sceneTime: sceneLocalTime,
            sceneProgress,
            sceneIndex,
            animationSpec: activeScene.animationSpec,
            label: activeScene.label,
            speechLevel: speechEnvelope,
            isSpeaking: isCurrentlySpeaking,
          });
        }
      }
    } else if (activeScene.mediaType === "video") {
      const vid = videosRef.current.get(activeScene.mediaUrl);
      if (vid && vid.videoWidth > 0) {
        drawCoverImageOrVideo(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, activeScene.cameraMotion, sceneProgress, sceneLocalTime, sceneIndex, false);
      }
    } else {
      const img = imagesRef.current.get(activeScene.mediaUrl);
      if (img && img.naturalWidth > 0) {
        drawCoverImageOrVideo(ctx, img, img.naturalWidth, img.naturalHeight, w, h, activeScene.cameraMotion, sceneProgress, sceneLocalTime, sceneIndex, true);
      } else {
        drawAnimatedScene({
          ctx,
          w,
          h,
          kind: activeScene.sceneKind || "story-cinema",
          topHex: activeScene.paletteTopHex || "#131b2e",
          bottomHex: activeScene.paletteBottomHex || "#090c14",
          accentHex: activeScene.accentHex || "#3b82f6",
          focalLabel: activeScene.focalLabel,
          sceneTime: sceneLocalTime,
          sceneProgress,
          sceneIndex,
          label: activeScene.label,
          speechLevel: speechEnvelope,
          isSpeaking: isCurrentlySpeaking,
        });
      }
    }

    ctx.restore();

    // Smooth cross-zoom dissolve blend from outgoing clip's ACTUAL final frame — zero black flash, zero snap!
    if ((isPlaying || isExporting) && prevFrameCanvasRef.current && cutTransitionStartRef.current > 0) {
      const elapsedMs = performance.now() - cutTransitionStartRef.current;
      const dissolveMs = 340;
      if (elapsedMs < dissolveMs) {
        const p = Math.max(0, Math.min(1, elapsedMs / dissolveMs));
        const easedP = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const smoothAlpha = 1 - easedP;
        const outScale = 1 + easedP * 0.055;
        ctx.save();
        ctx.globalAlpha = smoothAlpha;
        ctx.translate(w / 2, h / 2);
        ctx.scale(outScale, outScale);
        ctx.translate(-w / 2, -h / 2);
        ctx.drawImage(prevFrameCanvasRef.current, 0, 0, w, h);
        ctx.restore();
      } else {
        cutTransitionStartRef.current = 0;
      }
    }

    // Subtle whip-flash flare sweep (zero black curtain dip over smooth cross-dissolves)
    if (transType === "flash" && transT < 1 && sceneIndex > 0) {
      const fx = transEase * w * 1.4 - w * 0.2;
      const flare = ctx.createLinearGradient(fx - 120, 0, fx + 120, h);
      flare.addColorStop(0, "rgba(255,255,255,0)");
      flare.addColorStop(0.5, `rgba(255,255,255,${(1 - transEase) * 0.48})`);
      flare.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = flare;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle speaking indicator for Avatar mode
    if (showAvatarPulse && isPlaying) {
      const baseX = 24;
      const baseY = 36;
      ctx.fillStyle = "rgba(11, 13, 17, 0.55)";
      ctx.beginPath();
      ctx.roundRect(baseX - 8, baseY - 14, 58, 28, 8);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const amp = Math.abs(Math.sin(timeSec * 8 + i * 1.1)) * 12 + 4;
        ctx.fillStyle = activeScene.accentHex || "#3b82f6";
        ctx.fillRect(baseX + i * 8, baseY - amp / 2, 4, amp);
      }
    }

    // Subtle bottom contrast scrim when captions are enabled
    if (captionsEnabled) {
      const scrimGrad = ctx.createLinearGradient(0, h * 0.6, 0, h);
      scrimGrad.addColorStop(0, "rgba(11,13,17,0)");
      scrimGrad.addColorStop(1, "rgba(11,13,17,0.72)");
      ctx.fillStyle = scrimGrad;
      ctx.fillRect(0, h * 0.6, w, h * 0.4);
    }

    // Verbatim word-by-word kinetic Shorts captions revealed right when each word is spoken, color-coded per speaker!
    if (captionsEnabled && captionAlpha > 0.02) {
      const text = (activeScene.narration || activeScene.onScreenText || "").trim();
      const speakerIdx = Math.max(
        0,
        (activeScene.animationSpec?.characters || []).findIndex((c) => c.speaking)
      );
      const speakerColors = ["#facc15", "#38bdf8", "#4ade80"];
      drawShortsCaptions(
        ctx,
        text,
        w,
        h,
        aspectRatio,
        captionStyle,
        speakerColors[speakerIdx % speakerColors.length],
        captionProgress,
        captionProgress,
        captionAlpha
      );
    }
  };
  drawFrameRef.current = drawFrame;

  useEffect(() => {
    liveTimeRef.current = currentTime;
    if (!isPlaying) {
      drawFrame(currentTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTime, aspectRatio, captionStyle, captionsEnabled, scenes, sceneTimings, isPlaying, showAvatarPulse]);

  // Keep live volume and matched voice pitch rate synced
  useEffect(() => {
    if (voiceAudioRef.current) {
      voiceAudioRef.current.muted = isMuted;
      voiceAudioRef.current.volume = Math.max(0, Math.min(1, voiceVolume));
      voiceAudioRef.current.playbackRate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
    }
    if (bgAudioRef.current) {
      bgAudioRef.current.muted = isMuted;
      bgAudioRef.current.volume = Math.max(0, Math.min(1, bgAudioVolume));
    }
    if (ambientGainRef.current) {
      ambientGainRef.current.gain.value = isMuted ? 0 : Math.max(0, Math.min(1, bgAudioVolume));
    }
  }, [isMuted, voiceVolume, bgAudioVolume, voicePlaybackRate]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      voiceAudioRef.current?.pause();
      bgAudioRef.current?.pause();
      stopAmbientPreview();
      videosRef.current.forEach((vid) => vid.pause());
      return;
    }

    liveTimeRef.current = currentTime;
    lastTimeRef.current = performance.now();
    lastUiSyncRef.current = lastTimeRef.current;

    if (voiceAudioRef.current && audioUrl) {
      const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
      voiceAudioRef.current.currentTime = Math.min(liveTimeRef.current * rate, voiceAudioRef.current.duration || liveTimeRef.current * rate);
      voiceAudioRef.current.volume = Math.max(0, Math.min(1, voiceVolume));
      voiceAudioRef.current.playbackRate = rate;
      voiceAudioRef.current.muted = isMuted;
      voiceAudioRef.current.play().catch(() => {});
    }

    if (bgAudioRef.current && bgAudioUrl) {
      bgAudioRef.current.currentTime = liveTimeRef.current % (bgAudioRef.current.duration || 60);
      bgAudioRef.current.volume = Math.max(0, Math.min(1, bgAudioVolume));
      bgAudioRef.current.muted = isMuted;
      bgAudioRef.current.play().catch(() => {});
    } else if (bgAmbientPreset !== "none") {
      startAmbientPreview(liveTimeRef.current);
    }

    // Zero-lag direct rAF loop: renders canvas at native 60fps WITHOUT re-rendering React every frame!
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;
      const audioEl = voiceAudioRef.current;
      const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
      const maxDur = totalDurationRef.current;

      let next = liveTimeRef.current + dt;
      if (audioEl && audioUrl && !audioEl.paused && !audioEl.ended && Number.isFinite(audioEl.currentTime)) {
        next = audioEl.currentTime / rate;
      } else if (audioEl && audioUrl && audioEl.ended) {
        liveTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        videosRef.current.forEach((v) => v.pause());
        return;
      }

      if (next >= maxDur) {
        liveTimeRef.current = 0;
        setCurrentTime(0);
        setIsPlaying(false);
        videosRef.current.forEach((v) => v.pause());
        return;
      }

      liveTimeRef.current = next;
      const info = getActiveSceneInfo(next);
      videosRef.current.forEach((vid, url) => {
        if (!info.scene?.isProcedural && info.scene?.mediaType === "video" && url === info.scene.mediaUrl) {
          if (vid.paused) vid.play().catch(() => {});
        } else if (!vid.paused) {
          vid.pause();
        }
      });

      drawFrameRef.current?.(next);

      // Silently pre-warm the upcoming 3D scene stage so transitions never stall
      if (info.sceneIndex !== lastPrewarmedSceneRef.current) {
        lastPrewarmedSceneRef.current = info.sceneIndex;
        const nextScene = scenes[info.sceneIndex + 1];
        if (nextScene?.animationSpec) {
          const { w, h } = dims;
          setTimeout(() => {
            try {
              preloadThreeShortsScene(nextScene.animationSpec!, nextScene.accentHex || "#3b82f6", w, h);
            } catch {
              // Ignore idle prewarm errors
            }
          }, 80);
        }
      }

      // Smooth ~10fps UI clock & slider sync keeps seconds ticking cleanly with near-zero React cost
      if (now - lastUiSyncRef.current >= 100) {
        lastUiSyncRef.current = now;
        setCurrentTime(next);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopAmbientPreview();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, audioUrl, bgAudioUrl, bgAmbientPreset, voicePlaybackRate]);

  const handleTogglePlay = () => {
    if (currentTime >= totalDuration) setCurrentTime(0);
    setIsPlaying((p) => !p);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.currentTime = 0;
    }
    if (bgAudioRef.current) {
      bgAudioRef.current.pause();
      bgAudioRef.current.currentTime = 0;
    }
    videosRef.current.forEach((v) => {
      v.pause();
      v.currentTime = 0;
    });
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || scenes.length === 0) return;
    if (typeof MediaRecorder === "undefined") {
      setExportError("Video export requires a modern browser with MediaRecorder support.");
      return;
    }

    setExportError(null);
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);

    let audioCtx: AudioContext | null = null;
    const sourcesToStop: AudioBufferSourceNode[] = [];

    try {
      const stream = canvas.captureStream(30);
      let exportDuration = Math.min(totalDuration, 180);
      let exportTimings = sceneTimings;

      try {
        audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        let hasAudioTrack = false;

        if (audioUrl) {
          const resp = await fetch(audioUrl);
          const decoded = await audioCtx.decodeAudioData(await resp.arrayBuffer());
          const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
          const realDur = decoded.duration / rate;
          if (realDur > 0.5 && Number.isFinite(realDur)) {
            exportDuration = Math.min(realDur, 180);
            const explicitSum = scenes.reduce((acc, s) => acc + Math.max(0.4, Number(s.durationSec) || 0), 0);
            const useExplicit = explicitSum > 0.5 && Math.abs(explicitSum - realDur) / realDur < 0.22;
            const weights = useExplicit
              ? scenes.map((s) => Math.max(0.4, Number(s.durationSec) || 1))
              : scenes.map((s) =>
                  Math.max(1, (s.narration || s.onScreenText || "").trim().split(/\s+/).filter(Boolean).length)
                );
            const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
            let cursor = 0;
            exportTimings = scenes.map((_, i) => {
              const dur = (weights[i] / weightSum) * exportDuration;
              const start = cursor;
              cursor += dur;
              return { start, end: cursor, dur };
            });
          }
          const src = audioCtx.createBufferSource();
          src.buffer = decoded;
          src.playbackRate.value = rate;
          const gain = audioCtx.createGain();
          gain.gain.value = Math.max(0, Math.min(1, voiceVolume));
          src.connect(gain);
          gain.connect(dest);
          sourcesToStop.push(src);
          hasAudioTrack = true;
        }

        if (bgAudioUrl) {
          const resp = await fetch(bgAudioUrl);
          const decoded = await audioCtx.decodeAudioData(await resp.arrayBuffer());
          const src = audioCtx.createBufferSource();
          src.buffer = decoded;
          src.loop = true;
          const gain = audioCtx.createGain();
          gain.gain.value = Math.max(0, Math.min(1, bgAudioVolume));
          src.connect(gain);
          gain.connect(dest);
          sourcesToStop.push(src);
          hasAudioTrack = true;
        } else if (bgAmbientPreset !== "none") {
          const ambientBuf = createAmbientBuffer(audioCtx, bgAmbientPreset, Math.min(90, exportDuration));
          if (ambientBuf) {
            const src = audioCtx.createBufferSource();
            src.buffer = ambientBuf;
            src.loop = true;
            const gain = audioCtx.createGain();
            gain.gain.value = Math.max(0, Math.min(1, bgAudioVolume));
            src.connect(gain);
            gain.connect(dest);
            sourcesToStop.push(src);
            hasAudioTrack = true;
          }
        }

        if (hasAudioTrack) {
          dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        }
      } catch {
        // Continue smoothly if audio decode fails
      }

      const preferredMime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : MediaRecorder.isTypeSupported("video/webm")
        ? "video/webm"
        : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      });

      videosRef.current.forEach((v) => {
        v.currentTime = 0;
      });

      recorder.start();
      sourcesToStop.forEach((s) => s.start(0));

      const startPerf = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          const elapsed = (performance.now() - startPerf) / 1000;
          const clamped = Math.min(elapsed, exportDuration);
          const info = getActiveSceneInfo(clamped, exportTimings);
          videosRef.current.forEach((vid, url) => {
            if (!info.scene?.isProcedural && info.scene?.mediaType === "video" && url === info.scene.mediaUrl) {
              if (vid.paused) vid.play().catch(() => {});
            } else if (!vid.paused) {
              vid.pause();
            }
          });
          drawFrame(clamped, exportTimings);
          setExportProgress(Math.round((clamped / exportDuration) * 100));
          if (elapsed >= exportDuration) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      sourcesToStop.forEach((s) => {
        try {
          s.stop();
        } catch {
          // ignore
        }
      });
      videosRef.current.forEach((v) => v.pause());
      if (audioCtx) await audioCtx.close().catch(() => {});

      const blob = await done;
      const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "rissey-short";
      const filename = `${safeName}.webm`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onExportComplete?.(filename);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Could not export video.");
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const aspectClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] max-h-[520px]"
      : aspectRatio === "4:5"
      ? "aspect-[4/5] max-h-[480px]"
      : aspectRatio === "1:1"
      ? "aspect-square max-h-[450px]"
      : "aspect-[16/9] w-full";

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4">
        <canvas
          ref={canvasRef}
          width={dims.w}
          height={dims.h}
          className={`${aspectClass} w-auto max-w-full rounded-lg bg-[#0b0d11] shadow-sm`}
        />
        {audioUrl ? (
          <audio
            ref={voiceAudioRef}
            src={audioUrl}
            preload="auto"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0.5) setRealVoiceDuration(d);
            }}
            onDurationChange={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0.5) setRealVoiceDuration(d);
            }}
          />
        ) : null}
        {bgAudioUrl ? <audio ref={bgAudioRef} src={bgAudioUrl} loop preload="auto" /> : null}
      </div>

      <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isExporting || scenes.length === 0}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            aria-label={isPlaying ? "Pause preview" : "Play preview"}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={isExporting}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            aria-label="Restart preview"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <div className="flex flex-1 flex-col gap-1">
            <input
              type="range"
              min={0}
              max={totalDuration}
              step={0.05}
              value={Math.min(currentTime, totalDuration)}
              onChange={(e) => {
                const next = Number(e.target.value);
                liveTimeRef.current = next;
                setCurrentTime(next);
                drawFrameRef.current?.(next);
                if (voiceAudioRef.current && audioUrl) {
                  const rate = Math.max(0.85, Math.min(1.2, voicePlaybackRate));
                  voiceAudioRef.current.currentTime = Math.min(next * rate, voiceAudioRef.current.duration || next);
                }
              }}
              aria-label="Timeline position"
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
            />
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(totalDuration)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMuted((m) => !m)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            aria-label={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-2.5">
          <div className="text-xs text-[var(--text-muted)] tabular-nums">
            {scenes.length} clips · {formatDuration(totalDuration)}
          </div>
          <button
            type="button"
            onClick={handleExportVideo}
            disabled={isExporting || scenes.length === 0}
            className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-[var(--text-primary)] px-3.5 py-2 text-xs font-medium text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-45"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Exporting {exportProgress}%</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Export Video</span>
              </>
            )}
          </button>
        </div>

        {exportError ? <p className="text-xs text-red-500">{exportError}</p> : null}
      </div>
    </div>
  );
}
