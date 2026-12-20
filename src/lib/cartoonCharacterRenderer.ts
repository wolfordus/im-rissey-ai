import type {
  AnimatedCharacterSpec,
  AnimatedSceneSpec,
  AnimationVisualStyle,
  CharacterAccessory,
  CharacterProp,
  SceneBackground,
  SceneKind,
} from "../types";

export interface CartoonRenderOptions {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  spec: AnimatedSceneSpec;
  sceneTime: number;
  sceneProgress: number;
  sceneIndex: number;
  accentHex?: string;
  speechLevel?: number;
  isSpeaking?: boolean;
}

function safeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim() : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = safeHex(hex, "#3b82f6").slice(1);
  return [
    parseInt(c.slice(0, 2), 16),
    parseInt(c.slice(2, 4), 16),
    parseInt(c.slice(4, 6), 16),
  ];
}

function shade(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (factor < 0) {
    const k = 1 + factor;
    return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
  }
  return `rgb(${Math.round(r + (255 - r) * factor)},${Math.round(g + (255 - g) * factor)},${Math.round(b + (255 - b) * factor)})`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Snappy spring overshoot easing for scroll-stopping Shorts entrances */
function easeOutBack(x: number): number {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** Real 2-bone Inverse Kinematics solver for natural bent elbows & lively arm motion */
function solveElbow(
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  l1: number,
  l2: number,
  bendDir: number
): [number, number] {
  const dx = hx - sx;
  const dy = hy - sy;
  const dist = Math.max(8, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy)));
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mx = sx + (a * dx) / dist;
  const my = sy + (a * dy) / dist;
  const nx = -dy / dist;
  const ny = dx / dist;
  return [mx + nx * h * bendDir, my + ny * h * bendDir];
}

const INK = "#0d111a";

/**
 * Draws a beveled 3D extruded prism with real yaw depth, lit top face, shaded side face,
 * gradient front face, specular highlight streak, and colored environmental rim light.
 */
function drawBox3D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  depth: number,
  yaw: number, // -1..1 (positive shows left side, negative shows right side)
  baseHex: string,
  rimHex: string,
  radius = 6
) {
  const halfW = w / 2;
  const halfH = h / 2;
  const sideW = Math.abs(yaw) * depth;
  const topH = depth * 0.24;
  const frontShift = yaw * depth * 0.22;

  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;

  // 1. Side extruded face (gives instant convincing 3D volume!)
  if (sideW > 1.5) {
    ctx.fillStyle = shade(baseHex, -0.34);
    ctx.beginPath();
    if (yaw > 0) {
      // Left side visible
      ctx.moveTo(cx + frontShift - halfW, cy - halfH);
      ctx.lineTo(cx + frontShift - halfW - sideW, cy - halfH - topH * 0.55);
      ctx.lineTo(cx + frontShift - halfW - sideW, cy + halfH - topH * 0.55);
      ctx.lineTo(cx + frontShift - halfW, cy + halfH);
    } else {
      // Right side visible
      ctx.moveTo(cx + frontShift + halfW, cy - halfH);
      ctx.lineTo(cx + frontShift + halfW + sideW, cy - halfH - topH * 0.55);
      ctx.lineTo(cx + frontShift + halfW + sideW, cy + halfH - topH * 0.55);
      ctx.lineTo(cx + frontShift + halfW, cy + halfH);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 2. Top sky-lit face
  ctx.fillStyle = shade(baseHex, 0.26);
  ctx.beginPath();
  ctx.moveTo(cx + frontShift - halfW, cy - halfH);
  ctx.lineTo(cx + frontShift - halfW - yaw * depth, cy - halfH - topH);
  ctx.lineTo(cx + frontShift + halfW - yaw * depth, cy - halfH - topH);
  ctx.lineTo(cx + frontShift + halfW, cy - halfH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. Front glossy shaded face
  const fX = cx + frontShift - halfW;
  const fY = cy - halfH;
  const grad = ctx.createLinearGradient(fX, fY, fX + w * 0.85, fY + h);
  grad.addColorStop(0, shade(baseHex, 0.16));
  grad.addColorStop(0.55, baseHex);
  grad.addColorStop(1, shade(baseHex, -0.22));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(fX, fY, w, h, radius);
  ctx.fill();

  // Soft glossy highlight sheen inside front face
  ctx.save();
  ctx.clip();
  const shine = ctx.createLinearGradient(fX, fY, fX + w, fY + h * 0.45);
  shine.addColorStop(0, "rgba(255,255,255,0.28)");
  shine.addColorStop(0.45, "rgba(255,255,255,0.04)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = shine;
  ctx.fillRect(fX, fY, w, h * 0.55);

  // Colored cinematic rim light strip
  ctx.fillStyle = rgba(rimHex, 0.52);
  ctx.fillRect(fX + w - 4.5, fY, 4.5, h);
  ctx.restore();

  // Crisp outer ink edge
  ctx.beginPath();
  ctx.roundRect(fX, fY, w, h, radius);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders a 3D volumetric tube limb (smooth specular highlight + shaded core).
 */
function drawSegment3D(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  baseHex: string,
  rimHex: string,
  isBlocky: boolean
) {
  ctx.save();
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(4, Math.hypot(x2 - x1, y2 - y1));

  if (isBlocky) {
    ctx.translate(x1, y1);
    ctx.rotate(angle);
    const pad = thickness * 0.18;
    const h = thickness * 0.92;
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, shade(baseHex, 0.24));
    g.addColorStop(0.45, baseHex);
    g.addColorStop(1, shade(baseHex, -0.32));
    ctx.fillStyle = g;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-pad, -h / 2, len + pad * 2, h, 5);
    ctx.fill();
    // Subtle top bevel shine
    ctx.fillStyle = rgba(rimHex, 0.35);
    ctx.fillRect(0, -h / 2 + 1.5, len, 3);
    ctx.stroke();
  } else {
    // Smooth 3D Pixar-style rounded capsule
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = thickness + 5.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = shade(baseHex, -0.2);
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = shade(baseHex, 0.22);
    ctx.lineWidth = thickness * 0.42;
    ctx.beginPath();
    ctx.moveTo(x1 - Math.sin(angle) * thickness * 0.16, y1 + Math.cos(angle) * thickness * 0.16);
    ctx.lineTo(x2 - Math.sin(angle) * thickness * 0.16, y2 + Math.cos(angle) * thickness * 0.16);
    ctx.stroke();
  }
  ctx.restore();
}

function getEnvLighting(
  bg: SceneBackground,
  timeOfDay: AnimatedSceneSpec["timeOfDay"]
): { skyTop: string; skyMid: string; skyBot: string; rimHex: string; hazeHex: string } {
  if (bg === "city-street-rain") {
    return {
      skyTop: "#091026",
      skyMid: "#132146",
      skyBot: "#2a2b5c",
      rimHex: "#38bdf8",
      hazeHex: "#38bdf8",
    };
  }
  if (bg === "snow-night") {
    return {
      skyTop: "#0b132b",
      skyMid: "#1c2541",
      skyBot: "#3a506b",
      rimHex: "#bae6fd",
      hazeHex: "#e0f2fe",
    };
  }
  if (bg === "rooftop-sunset" || timeOfDay === "sunset") {
    return {
      skyTop: "#2e1065",
      skyMid: "#9a3412",
      skyBot: "#fbbf24",
      rimHex: "#fde047",
      hazeHex: "#fb923c",
    };
  }
  if (bg === "stage-spotlight") {
    return {
      skyTop: "#09071a",
      skyMid: "#1e1042",
      skyBot: "#0b1120",
      rimHex: "#c084fc",
      hazeHex: "#818cf8",
    };
  }
  if (bg === "stadium-field") {
    return {
      skyTop: "#071026",
      skyMid: "#132959",
      skyBot: "#1e3a8a",
      rimHex: "#60a5fa",
      hazeHex: "#38bdf8",
    };
  }
  if (timeOfDay === "night") {
    return {
      skyTop: "#090e20",
      skyMid: "#162447",
      skyBot: "#1f4068",
      rimHex: "#7dd3fc",
      hazeHex: "#60a5fa",
    };
  }
  if (["bedroom-desk", "office-work", "cafe-shop", "kitchen-warm", "gym-training", "school-hall"].includes(bg)) {
    return {
      skyTop: "#13172b",
      skyMid: "#1f2744",
      skyBot: "#2c3556",
      rimHex: bg === "cafe-shop" || bg === "kitchen-warm" ? "#fbbf24" : "#38bdf8",
      hazeHex: bg === "cafe-shop" || bg === "kitchen-warm" ? "#f59e0b" : "#60a5fa",
    };
  }
  return {
    skyTop: "#0284c7",
    skyMid: "#38bdf8",
    skyBot: "#bae6fd",
    rimHex: "#fef08a",
    hazeHex: "#e0f2fe",
  };
}

/** Draws a 3D perspective receding floor grid for dramatic spatial depth */
function drawPerspectiveFloor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  groundY: number,
  camOrbit: number,
  scrollZ: number,
  baseHex: string,
  lineHex: string
) {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, groundY, w, h - groundY);

  const vanishX = w * 0.5 - camOrbit * w * 0.35;
  ctx.save();
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 1.6;
  // Perspective radial lines
  for (let i = -7; i <= 7; i++) {
    const bottomX = w * 0.5 + i * (w * 0.14) + camOrbit * w * 0.12;
    ctx.beginPath();
    ctx.moveTo(vanishX + i * 14, groundY);
    ctx.lineTo(bottomX, h);
    ctx.stroke();
  }
  // Horizontal receding depth lines
  for (let i = 0; i < 8; i++) {
    const p = ((i / 8) + scrollZ) % 1;
    const y = groundY + p * p * (h - groundY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVolumetricBeams(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  colorHex: string,
  count = 3
) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const baseX = w * ((i + 0.5) / count);
    const sway = Math.sin(t * 0.9 + i * 2.1) * 0.16;
    ctx.save();
    ctx.translate(baseX, -30);
    ctx.rotate(sway + (i - 1) * 0.18);
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.92);
    g.addColorStop(0, rgba(colorHex, 0.24));
    g.addColorStop(0.65, rgba(colorHex, 0.05));
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(24, 0);
    ctx.lineTo(145, h);
    ctx.lineTo(-145, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spec: AnimatedSceneSpec,
  t: number,
  groundY: number,
  camOrbit: number,
  accent: string,
  light: ReturnType<typeof getEnvLighting>
) {
  const { background: bg, timeOfDay } = spec;
  const isIndoor = [
    "bedroom-desk",
    "office-work",
    "cafe-shop",
    "kitchen-warm",
    "gym-training",
    "school-hall",
    "stage-spotlight",
  ].includes(bg);

  // Rich sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY + 40);
  skyGrad.addColorStop(0, light.skyTop);
  skyGrad.addColorStop(0.55, light.skyMid);
  skyGrad.addColorStop(1, light.skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  if (!isIndoor) {
    if (timeOfDay === "night" || bg === "city-street-rain" || bg === "snow-night" || bg === "stadium-field") {
      // Twinkling stars
      for (let i = 0; i < 48; i++) {
        const sx = (hash(i * 5.7) * w - camOrbit * 18 + w) % w;
        const sy = hash(i * 3.1) * groundY * 0.56;
        const tw = 0.35 + Math.sin(t * 3.2 + i * 1.7) * 0.45;
        ctx.fillStyle = `rgba(255,255,255,${tw})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1 + hash(i * 9) * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing cinematic moon
      const mx = w * 0.78 - camOrbit * 24;
      const my = groundY * 0.2;
      const mg = ctx.createRadialGradient(mx, my, 12, mx, my, 92);
      mg.addColorStop(0, "rgba(254,249,195,0.95)");
      mg.addColorStop(0.32, "rgba(186,230,253,0.38)");
      mg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(mx, my, Math.min(w, h) * 0.056, 0, Math.PI * 2);
      ctx.fill();
    } else if (timeOfDay === "sunset" || bg === "rooftop-sunset") {
      const sunX = w * 0.5 - camOrbit * 28;
      const sunY = groundY * 0.58;
      const sg = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, w * 0.55);
      sg.addColorStop(0, "#fef9c3");
      sg.addColorStop(0.28, "rgba(251,146,60,0.75)");
      sg.addColorStop(1, "rgba(251,146,60,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, groundY + 40);
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(sunX, sunY, Math.min(w, h) * 0.1, 0, Math.PI * 2);
      ctx.fill();
      drawVolumetricBeams(ctx, w, h, t, "#fde047", 2);
    } else {
      // Bright sun with rotating rays + fluffy layered 3D clouds
      const sx = w * 0.8 - camOrbit * 20;
      const sy = groundY * 0.18;
      const sg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 110);
      sg.addColorStop(0, "#ffffff");
      sg.addColorStop(0.32, "rgba(253,224,71,0.7)");
      sg.addColorStop(1, "rgba(253,224,71,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, 110, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        const cx = ((hash(i * 11) * w + t * (16 + i * 5) - camOrbit * 36) % (w + 220)) - 110;
        const cy = groundY * (0.12 + hash(i * 7) * 0.24);
        const cr = Math.min(w, h) * (0.044 + hash(i * 3) * 0.025);
        // Subtle 3D cloud underside shade
        ctx.fillStyle = "rgba(186,230,253,0.75)";
        ctx.beginPath();
        ctx.arc(cx, cy + 5, cr, 0, Math.PI * 2);
        ctx.arc(cx + cr * 0.8, cy + 2, cr * 0.88, 0, Math.PI * 2);
        ctx.arc(cx + cr * 1.55, cy + 5, cr * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.arc(cx + cr * 0.8, cy - cr * 0.28, cr * 0.9, 0, Math.PI * 2);
        ctx.arc(cx + cr * 1.55, cy, cr * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  switch (bg) {
    case "city-street-rain":
    case "city-street-day":
    case "snow-night":
    case "car-road": {
      const isNight = bg === "city-street-rain" || bg === "snow-night" || timeOfDay === "night";
      // Far parallax buildings (extruded 3D silhouettes!)
      const bCount = 8;
      const bw = w / 4.8;
      for (let i = 0; i < bCount; i++) {
        const bx = i * bw * 0.74 - 30 - camOrbit * 42;
        const bh = groundY * (0.38 + hash(i * 4.3) * 0.44);
        const sideW = 18;
        ctx.fillStyle = isNight ? "#0d1528" : "#475569";
        ctx.fillRect(bx - sideW, groundY - bh + 8, sideW, bh);
        const bgGrad = ctx.createLinearGradient(bx, groundY - bh, bx + bw, groundY);
        bgGrad.addColorStop(0, isNight ? "#1e2e52" : "#94a3b8");
        bgGrad.addColorStop(1, isNight ? "#0f172a" : "#475569");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(bx, groundY - bh, bw * 0.86, bh);
        ctx.strokeStyle = rgba(light.rimHex, isNight ? 0.28 : 0.14);
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, groundY - bh, bw * 0.86, bh);
        // Glowing neon windows
        for (let wy = groundY - bh + 18; wy < groundY - 26; wy += 26) {
          for (let wx = bx + 10; wx < bx + bw * 0.74; wx += 22) {
            const lit = isNight ? hash(wx * 0.1 + wy * 0.3) > 0.38 : true;
            if (lit) {
              ctx.fillStyle = isNight ? (hash(wx + wy) > 0.78 ? "#38bdf8" : "#fbbf24") : "#e0f2fe";
              ctx.fillRect(wx, wy, 12, 15);
            }
          }
        }
      }

      // Soft horizon atmospheric haze for 3D depth separation
      const haze = ctx.createLinearGradient(0, groundY - 120, 0, groundY + 12);
      haze.addColorStop(0, "rgba(0,0,0,0)");
      haze.addColorStop(1, rgba(light.hazeHex, isNight ? 0.24 : 0.35));
      ctx.fillStyle = haze;
      ctx.fillRect(0, groundY - 120, w, 132);

      // Perspective 3D sidewalk & road
      drawPerspectiveFloor(
        ctx,
        w,
        h,
        groundY,
        camOrbit,
        bg === "car-road" ? (t * 0.7) % 1 : 0,
        bg === "snow-night" ? "#cbd5e1" : isNight ? "#1e293b" : "#64748b",
        isNight ? "rgba(56,189,248,0.16)" : "rgba(255,255,255,0.22)"
      );

      // Wet rain puddle reflections & ripples!
      if (bg === "city-street-rain") {
        const refG = ctx.createLinearGradient(0, groundY, 0, h);
        refG.addColorStop(0, "rgba(254,240,138,0.2)");
        refG.addColorStop(0.5, "rgba(56,189,248,0.14)");
        refG.addColorStop(1, "rgba(15,23,42,0.5)");
        ctx.fillStyle = refG;
        ctx.fillRect(0, groundY, w, h - groundY);
        for (let i = 0; i < 6; i++) {
          const rx = hash(i * 19) * w;
          const ry = groundY + 18 + hash(i * 7) * (h - groundY - 36);
          const phase = (t * 1.6 + i * 0.3) % 1;
          ctx.strokeStyle = `rgba(186,230,253,${(1 - phase) * 0.45})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(rx, ry, 8 + phase * 34, 3 + phase * 9, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Fast moving 3D-shaded passing car
      const carX = ((t * 145) % (w + 300)) - 150;
      const carY = groundY + (h - groundY) * 0.24;
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(carX + 52, carY + 34, 58, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBox3D(ctx, carX + 52, carY + 14, 102, 28, 14, -0.35, isNight ? "#334155" : "#ef4444", light.rimHex, 7);
      drawBox3D(ctx, carX + 48, carY - 12, 58, 22, 12, -0.35, "#bae6fd", "#ffffff", 6);
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(carX + 24, carY + 29, 11, 0, Math.PI * 2);
      ctx.arc(carX + 80, carY + 29, 11, 0, Math.PI * 2);
      ctx.fill();
      if (isNight) {
        const beam = ctx.createLinearGradient(carX + 102, carY + 12, carX + 240, carY + 12);
        beam.addColorStop(0, "rgba(254,240,138,0.58)");
        beam.addColorStop(1, "rgba(254,240,138,0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(carX + 102, carY + 4);
        ctx.lineTo(carX + 240, carY - 26);
        ctx.lineTo(carX + 240, carY + 48);
        ctx.lineTo(carX + 102, carY + 22);
        ctx.closePath();
        ctx.fill();
      }

      // Streetlamp + volumetric warm cone
      const lampX = w * 0.16 - camOrbit * 20;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(lampX - 5, groundY - 230, 10, 232);
      ctx.fillRect(lampX - 5, groundY - 234, 52, 9);
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(lampX + 42, groundY - 224, 12, 0, Math.PI * 2);
      ctx.fill();
      if (isNight) {
        const cone = ctx.createLinearGradient(lampX + 42, groundY - 220, lampX + 42, groundY + 60);
        cone.addColorStop(0, "rgba(254,240,138,0.42)");
        cone.addColorStop(1, "rgba(254,240,138,0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(lampX + 28, groundY - 220);
        ctx.lineTo(lampX + 56, groundY - 220);
        ctx.lineTo(lampX + 185, groundY + 60);
        ctx.lineTo(lampX - 95, groundY + 60);
        ctx.closePath();
        ctx.fill();
      }
      if (bg === "city-street-rain") {
        drawBench3D(ctx, w * 0.34, groundY + 18, 185, light.rimHex);
      }
      break;
    }

    case "small-town": {
      // Rolling vibrant 3D hills
      ctx.fillStyle = timeOfDay === "night" ? "#14532d" : "#22c55e";
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.quadraticCurveTo(w * 0.25 - camOrbit * 35, groundY - 120, w * 0.56, groundY - 45);
      ctx.quadraticCurveTo(w * 0.85 - camOrbit * 25, groundY - 135, w, groundY - 35);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();

      // 3D extruded Roblox-town houses!
      const houses = [
        { x: w * 0.16, hw: w * 0.25, hh: 120, wall: "#fef3c7", roof: "#ef4444", yaw: 0.45 },
        { x: w * 0.5, hw: w * 0.26, hh: 140, wall: "#dbeafe", roof: "#2563eb", yaw: 0.12 - camOrbit * 0.3 },
        { x: w * 0.84, hw: w * 0.25, hh: 118, wall: "#fce7f3", roof: "#9333ea", yaw: -0.45 },
      ];
      houses.forEach((hs) => {
        const hx = hs.x - camOrbit * 48;
        drawBox3D(ctx, hx, groundY - hs.hh / 2, hs.hw, hs.hh, 24, hs.yaw, hs.wall, "#ffffff", 4);
        // 3D Pitched roof prism
        ctx.fillStyle = shade(hs.roof, -0.1);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(hx - hs.hw * 0.58, groundY - hs.hh);
        ctx.lineTo(hx, groundY - hs.hh - 58);
        ctx.lineTo(hx + hs.hw * 0.58, groundY - hs.hh);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Door & glowing windows
        ctx.fillStyle = "#78350f";
        ctx.fillRect(hx - 14, groundY - 46, 28, 46);
        ctx.strokeRect(hx - 14, groundY - 46, 28, 46);
        ctx.fillStyle = timeOfDay === "night" ? "#fde047" : "#7dd3fc";
        ctx.fillRect(hx - hs.hw * 0.32, groundY - hs.hh + 24, 22, 24);
        ctx.strokeRect(hx - hs.hw * 0.32, groundY - hs.hh + 24, 22, 24);
        ctx.fillRect(hx + hs.hw * 0.12, groundY - hs.hh + 24, 22, 24);
        ctx.strokeRect(hx + hs.hw * 0.12, groundY - hs.hh + 24, 22, 24);
      });

      drawPerspectiveFloor(
        ctx,
        w,
        h,
        groundY,
        camOrbit,
        0,
        timeOfDay === "night" ? "#166534" : "#16a34a",
        "rgba(255,255,255,0.22)"
      );
      // Perspective road path right across town
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(0, groundY + 12, w, 68);
      break;
    }

    case "stadium-field": {
      // High-energy Rocket League / esports arena!
      drawVolumetricBeams(ctx, w, h, t, "#3b82f6", 3);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, groundY - 175, w, 175);
      // Animated jumping crowd wave!
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 20; c++) {
          const cx = (c / 19) * w - camOrbit * 28;
          const jump = Math.abs(Math.sin(t * 7 + c * 0.65 + r)) * 9;
          const cy = groundY - 148 + r * 26 - jump;
          ctx.fillStyle = ["#3b82f6", "#f97316", "#facc15", "#e879f9"][(c + r) % 4];
          ctx.beginPath();
          ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Huge bright floodlight orbs
      [0.14, 0.86].forEach((fx, i) => {
        const lx = w * fx - camOrbit * 20;
        const glow = ctx.createRadialGradient(lx, 56, 8, lx, 56, 200);
        glow.addColorStop(0, "#ffffff");
        glow.addColorStop(0.24, rgba(i === 0 ? "#38bdf8" : "#fb923c", 0.65));
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, 56, 200, 0, Math.PI * 2);
        ctx.fill();
      });
      drawPerspectiveFloor(ctx, w, h, groundY, camOrbit, (t * 0.15) % 1, "#15803d", "rgba(255,255,255,0.28)");
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(w / 2 - camOrbit * 20, groundY + (h - groundY) * 0.36, 110, 30, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case "park-bench": {
      ctx.fillStyle = timeOfDay === "night" ? "#14532d" : "#4ade80";
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.quadraticCurveTo(w * 0.3, groundY - 95, w * 0.65, groundY - 30);
      ctx.quadraticCurveTo(w * 0.9, groundY - 85, w, groundY - 25);
      ctx.lineTo(w, groundY);
      ctx.closePath();
      ctx.fill();

      [0.14, 0.86].forEach((fx, idx) => {
        const tx = w * fx - camOrbit * 38;
        const sway = Math.sin(t * 2.2 + idx * 2) * 8;
        ctx.fillStyle = "#78350f";
        ctx.fillRect(tx - 12, groundY - 135, 24, 135);
        ctx.fillStyle = timeOfDay === "night" ? "#166534" : "#15803d";
        ctx.beginPath();
        ctx.arc(tx + sway + 8, groundY - 150, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = timeOfDay === "night" ? "#15803d" : "#22c55e";
        ctx.beginPath();
        ctx.arc(tx + sway, groundY - 160, 58, 0, Math.PI * 2);
        ctx.arc(tx - 36 + sway, groundY - 132, 38, 0, Math.PI * 2);
        ctx.arc(tx + 34 + sway, groundY - 132, 38, 0, Math.PI * 2);
        ctx.fill();
      });

      drawPerspectiveFloor(ctx, w, h, groundY, camOrbit, 0, "#16a34a", "rgba(255,255,255,0.22)");
      drawBench3D(ctx, w * 0.5, groundY + 26, 195, light.rimHex);
      break;
    }

    case "stage-spotlight": {
      drawVolumetricBeams(ctx, w, h, t, accent, 4);
      drawPerspectiveFloor(ctx, w, h, groundY, camOrbit, (t * 0.2) % 1, "#0f172a", rgba(accent, 0.34));
      break;
    }

    case "bedroom-desk":
    case "office-work":
    case "cafe-shop":
    case "kitchen-warm": {
      const isWarm = bg === "cafe-shop" || bg === "kitchen-warm";
      const wallHex = isWarm ? "#451a03" : bg === "office-work" ? "#1e293b" : "#1e1b4b";
      ctx.fillStyle = wallHex;
      ctx.fillRect(0, 0, w, groundY);
      drawVolumetricBeams(ctx, w, h, t, isWarm ? "#fbbf24" : "#38bdf8", 2);
      // Framed 3D window
      drawBox3D(
        ctx,
        w * 0.72 - camOrbit * 24,
        groundY * 0.34,
        w * 0.34,
        groundY * 0.38,
        14,
        -0.3,
        isWarm ? "#fde68a" : "#0ea5e9",
        "#ffffff",
        6
      );
      drawPerspectiveFloor(
        ctx,
        w,
        h,
        groundY,
        camOrbit,
        0,
        isWarm ? "#78350f" : "#334155",
        isWarm ? "rgba(251,191,36,0.18)" : "rgba(56,189,248,0.16)"
      );
      // 3D Desk / counter
      drawBox3D(ctx, w * 0.5, groundY - 22, w * 0.78, 36, 22, camOrbit * 0.4, isWarm ? "#b45309" : "#475569", light.rimHex, 6);
      break;
    }

    default: {
      drawVolumetricBeams(ctx, w, h, t, light.rimHex, 2);
      drawPerspectiveFloor(ctx, w, h, groundY, camOrbit, 0, "#334155", "rgba(255,255,255,0.2)");
      break;
    }
  }
}

function drawBench3D(ctx: CanvasRenderingContext2D, cx: number, y: number, width: number, rimHex: string) {
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.beginPath();
  ctx.ellipse(cx, y + 10, width * 0.55, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  drawBox3D(ctx, cx, y - 58, width, 20, 12, 0.25, "#92400e", rimHex, 4);
  drawBox3D(ctx, cx, y - 34, width, 20, 12, 0.25, "#92400e", rimHex, 4);
  drawBox3D(ctx, cx, y - 14, width + 14, 18, 18, 0.25, "#b45309", rimHex, 4);
}

function drawProp(ctx: CanvasRenderingContext2D, prop: CharacterProp, t: number, rimHex: string) {
  if (prop === "none") return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  switch (prop) {
    case "food-bag":
      drawBox3D(ctx, 0, -8, 32, 34, 14, 0.35, "#d97706", "#fef08a", 4);
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        const sy = -30 - ((t * 36 + i * 12 + 28) % 28);
        ctx.beginPath();
        ctx.arc(i * 10 + Math.sin(t * 5 + i) * 4, sy, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case "coffee-cup":
      drawBox3D(ctx, 0, -8, 22, 26, 10, 0.3, "#f8fafc", rimHex, 4);
      ctx.fillStyle = "#92400e";
      ctx.fillRect(-10, -10, 20, 9);
      break;
    case "money":
      ctx.rotate(-0.15 + Math.sin(t * 6) * 0.08);
      drawBox3D(ctx, 0, -2, 42, 22, 8, 0.3, "#22c55e", "#bbf7d0", 3);
      ctx.fillStyle = "#dcfce7";
      ctx.font = "800 13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$", 0, 0);
      break;
    case "phone":
      drawBox3D(ctx, 0, -6, 18, 30, 6, 0.3, "#0f172a", "#38bdf8", 4);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-5, -15, 10, 18);
      break;
    case "laptop":
      drawBox3D(ctx, 0, 2, 48, 8, 18, 0.2, "#94a3b8", "#38bdf8", 3);
      drawBox3D(ctx, 0, -14, 42, 24, 6, 0.2, "#0f172a", "#38bdf8", 3);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-15, -22, 30, 15);
      break;
    case "controller":
      drawBox3D(ctx, 0, 0, 36, 18, 10, 0.3, "#1e293b", "#60a5fa", 7);
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(8, -2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(13, 3, 3.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "umbrella":
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -56);
      ctx.stroke();
      ctx.fillStyle = "#2563eb";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -52, 42, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "trophy": {
      const pulse = 1 + Math.sin(t * 7) * 0.08;
      ctx.scale(pulse, pulse);
      const tg = ctx.createLinearGradient(-16, -24, 16, 12);
      tg.addColorStop(0, "#fef08a");
      tg.addColorStop(0.5, "#facc15");
      tg.addColorStop(1, "#ca8a04");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-16, -24);
      ctx.lineTo(16, -24);
      ctx.lineTo(10, -2);
      ctx.lineTo(-10, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-5, -2, 10, 11);
      drawBox3D(ctx, 0, 11, 24, 8, 10, 0.2, "#92400e", "#fef08a", 3);
      break;
    }
    case "sign-help":
      ctx.rotate(Math.sin(t * 3.5) * 0.06);
      drawBox3D(ctx, 0, -4, 54, 30, 6, 0.25, "#d6b287", "#fef3c7", 3);
      ctx.fillStyle = INK;
      ctx.font = "800 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("HELP", 0, -3);
      break;
    case "soccer-ball": {
      const spin = t * 5;
      ctx.rotate(spin);
      const sg = ctx.createRadialGradient(-5, -5, 2, 0, 0, 16);
      sg.addColorStop(0, "#ffffff");
      sg.addColorStop(1, "#94a3b8");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "heart": {
      const s = 1 + Math.sin(t * 8) * 0.14;
      ctx.scale(s, s);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.bezierCurveTo(-20, -2, -22, -20, 0, -8);
      ctx.bezierCurveTo(22, -20, 20, -2, 0, 14);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "mic":
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(-4, -6, 8, 22);
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(0, -13, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "coin": {
      const spin = Math.abs(Math.cos(t * 6));
      ctx.scale(Math.max(0.25, spin), 1);
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    default:
      drawBox3D(ctx, 0, -4, 24, 24, 8, 0.25, "#3b82f6", "#bae6fd", 4);
      break;
  }
  ctx.restore();
}

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  acc: CharacterAccessory,
  style: AnimationVisualStyle,
  headR: number,
  yaw: number,
  hairHex: string,
  shirtHex: string,
  rimHex: string
) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.6;
  const isBlocky = style === "blocky";
  if (acc === "beanie") {
    drawBox3D(ctx, 0, -headR * 0.72, headR * 2.04, headR * 0.85, headR * 0.55, yaw, shade(shirtHex, -0.25), rimHex, 9);
    drawBox3D(ctx, 0, -headR * 0.34, headR * 2.1, headR * 0.28, headR * 0.58, yaw, shade(shirtHex, 0.05), rimHex, 5);
  } else if (acc === "cap") {
    drawBox3D(ctx, 0, -headR * 0.72, headR * 1.98, headR * 0.68, headR * 0.52, yaw, "#ef4444", "#fef08a", 8);
    drawBox3D(ctx, headR * 0.45, -headR * 0.36, headR * 1.25, headR * 0.22, headR * 0.4, yaw, "#b91c1c", "#fef08a", 6);
  } else if (acc === "crown") {
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(-headR * 0.74, -headR * 0.76);
    ctx.lineTo(-headR * 0.86, -headR * 1.46);
    ctx.lineTo(-headR * 0.3, -headR * 1.06);
    ctx.lineTo(0, -headR * 1.58);
    ctx.lineTo(headR * 0.3, -headR * 1.06);
    ctx.lineTo(headR * 0.86, -headR * 1.46);
    ctx.lineTo(headR * 0.74, -headR * 0.76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(0, -headR * 1.0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (acc === "headphones") {
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, -headR * 0.1, headR * 1.12, Math.PI * 1.06, -Math.PI * 0.06);
    ctx.stroke();
    drawBox3D(ctx, -headR * 1.08, -headR * 0.05, 16, 30, 10, 0.3, "#3b82f6", "#bae6fd", 6);
    drawBox3D(ctx, headR * 1.08, -headR * 0.05, 16, 30, 10, -0.3, "#3b82f6", "#bae6fd", 6);
  } else if (acc === "glasses") {
    ctx.fillStyle = "rgba(186,230,253,0.52)";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-headR * 0.68, -headR * 0.28, headR * 0.58, headR * 0.4, 6);
    ctx.roundRect(headR * 0.1, -headR * 0.28, headR * 0.58, headR * 0.4, 6);
    ctx.fill();
    ctx.stroke();
    // Specular glasses glint
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-headR * 0.56, -headR * 0.18);
    ctx.lineTo(-headR * 0.34, headR * 0.0);
    ctx.stroke();
  } else if (acc === "beard") {
    ctx.fillStyle = hairHex;
    ctx.beginPath();
    ctx.arc(0, headR * 0.22, headR * 0.84, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (acc === "hat-fedora") {
    drawBox3D(ctx, 0, -headR * 0.46, headR * 2.55, 10, 14, yaw, "#1f2937", rimHex, 5);
    drawBox3D(ctx, 0, -headR * 0.9, headR * 1.56, headR * 0.72, isBlocky ? 18 : 14, yaw, "#111827", rimHex, 5);
  }
}

function drawCharacter3D(
  ctx: CanvasRenderingContext2D,
  ch: AnimatedCharacterSpec,
  cx: number,
  footY: number,
  unit: number,
  style: AnimationVisualStyle,
  t: number,
  speechLevel: number,
  isGlobalSpeaking: boolean,
  sceneIndex: number,
  rimHex: string
) {
  const isBlocky = style === "blocky";
  const sc = (ch.scale || 1) * unit;
  const phase = sceneIndex * 1.4 + (ch.position === "left" ? 0 : ch.position === "right" ? 2.1 : 0.9);
  const flipX = ch.facing === "left" ? -1 : 1;

  // Dynamic entrance spring hop on clip start!
  const enterT = Math.min(1, t / 0.48);
  const enterScale = 0.82 + easeOutBack(enterT) * 0.18;
  const enterDrop = (1 - easeOutBack(enterT)) * -sc * 0.85;

  const sitting = ch.action === "sitting-sad" || ch.action === "working-laptop";
  const walking = ch.action === "walking";
  const cheering = ch.action === "cheering";
  const shocked = ch.action === "shocked";
  const crying = ch.action === "crying";
  const laughing = ch.action === "laughing";
  const sleeping = ch.action === "sleeping";
  const talkingNow = ch.speaking && (isGlobalSpeaking || speechLevel > 0.08);

  // CONSTANT ENERGETIC MOTION — weight shift, hip sway, squash-and-stretch, 3D torso turn!
  const weightShift = walking ? 0 : Math.sin(t * (talkingNow ? 4.4 : 2.3) + phase) * sc * 0.1;
  const yaw = (ch.facing === "front" ? 0.18 : 0.48) + Math.sin(t * (talkingNow ? 3.2 : 1.7) + phase) * 0.24;
  const squashY = cheering
    ? 1 + Math.sin(t * 9.5) * 0.075
    : shocked
    ? 1.08 + Math.sin(t * 14) * 0.05
    : talkingNow
    ? 1 + Math.sin(t * 10) * 0.032
    : 1 + Math.sin(t * 3.1 + phase) * 0.025;
  const squashX = 1 / Math.sqrt(squashY);

  const bounce = walking
    ? Math.abs(Math.sin(t * 8.4)) * -sc * 0.2
    : cheering
    ? Math.abs(Math.sin(t * 7.5)) * -sc * 0.32
    : shocked
    ? Math.abs(Math.sin(t * 11)) * -sc * 0.18
    : laughing
    ? Math.abs(Math.sin(t * 12)) * -sc * 0.1
    : talkingNow
    ? Math.abs(Math.sin(t * 6.5)) * -sc * 0.055
    : Math.sin(t * 2.8 + phase) * -sc * 0.025;

  // Dynamic contact shadow shrinking as character jumps!
  const shadowScale = Math.max(0.58, 1 + bounce / (sc * 1.4));
  ctx.fillStyle = "rgba(0,0,0,0.44)";
  ctx.beginPath();
  ctx.ellipse(cx + weightShift, footY + 6, sc * 0.62 * shadowScale, sc * 0.16 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const torsoW = isBlocky ? sc * 0.92 : sc * 0.78;
  const torsoH = isBlocky ? sc * 0.98 : sc * 0.96;
  const legLen = sitting ? sc * 0.4 : sc * 0.78;
  const hipY = footY - legLen + bounce + enterDrop;
  const shoulderY = hipY - torsoH;
  const headR = isBlocky ? sc * 0.48 : sc * 0.5;
  const headCenterY = shoulderY - headR * 0.98;

  ctx.save();
  ctx.translate(cx + weightShift, footY);
  ctx.scale(flipX * enterScale * squashX, enterScale * squashY);
  ctx.translate(0, -footY);

  // ---- LEGS (2-segment knees!) ----
  const walkPhase = t * 8.4;
  const legThick = isBlocky ? sc * 0.31 : sc * 0.25;
  const lHipX = -torsoW * 0.24;
  const rHipX = torsoW * 0.24;

  const drawLeg = (hx: number, swing: number, lift: number, col: string) => {
    const fx = hx + swing;
    const fy = sitting ? hipY + sc * 0.28 : footY - 8 - lift;
    const [kx, ky] = solveElbow(hx, hipY, fx, fy, legLen * 0.52, legLen * 0.52, sitting ? 1 : 0.35);
    drawSegment3D(ctx, hx, hipY, kx, ky, legThick, col, rimHex, isBlocky);
    drawSegment3D(ctx, kx, ky, fx, fy, legThick * 0.94, col, rimHex, isBlocky);
    drawBox3D(ctx, fx + 4, fy + 2, 28, 13, 10, 0.35, "#0f172a", rimHex, 5);
  };

  if (sitting) {
    drawLeg(lHipX, sc * 0.32, 0, shade(ch.pantsHex, -0.15));
    drawLeg(rHipX, sc * 0.32, 0, ch.pantsHex);
  } else if (walking) {
    const s = Math.sin(walkPhase) * sc * 0.4;
    drawLeg(lHipX, -s, Math.max(0, Math.cos(walkPhase)) * sc * 0.14, shade(ch.pantsHex, -0.15));
    drawLeg(rHipX, s, Math.max(0, -Math.cos(walkPhase)) * sc * 0.14, ch.pantsHex);
  } else {
    drawLeg(lHipX, -sc * 0.04, 0, shade(ch.pantsHex, -0.15));
    drawLeg(rHipX, sc * 0.04, 0, ch.pantsHex);
  }

  // ---- REAL 2-BONE IK ARM POSES (constant expressive gesturing!) ----
  const upperLen = sc * 0.44;
  const foreLen = sc * 0.42;
  const armThick = isBlocky ? sc * 0.24 : sc * 0.19;
  const lShX = -torsoW * 0.5;
  const rShX = torsoW * 0.5;
  const shY = shoulderY + sc * 0.14;

  // Cycle between 4 lively speaking gestures automatically!
  const gCycle = Math.floor(t * 1.15) % 4;
  const wave1 = Math.sin(t * (talkingNow ? 9.2 : 3.2) + phase);
  const wave2 = Math.cos(t * (talkingNow ? 7.6 : 2.6) + phase);

  let lHandX = lShX - sc * 0.22;
  let lHandY = shY + sc * 0.66;
  let rHandX = rShX + sc * 0.24;
  let rHandY = shY + sc * 0.66;

  switch (ch.action) {
    case "talking":
      if (gCycle === 0) {
        lHandX = lShX - sc * (0.4 + wave1 * 0.16);
        lHandY = shY + sc * (0.18 - Math.abs(wave1) * 0.28);
        rHandX = rShX + sc * (0.56 + wave2 * 0.18);
        rHandY = shY + sc * (0.04 - wave1 * 0.24);
      } else if (gCycle === 1) {
        // Pointing emphasis!
        lHandX = lShX - sc * 0.24;
        lHandY = shY + sc * 0.48;
        rHandX = rShX + sc * (0.72 + wave1 * 0.1);
        rHandY = shY - sc * (0.08 + Math.abs(wave2) * 0.16);
      } else if (gCycle === 2) {
        // Double open-hand storytelling lift!
        lHandX = lShX - sc * (0.48 + wave2 * 0.14);
        lHandY = shY - sc * (0.16 + Math.abs(wave1) * 0.22);
        rHandX = rShX + sc * (0.52 - wave2 * 0.14);
        rHandY = shY - sc * (0.12 + Math.abs(wave1) * 0.22);
      } else {
        lHandX = lShX - sc * (0.34 + wave1 * 0.12);
        lHandY = shY + sc * 0.12;
        rHandX = rShX + sc * (0.44 + wave2 * 0.14);
        rHandY = shY + sc * 0.28;
      }
      break;
    case "waving":
      lHandX = lShX - sc * 0.18;
      lHandY = shY + sc * 0.56;
      rHandX = rShX + sc * (0.44 + Math.sin(t * 13) * 0.3);
      rHandY = shY - sc * 0.6;
      break;
    case "walking": {
      const sw = Math.sin(walkPhase) * sc * 0.42;
      lHandX = lShX + sw;
      lHandY = shY + sc * 0.52 - Math.abs(sw) * 0.2;
      rHandX = rShX - sw;
      rHandY = shY + sc * 0.52 - Math.abs(sw) * 0.2;
      break;
    }
    case "sitting-sad":
      lHandX = lShX + sc * 0.1 + Math.sin(t * 18) * 2;
      lHandY = shY + sc * 0.6;
      rHandX = rShX - sc * 0.05 + Math.cos(t * 18) * 2;
      rHandY = shY + sc * 0.56;
      break;
    case "giving":
      lHandX = lShX - sc * 0.14;
      lHandY = shY + sc * 0.48;
      rHandX = rShX + sc * (0.76 + Math.sin(t * 4.5) * 0.08);
      rHandY = shY + sc * (0.1 + Math.cos(t * 4.5) * 0.05);
      break;
    case "receiving":
      lHandX = rShX + sc * 0.22;
      lHandY = shY + sc * 0.2;
      rHandX = rShX + sc * (0.58 + Math.sin(t * 4) * 0.06);
      rHandY = shY + sc * 0.16;
      break;
    case "cheering":
      lHandX = lShX - sc * (0.34 + Math.sin(t * 10) * 0.18);
      lHandY = shY - sc * (0.64 + Math.abs(Math.cos(t * 10)) * 0.1);
      rHandX = rShX + sc * (0.34 + Math.cos(t * 10) * 0.18);
      rHandY = shY - sc * (0.64 + Math.abs(Math.sin(t * 10)) * 0.1);
      break;
    case "pointing":
      lHandX = lShX - sc * 0.22;
      lHandY = shY + sc * 0.48;
      rHandX = rShX + sc * (0.82 + Math.sin(t * 9) * 0.08);
      rHandY = shY - sc * 0.04;
      break;
    case "shrugging":
      lHandX = lShX - sc * 0.48;
      lHandY = shY + sc * (0.04 + Math.sin(t * 4) * 0.1);
      rHandX = rShX + sc * 0.48;
      rHandY = shY + sc * (0.04 + Math.sin(t * 4) * 0.1);
      break;
    case "thinking":
      lHandX = lShX - sc * 0.14;
      lHandY = shY + sc * 0.56;
      rHandX = sc * 0.18;
      rHandY = headCenterY + headR * 0.44 + Math.sin(t * 4) * 4;
      break;
    case "working-laptop":
      lHandX = sc * 0.14;
      lHandY = shY + sc * (0.38 + Math.sin(t * 20) * 0.05);
      rHandX = sc * 0.46;
      rHandY = shY + sc * (0.38 + Math.cos(t * 20) * 0.05);
      break;
    case "holding-phone":
      lHandX = lShX - sc * 0.16;
      lHandY = shY + sc * 0.54;
      rHandX = rShX + sc * 0.36;
      rHandY = shY - sc * 0.08 + Math.sin(t * 5) * 6;
      break;
    case "eating":
      lHandX = lShX - sc * 0.16;
      lHandY = shY + sc * 0.56;
      rHandX = sc * 0.2;
      rHandY = headCenterY + headR * (0.3 + Math.sin(t * 6) * 0.24);
      break;
    case "shocked":
      lHandX = lShX - sc * (0.62 + Math.sin(t * 18) * 0.06);
      lHandY = shY - sc * 0.3;
      rHandX = rShX + sc * (0.62 + Math.cos(t * 18) * 0.06);
      rHandY = shY - sc * 0.3;
      break;
    case "laughing":
      lHandX = -sc * 0.1;
      lHandY = shY + sc * 0.5 + Math.sin(t * 15) * 5;
      rHandX = sc * 0.18;
      rHandY = shY + sc * 0.5 + Math.cos(t * 15) * 5;
      break;
    case "crying":
      lHandX = -headR * 0.38;
      lHandY = headCenterY + headR * 0.1 + Math.sin(t * 11) * 4;
      rHandX = headR * 0.38;
      rHandY = headCenterY + headR * 0.1 - Math.sin(t * 11) * 4;
      break;
    case "arguing":
      lHandX = lShX - sc * (0.48 + wave1 * 0.24);
      lHandY = shY + sc * (0.0 + wave2 * 0.24);
      rHandX = rShX + sc * (0.64 - wave1 * 0.22);
      rHandY = shY + sc * (0.0 - wave2 * 0.24);
      break;
    default:
      break;
  }

  // Back articulated 2-segment arm
  const [lElbX, lElbY] = solveElbow(lShX, shY, lHandX, lHandY, upperLen, foreLen, -1);
  drawSegment3D(ctx, lShX, shY, lElbX, lElbY, armThick, shade(ch.shirtHex, -0.15), rimHex, isBlocky);
  drawSegment3D(ctx, lElbX, lElbY, lHandX, lHandY, armThick * 0.92, shade(ch.shirtHex, -0.1), rimHex, isBlocky);
  ctx.fillStyle = ch.skinHex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(lHandX, lHandY, sc * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // ---- 3D EXTRUDED TORSO ----
  drawBox3D(
    ctx,
    0,
    shoulderY + torsoH / 2,
    torsoW,
    torsoH,
    isBlocky ? sc * 0.42 : sc * 0.28,
    yaw,
    ch.shirtHex,
    rimHex,
    isBlocky ? 8 : 22
  );

  // Tie or Scarf accessory on torso
  if (ch.accessory === "tie") {
    ctx.fillStyle = "#ef4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(yaw * 8, shoulderY + 6);
    ctx.lineTo(yaw * 8 + 9, shoulderY + 18);
    ctx.lineTo(yaw * 8 + 6, shoulderY + torsoH * 0.68);
    ctx.lineTo(yaw * 8, shoulderY + torsoH * 0.8);
    ctx.lineTo(yaw * 8 - 6, shoulderY + torsoH * 0.68);
    ctx.lineTo(yaw * 8 - 9, shoulderY + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (ch.accessory === "scarf") {
    drawBox3D(ctx, 0, shoulderY + 4, torsoW * 0.94, sc * 0.22, sc * 0.34, yaw, "#ef4444", "#fecaca", 8);
    drawBox3D(ctx, torsoW * 0.18, shoulderY + sc * 0.28, sc * 0.18, sc * 0.4, 8, yaw, "#dc2626", "#fecaca", 4);
  }

  // ---- 3D HEAD (tilts, nods, turns with speech!) ----
  const headTilt =
    ch.action === "sitting-sad" || sleeping
      ? 0.16
      : laughing
      ? -0.16 + Math.sin(t * 14) * 0.08
      : talkingNow
      ? Math.sin(t * 8.5 + phase) * 0.095
      : Math.sin(t * 2.2 + phase) * 0.04;

  ctx.save();
  ctx.translate(yaw * sc * 0.12, headCenterY);
  ctx.rotate(headTilt);

  if (ch.hairStyle === "long") {
    drawBox3D(ctx, -4, headR * 0.45, headR * 2.1, headR * 1.9, headR * 0.55, yaw, ch.hairHex, rimHex, 18);
  }

  if (isBlocky) {
    drawBox3D(ctx, 0, 0, headR * 1.92, headR * 1.84, headR * 0.92, yaw, ch.skinHex, rimHex, headR * 0.36);
  } else {
    // 3D glossy sphere-shaded cartoon head!
    const hg = ctx.createRadialGradient(-headR * 0.32, -headR * 0.32, headR * 0.12, 0, 0, headR * 1.15);
    hg.addColorStop(0, shade(ch.skinHex, 0.28));
    hg.addColorStop(0.65, ch.skinHex);
    hg.addColorStop(1, shade(ch.skinHex, -0.26));
    ctx.fillStyle = hg;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Colored rim crescent
    ctx.strokeStyle = rgba(rimHex, 0.58);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, headR - 3, -0.65, 0.95);
    ctx.stroke();
  }

  // Hair on top
  if (!["beanie", "cap", "hat-fedora"].includes(ch.accessory) && ch.hairStyle !== "bald") {
    ctx.fillStyle = ch.hairHex;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (ch.hairStyle === "spiky") {
      ctx.moveTo(-headR * 0.94, -headR * 0.25);
      ctx.lineTo(-headR * 0.88, -headR * 1.0);
      ctx.lineTo(-headR * 0.3, -headR * 0.72);
      ctx.lineTo(0, -headR * 1.32);
      ctx.lineTo(headR * 0.36, -headR * 0.76);
      ctx.lineTo(headR * 0.9, -headR * 1.08);
      ctx.lineTo(headR * 0.96, -headR * 0.25);
      ctx.closePath();
    } else if (ch.hairStyle === "curly") {
      ctx.arc(-headR * 0.48, -headR * 0.65, headR * 0.44, 0, Math.PI * 2);
      ctx.arc(0, -headR * 0.82, headR * 0.48, 0, Math.PI * 2);
      ctx.arc(headR * 0.48, -headR * 0.65, headR * 0.44, 0, Math.PI * 2);
    } else {
      ctx.arc(0, -headR * 0.26, headR * 1.02, Math.PI * 1.02, -Math.PI * 0.02);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  }

  // ---- GLOSSY 3D EYES + BLINK + BLUSH ----
  const blinkCycle = (t + phase * 1.3) % 3.1;
  const isBlinking = sleeping || blinkCycle > 2.95;
  const eyeY = -headR * 0.06;
  const eyeSpread = headR * 0.36;
  const lookX = ch.action === "thinking" ? 4 : yaw * 7;

  if (["happy", "kind", "laughing"].includes(ch.emotion) || cheering) {
    ctx.fillStyle = "rgba(251,113,133,0.4)";
    ctx.beginPath();
    ctx.ellipse(-eyeSpread - 4 + lookX, eyeY + headR * 0.26, 9, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeSpread + 4 + lookX, eyeY + headR * 0.26, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  [-eyeSpread, eyeSpread].forEach((ex) => {
    if (isBlinking) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(ex - 7 + lookX, eyeY + 2);
      ctx.lineTo(ex + 7 + lookX, eyeY + 2);
      ctx.stroke();
    } else if (laughing) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(ex + lookX, eyeY + 4, 8, Math.PI, 0);
      ctx.stroke();
    } else {
      const rEye = ch.emotion === "shocked" || shocked ? headR * 0.21 : headR * 0.16;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex + lookX, eyeY, rEye, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + lookX + 1.5, eyeY + 1, rEye * (shocked ? 0.36 : 0.56), 0, Math.PI * 2);
      ctx.fill();
      // Glossy anime/3D sparkle
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + lookX + 3.5, eyeY - 3, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Eyebrows
  ctx.strokeStyle = ch.hairHex || INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  const browY = eyeY - headR * 0.3;
  if (ch.emotion === "sad" || crying) {
    ctx.beginPath();
    ctx.moveTo(-eyeSpread - 8 + lookX, browY + 5);
    ctx.lineTo(-eyeSpread + 7 + lookX, browY - 4);
    ctx.moveTo(eyeSpread - 7 + lookX, browY - 4);
    ctx.lineTo(eyeSpread + 8 + lookX, browY + 5);
    ctx.stroke();
  } else if (ch.emotion === "angry" || ch.action === "arguing") {
    ctx.beginPath();
    ctx.moveTo(-eyeSpread - 8 + lookX, browY - 5);
    ctx.lineTo(-eyeSpread + 8 + lookX, browY + 6);
    ctx.moveTo(eyeSpread - 8 + lookX, browY + 6);
    ctx.lineTo(eyeSpread + 8 + lookX, browY - 5);
    ctx.stroke();
  } else {
    const raise = talkingNow ? Math.abs(Math.sin(t * 10)) * 5 : shocked ? 7 : 0;
    ctx.beginPath();
    ctx.moveTo(-eyeSpread - 8 + lookX, browY - raise);
    ctx.lineTo(-eyeSpread + 8 + lookX, browY - raise);
    ctx.moveTo(eyeSpread - 8 + lookX, browY - raise);
    ctx.lineTo(eyeSpread + 8 + lookX, browY - raise);
    ctx.stroke();
  }

  // Animated teardrops
  if (crying) {
    const tearY = eyeY + 10 + ((t * 58) % 28);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(-eyeSpread + lookX, tearY, 4.5, 0, Math.PI * 2);
    ctx.arc(eyeSpread + lookX, tearY + 6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawAccessory(ctx, ch.accessory, style, headR, yaw, ch.hairHex, ch.shirtHex, rimHex);

  // ---- EXPRESSIVE LIP-SYNC MOUTH ----
  const mouthY = headR * 0.42;
  const effSpeech = ch.speaking
    ? Math.max(speechLevel, isGlobalSpeaking ? 0.35 + Math.abs(Math.sin(t * 16 + phase)) * 0.6 : 0)
    : 0;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  if (ch.emotion === "shocked" || shocked) {
    ctx.fillStyle = "#7f1d1d";
    ctx.beginPath();
    ctx.ellipse(lookX * 0.8, mouthY, headR * 0.22, headR * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (effSpeech > 0.14) {
    const mh = headR * (0.09 + effSpeech * 0.22);
    const mw = headR * (0.21 + (1 - effSpeech * 0.2) * 0.1);
    ctx.fillStyle = "#7f1d1d";
    ctx.beginPath();
    ctx.ellipse(lookX * 0.8, mouthY, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(lookX * 0.8 - mw * 0.55, mouthY - mh * 0.72, mw * 1.1, Math.min(6, mh * 0.55));
    if (mh > 7) {
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.arc(lookX * 0.8, mouthY + mh * 0.36, mw * 0.5, 0, Math.PI);
      ctx.fill();
    }
  } else if (["happy", "kind"].includes(ch.emotion) || cheering || laughing) {
    ctx.beginPath();
    ctx.arc(lookX * 0.8, mouthY - 4, headR * 0.25, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.stroke();
  } else if (["sad", "angry"].includes(ch.emotion) || crying) {
    ctx.beginPath();
    ctx.arc(lookX * 0.8, mouthY + 12, headR * 0.24, 1.15 * Math.PI, 1.85 * Math.PI);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-headR * 0.18 + lookX * 0.8, mouthY);
    ctx.lineTo(headR * 0.18 + lookX * 0.8, mouthY);
    ctx.stroke();
  }

  ctx.restore(); // end head

  // ---- FRONT 2-SEGMENT IK ARM + 3D PROP ----
  const [rElbX, rElbY] = solveElbow(rShX, shY, rHandX, rHandY, upperLen, foreLen, 1);
  drawSegment3D(ctx, rShX, shY, rElbX, rElbY, armThick, ch.shirtHex, rimHex, isBlocky);
  drawSegment3D(ctx, rElbX, rElbY, rHandX, rHandY, armThick * 0.92, shade(ch.shirtHex, 0.08), rimHex, isBlocky);
  ctx.fillStyle = ch.skinHex;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(rHandX, rHandY, sc * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (ch.prop !== "none") {
    ctx.save();
    ctx.translate(rHandX, rHandY);
    ctx.scale(flipX, 1);
    drawProp(ctx, ch.prop, t, rimHex);
    ctx.restore();
  }

  // Comic punch reaction pops!
  if (shocked || ch.action === "arguing") {
    const pop = 1 + Math.abs(Math.sin(t * 14)) * 0.22;
    ctx.save();
    ctx.translate(0, headCenterY - headR * 1.56);
    ctx.scale(pop, pop);
    ctx.fillStyle = shocked ? "#facc15" : "#ef4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.font = `900 ${Math.round(sc * 0.48)}px "Bricolage Grotesque", sans-serif`;
    ctx.textAlign = "center";
    ctx.strokeText(shocked ? "!" : "?!", 0, 0);
    ctx.fillText(shocked ? "!" : "?!", 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function drawWeatherAndForegroundDepth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spec: AnimatedSceneSpec,
  t: number,
  rimHex: string
) {
  const eff = spec.effect;
  if (eff === "rain") {
    ctx.strokeStyle = "rgba(186,230,253,0.62)";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 82; i++) {
      const rx = ((hash(i * 4.7) * w - t * 140) % w + w) % w;
      const ry = ((hash(i * 9.3) * h + t * (680 + hash(i) * 220)) % (h + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 24);
      ctx.stroke();
    }
  } else if (eff === "snow") {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (let i = 0; i < 55; i++) {
      const sx = (hash(i * 3.9) * w + Math.sin(t * 1.8 + i) * 28 + w) % w;
      const sy = (hash(i * 7.1) * h + t * (78 + hash(i) * 52)) % h;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5 + hash(i) * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (eff === "confetti") {
    const cols = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#e879f9"];
    for (let i = 0; i < 48; i++) {
      const cx = (hash(i * 4.3) * w + Math.sin(t * 3 + i) * 28 + w) % w;
      const cy = (hash(i * 8.1) * h + t * (145 + hash(i) * 90)) % h;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 5 + i);
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(-6, -3.5, 12, 7);
      ctx.restore();
    }
  } else if (eff === "coins") {
    for (let i = 0; i < 16; i++) {
      const cx = hash(i * 5.1) * w;
      const cy = (t * (160 + hash(i) * 80) + hash(i * 8) * h) % h;
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 11 * Math.abs(Math.cos(t * 6 + i)) + 3, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (eff === "hearts") {
    for (let i = 0; i < 14; i++) {
      const hx = hash(i * 6.2) * w + Math.sin(t * 2.5 + i) * 18;
      const hy = h - ((t * (88 + hash(i) * 45) + hash(i * 4) * h) % h);
      ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#fb7185";
      ctx.beginPath();
      ctx.arc(hx - 4.5, hy, 5.5, 0, Math.PI * 2);
      ctx.arc(hx + 4.5, hy, 5.5, 0, Math.PI * 2);
      ctx.moveTo(hx - 10, hy + 2);
      ctx.lineTo(hx, hy + 14);
      ctx.lineTo(hx + 10, hy + 2);
      ctx.fill();
    }
  } else if (eff === "speed-lines") {
    ctx.strokeStyle = "rgba(255,255,255,0.34)";
    ctx.lineWidth = 3.5;
    const cx = w / 2;
    const cy = h * 0.45;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.floor(t * 10) * 0.12;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * w * 0.34, cy + Math.sin(a) * h * 0.3);
      ctx.lineTo(cx + Math.cos(a) * w * 0.9, cy + Math.sin(a) * h * 0.9);
      ctx.stroke();
    }
  }

  // Soft foreground out-of-focus bokeh orbs passing fast for true 3D lens depth!
  for (let i = 0; i < 7; i++) {
    const bx = ((hash(i * 13.7) * w + t * (28 + i * 7)) % (w + 90)) - 45;
    const by = (hash(i * 5.9) * h + Math.sin(t * 1.4 + i) * 26);
    const br = 18 + hash(i * 3) * 34;
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
    g.addColorStop(0, rgba(rimHex, 0.16));
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawCartoonScene(opts: CartoonRenderOptions): void {
  const { ctx, w, h, spec, sceneTime: t, sceneProgress: p, sceneIndex } = opts;
  const accent = safeHex(opts.accentHex, "#3b82f6");
  const light = getEnvLighting(spec.background, spec.timeOfDay);
  const speechLevel = opts.speechLevel ?? 0;
  const isSpeaking = opts.isSpeaking ?? false;

  // Dynamic 3D orbiting Shorts camera choreography (NEVER boring or static!)
  const camOrbit = Math.sin(p * Math.PI * 1.3 + sceneIndex * 1.1) * 0.38;
  const whipIn = Math.max(0, 1 - t / 0.28);
  const isDramatic = spec.characters.some((c) => ["shocked", "arguing", "cheering"].includes(c.action));
  const shakeX = isDramatic ? Math.sin(t * 38) * 3.5 : 0;
  const shakeY = isDramatic ? Math.cos(t * 42) * 3 : 0;

  let zoom = 1.04 + whipIn * 0.14;
  let camX = camOrbit * w * 0.055 + shakeX;
  let camY = shakeY;
  const roll = Math.sin(t * 1.2 + sceneIndex) * 0.014;

  switch (spec.cameraAngle) {
    case "closeup":
      zoom += 0.22 + p * 0.12;
      camY += h * 0.06;
      break;
    case "medium":
      zoom += 0.1 + p * 0.1;
      camY += h * 0.02;
      break;
    case "pan-follow":
      zoom += 0.1;
      camX += (0.5 - p) * w * 0.14;
      break;
    case "two-shot":
      zoom += 0.04 + p * 0.08;
      break;
    default:
      zoom += p * 0.09;
      break;
  }

  ctx.save();
  ctx.translate(w / 2 + camX, h / 2 + camY);
  ctx.rotate(roll);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);

  const groundY = h * 0.72;
  drawBackground(ctx, w, h, spec, t, groundY, camOrbit, accent, light);

  const baseUnit = Math.min(w, h) * 0.18;
  const chars = spec.characters?.length ? spec.characters : [defaultLeadCharacter()];

  chars.forEach((ch) => {
    let cx = w * 0.5;
    if (chars.length >= 2) {
      cx = ch.position === "left" ? w * 0.3 : ch.position === "right" ? w * 0.7 : w * 0.5;
    } else if (ch.position === "left") {
      cx = w * 0.38;
    } else if (ch.position === "right") {
      cx = w * 0.62;
    }
    const footY = groundY + (ch.action === "sitting-sad" ? 12 : 30);
    drawCharacter3D(ctx, ch, cx, footY, baseUnit, spec.visualStyle, t, speechLevel, isSpeaking, sceneIndex, light.rimHex);
  });

  drawWeatherAndForegroundDepth(ctx, w, h, spec, t, light.rimHex);
  ctx.restore();

  // Subtle glossy cinematic vignette for punchy Shorts contrast
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.78);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function defaultLeadCharacter(): AnimatedCharacterSpec {
  return {
    id: "hero",
    name: "Leo",
    role: "Narrator",
    position: "center",
    facing: "front",
    speaking: true,
    action: "talking",
    emotion: "happy",
    skinHex: "#f1c27d",
    shirtHex: "#3b82f6",
    pantsHex: "#1e293b",
    hairHex: "#27272a",
    hairStyle: "spiky",
    accessory: "none",
    prop: "none",
  };
}

export function buildFallbackAnimationSpec(
  kind: SceneKind,
  label = "",
  focalLabel = "",
  visualStyle: AnimationVisualStyle = "blocky"
): AnimatedSceneSpec {
  const lower = `${label} ${focalLabel}`.toLowerCase();
  if (lower.includes("homeless") || lower.includes("street") || lower.includes("rain")) {
    return {
      visualStyle,
      background: "city-street-rain",
      timeOfDay: "night",
      cameraAngle: "two-shot",
      effect: "rain",
      floatingBadge: focalLabel || undefined,
      characters: [
        {
          id: "man",
          name: "Arthur",
          role: "Homeless man",
          position: "left",
          facing: "right",
          speaking: true,
          action: "sitting-sad",
          emotion: "sad",
          skinHex: "#e0ac69",
          shirtHex: "#4b5563",
          pantsHex: "#1f2937",
          hairHex: "#57534e",
          hairStyle: "short",
          accessory: "beanie",
          prop: "sign-help",
        },
        {
          id: "stranger",
          name: "Maya",
          role: "Kind stranger",
          position: "right",
          facing: "left",
          speaking: false,
          action: "giving",
          emotion: "kind",
          skinHex: "#f1c27d",
          shirtHex: "#2563eb",
          pantsHex: "#1e293b",
          hairHex: "#292524",
          hairStyle: "long",
          accessory: "scarf",
          prop: "food-bag",
        },
      ],
    };
  }
  if (lower.includes("town") || lower.includes("plat") || lower.includes("game") || lower.includes("rank")) {
    return {
      visualStyle,
      background: "small-town",
      timeOfDay: "day",
      cameraAngle: "two-shot",
      effect: "none",
      floatingBadge: focalLabel || "PLAT",
      characters: [
        {
          id: "player",
          name: "Jay",
          role: "Player",
          position: "left",
          facing: "right",
          speaking: true,
          action: "talking",
          emotion: "determined",
          skinHex: "#f1c27d",
          shirtHex: "#2563eb",
          pantsHex: "#1e293b",
          hairHex: "#18181b",
          hairStyle: "spiky",
          accessory: "headphones",
          prop: "controller",
        },
        {
          id: "friend",
          name: "Sam",
          role: "Teammate",
          position: "right",
          facing: "left",
          speaking: false,
          action: "shrugging",
          emotion: "shocked",
          skinHex: "#c68642",
          shirtHex: "#f97316",
          pantsHex: "#0f172a",
          hairHex: "#1c1917",
          hairStyle: "curly",
          accessory: "cap",
          prop: "soccer-ball",
        },
      ],
    };
  }
  const bgMap: Record<SceneKind, SceneBackground> = {
    "money-growth": "office-work",
    "fitness-energy": "stadium-field",
    "tech-code": "bedroom-desk",
    "nature-calm": "park-bench",
    "space-cosmos": "rooftop-sunset",
    "city-night": "city-street-rain",
    "focus-brain": "cafe-shop",
    "food-warm": "kitchen-warm",
    "comparison-split": "small-town",
    "story-cinema": "small-town",
  };
  return {
    visualStyle,
    background: bgMap[kind] || "small-town",
    timeOfDay: kind === "city-night" ? "night" : kind === "space-cosmos" ? "sunset" : "day",
    cameraAngle: "medium",
    effect: kind === "city-night" ? "rain" : kind === "money-growth" ? "coins" : "none",
    floatingBadge: focalLabel || undefined,
    characters: [
      {
        id: "hero",
        name: "Leo",
        role: "Narrator",
        position: "center",
        facing: "front",
        speaking: true,
        action: kind === "fitness-energy" ? "cheering" : kind === "tech-code" ? "working-laptop" : "talking",
        emotion: kind === "city-night" ? "sad" : "happy",
        skinHex: "#f1c27d",
        shirtHex: "#3b82f6",
        pantsHex: "#1e293b",
        hairHex: "#27272a",
        hairStyle: "spiky",
        accessory: kind === "tech-code" ? "headphones" : "none",
        prop: kind === "money-growth" ? "money" : kind === "food-warm" ? "coffee-cup" : "none",
      },
    ],
  };
}

export function renderAnimatedSnapshotDataUrl(
  spec: AnimatedSceneSpec,
  accentHex = "#3b82f6",
  aspectRatio: "9:16" | "16:9" | "1:1" | "4:5" = "9:16",
  sceneIndex = 0
): string {
  const c = document.createElement("canvas");
  if (aspectRatio === "16:9") {
    c.width = 320;
    c.height = 180;
  } else if (aspectRatio === "1:1") {
    c.width = 240;
    c.height = 240;
  } else if (aspectRatio === "4:5") {
    c.width = 224;
    c.height = 280;
  } else {
    c.width = 216;
    c.height = 384;
  }
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  drawCartoonScene({
    ctx,
    w: c.width,
    h: c.height,
    spec,
    sceneTime: 1.15 + sceneIndex * 0.4,
    sceneProgress: 0.42,
    sceneIndex,
    accentHex,
    speechLevel: 0.62,
    isSpeaking: true,
  });
  return c.toDataURL("image/jpeg", 0.86);
}
