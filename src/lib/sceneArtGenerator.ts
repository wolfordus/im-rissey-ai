import type { AspectRatio } from "../types";

export type VisualMotif =
  | "sunlit-horizon"
  | "architectural-arches"
  | "studio-spotlight"
  | "wave-contours"
  | "orbit-rings"
  | "editorial-grid"
  | "botanical-forms"
  | "kinetic-bars";

export interface SceneArtSpec {
  aspectRatio: AspectRatio;
  topHex: string;
  bottomHex: string;
  accentHex: string;
  motif: VisualMotif;
  focalLabel?: string;
  sceneIndex: number;
  seed?: number;
}

const ART_DIMS: Record<AspectRatio, { w: number; h: number }> = {
  "9:16": { w: 720, h: 1280 },
  "16:9": { w: 1280, h: 720 },
  "1:1": { w: 960, h: 960 },
  "4:5": { w: 768, h: 960 },
};

function sanitizeHex(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates bespoke, high-resolution editorial motion-graphic visual frames
 * tailored to each scene's AI-directed color palette, motif, and topic label.
 * Runs 100% free in the browser with zero external requests or watermarks.
 */
export function generateSceneArtworkDataUrl(spec: SceneArtSpec): string {
  const { w, h } = ART_DIMS[spec.aspectRatio];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const top = sanitizeHex(spec.topHex, "#131b2e");
  const bottom = sanitizeHex(spec.bottomHex, "#0b0d14");
  const accent = sanitizeHex(spec.accentHex, "#3b82f6");
  const rand = seededRand((spec.seed ?? 42) + spec.sceneIndex * 997);

  // 1. Rich multi-stop atmospheric background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.35, h);
  bgGrad.addColorStop(0, top);
  bgGrad.addColorStop(1, bottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Soft directional ambient light bloom
  const glowX = w * (0.25 + rand() * 0.5);
  const glowY = h * (0.2 + rand() * 0.35);
  const glow = ctx.createRadialGradient(glowX, glowY, w * 0.04, glowX, glowY, Math.max(w, h) * 0.65);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(0.5, `${accent}18`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();

  // 3. Topic-specific artistic vector motif
  switch (spec.motif) {
    case "sunlit-horizon": {
      const sunY = h * 0.44;
      const sunR = Math.min(w, h) * 0.2;
      const sunGrad = ctx.createRadialGradient(w / 2, sunY, 10, w / 2, sunY, sunR * 1.8);
      sunGrad.addColorStop(0, `${accent}ee`);
      sunGrad.addColorStop(0.45, `${accent}55`);
      sunGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(w / 2, sunY, sunR * 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Layered atmospheric ridge silhouettes
      for (let layer = 0; layer < 4; layer++) {
        const baseY = h * (0.48 + layer * 0.09);
        ctx.fillStyle = `rgba(10, 12, 18, ${0.18 + layer * 0.16})`;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          const ridge =
            Math.sin((x / w) * Math.PI * (2 + layer * 0.6) + layer * 1.4 + rand() * 0.05) * (28 - layer * 4) +
            Math.cos((x / w) * Math.PI * 4.5 + layer) * 12;
          ctx.lineTo(x, baseY + ridge);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case "architectural-arches": {
      for (let i = 0; i < 4; i++) {
        const radius = Math.min(w, h) * (0.46 - i * 0.09);
        const cx = w / 2;
        const cy = h * 0.46;
        ctx.strokeStyle = i === 0 ? `${accent}aa` : `rgba(255,255,255,${0.08 + i * 0.06})`;
        ctx.lineWidth = i === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, Math.PI, 0, false);
        ctx.lineTo(cx + radius, h * 0.88);
        ctx.moveTo(cx - radius, cy);
        ctx.lineTo(cx - radius, h * 0.88);
        ctx.stroke();
      }
      ctx.fillStyle = `${accent}26`;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.46, Math.min(w, h) * 0.18, Math.PI, 0);
      ctx.lineTo(w / 2 + Math.min(w, h) * 0.18, h * 0.88);
      ctx.lineTo(w / 2 - Math.min(w, h) * 0.18, h * 0.88);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case "orbit-rings": {
      const cx = w / 2;
      const cy = h * 0.44;
      for (let i = 1; i <= 5; i++) {
        const rx = Math.min(w, h) * (0.09 * i);
        const ry = rx * (0.58 + (i % 2) * 0.16);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((i - 2) * 0.24);
        ctx.strokeStyle = i === 2 ? `${accent}cc` : `rgba(255,255,255,${0.12 + i * 0.025})`;
        ctx.lineWidth = i === 2 ? 3 : 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting focal node
        const angle = rand() * Math.PI * 2;
        ctx.fillStyle = i === 2 ? "#ffffff" : accent;
        ctx.beginPath();
        ctx.arc(Math.cos(angle) * rx, Math.sin(angle) * ry, i === 2 ? 9 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case "wave-contours": {
      for (let line = 0; line < 14; line++) {
        const yBase = h * (0.18 + line * 0.048);
        ctx.strokeStyle =
          line === 5 || line === 6 ? `${accent}cc` : `rgba(255,255,255,${0.06 + (line % 3) * 0.04})`;
        ctx.lineWidth = line === 5 ? 3 : 1.5;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 14) {
          const wave =
            Math.sin((x / w) * Math.PI * 2.4 + line * 0.45) * (28 + line * 2.5) +
            Math.cos((x / w) * Math.PI * 5 + line * 0.2) * 10;
          if (x === 0) ctx.moveTo(x, yBase + wave);
          else ctx.lineTo(x, yBase + wave);
        }
        ctx.stroke();
      }
      break;
    }

    case "kinetic-bars": {
      const barCount = 12;
      const barW = (w * 0.72) / barCount;
      const startX = w * 0.14;
      const baseY = h * 0.66;
      for (let i = 0; i < barCount; i++) {
        const heightRatio = 0.22 + Math.pow((i + 1) / barCount, 1.35) * 0.58 + (rand() * 0.14 - 0.07);
        const bh = Math.min(h * 0.44, h * heightRatio * 0.6);
        const x = startX + i * barW + barW * 0.15;
        ctx.fillStyle = i >= barCount - 3 ? accent : `rgba(255,255,255,${0.12 + (i / barCount) * 0.18})`;
        ctx.beginPath();
        ctx.roundRect(x, baseY - bh, barW * 0.7, bh, 8);
        ctx.fill();
      }
      break;
    }

    case "editorial-grid": {
      const step = Math.round(Math.min(w, h) / 10);
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // Sculptural offset blocks
      ctx.fillStyle = `${accent}30`;
      ctx.beginPath();
      ctx.roundRect(w * 0.14, h * 0.22, w * 0.44, h * 0.3, 20);
      ctx.fill();
      ctx.strokeStyle = `${accent}aa`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w * 0.36, h * 0.32, w * 0.48, h * 0.28, 20);
      ctx.stroke();
      break;
    }

    case "botanical-forms": {
      const cx = w * 0.5;
      const cy = h * 0.46;
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((i * Math.PI) / 3 + 0.3);
        ctx.fillStyle = i % 2 === 0 ? `${accent}2c` : "rgba(255,255,255,0.08)";
        ctx.beginPath();
        ctx.ellipse(0, -Math.min(w, h) * 0.16, Math.min(w, h) * 0.085, Math.min(w, h) * 0.21, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }

    case "studio-spotlight":
    default: {
      // Soft diagonal light beams
      ctx.save();
      ctx.translate(w * 0.5, 0);
      const beam = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      beam.addColorStop(0, `${accent}4a`);
      beam.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-w * 0.16, 0);
      ctx.lineTo(w * 0.16, 0);
      ctx.lineTo(w * 0.48, h);
      ctx.lineTo(-w * 0.48, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Clean floating lens rings
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.42, Math.min(w, h) * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `${accent}aa`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.42, Math.min(w, h) * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();

  // 4. Optional crisp focal editorial numeral / word inside frame upper center
  if (spec.focalLabel && spec.focalLabel.trim()) {
    const label = spec.focalLabel.trim().slice(0, 14);
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontSize = label.length <= 4 ? Math.round(Math.min(w, h) * 0.17) : Math.round(Math.min(w, h) * 0.085);
    ctx.font = `700 ${fontSize}px "Bricolage Grotesque", sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 24;
    ctx.fillText(label, w / 2, h * 0.36);
    ctx.restore();
  }

  // 5. Subtle tactile film grain overlay
  ctx.fillStyle = "rgba(255,255,255,0.018)";
  for (let i = 0; i < 650; i++) {
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  // 6. Quiet optical vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.48)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  return canvas.toDataURL("image/jpeg", 0.9);
}

const DEFAULT_PALETTES = [
  { top: "#172038", bottom: "#0a0d14", accent: "#3b82f6" },
  { top: "#132a2e", bottom: "#091013", accent: "#2dd4bf" },
  { top: "#2c1f1a", bottom: "#100c0a", accent: "#f59e0b" },
  { top: "#221c33", bottom: "#0c0a14", accent: "#818cf8" },
  { top: "#1b2420", bottom: "#0b0f0d", accent: "#4ade80" },
];

export const ALL_MOTIFS: VisualMotif[] = [
  "sunlit-horizon",
  "architectural-arches",
  "studio-spotlight",
  "wave-contours",
  "orbit-rings",
  "editorial-grid",
  "botanical-forms",
  "kinetic-bars",
];

export function pickFallbackPalette(index: number) {
  return DEFAULT_PALETTES[index % DEFAULT_PALETTES.length];
}
