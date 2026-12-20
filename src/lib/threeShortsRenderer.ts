import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type {
  AnimatedCharacterSpec,
  AnimatedSceneSpec,
  AspectRatio,
  CharacterAccessory,
  CharacterAction,
  CharacterEmotion,
  CharacterProp,
  SceneBackground,
  SceneEffect,
} from "../types";

export interface ThreeRenderOptions {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  spec: AnimatedSceneSpec;
  sceneTime: number;
  sceneProgress: number;
  sceneIndex: number;
  accentHex: string;
  speechLevel?: number;
  isSpeaking?: boolean;
}

const _tmpVec = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpDummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

interface FaceCanvasRig {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastKey: string;
  irisHex: string;
  hasFreckles: boolean;
  hasBlush: boolean;
  hasLashes: boolean;
  lipHex: string;
}

interface CharacterRig {
  spec: AnimatedCharacterSpec;
  root: THREE.Group;
  hipPivot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group | null;
  rightElbow: THREE.Group | null;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group | null;
  rightKnee: THREE.Group | null;
  rightHandAnchor: THREE.Group;
  face: FaceCanvasRig;
  baseX: number;
  baseZ: number;
  baseRotY: number;
  seatY: number;
  badgeColor: string;
  overheadSprite: THREE.Sprite | null;
  overheadBaseY: number;
}

interface ParticleSystemRig {
  kind: SceneEffect;
  mesh: THREE.InstancedMesh;
  seeds: Float32Array;
  count: number;
  boundsH: number;
}

interface ActiveStage {
  signature: string;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  characters: CharacterRig[];
  particles: ParticleSystemRig | null;
  movingCars: Array<{ group: THREE.Group; dir: number; speed: number; range: number; offset: number; laneZ: number }>;
  spotlights: Array<{ light: THREE.SpotLight; cone?: THREE.Mesh; baseAngle: number }>;
  swayingTrees: Array<{ group: THREE.Group; phase: number }>;
  driftingClouds: Array<{ group: THREE.Group; speed: number; baseX: number }>;
  flyingBirds: Array<{ group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; speed: number; radius: number; y: number; phase: number }>;
  eqBars: THREE.Mesh[];
  clockHands: { hour?: THREE.Mesh; minute?: THREE.Mesh };
  crowdMesh: { mesh: THREE.InstancedMesh; base: Float32Array; count: number } | null;
  trafficLights: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial }[];
  swingingBag: THREE.Group | null;
  speakerLight: THREE.SpotLight;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

interface SharedEngine {
  renderer: THREE.WebGLRenderer;
  envMap: THREE.Texture;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  width: number;
  height: number;
  stageCache: Map<string, ActiveStage>;
}

const MAX_CACHED_STAGES = 6;

let sharedEngine: SharedEngine | null = null;
let webglFailed = false;

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const rendererName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
  } catch {
    return false;
  }
}

function getEngine(w: number, h: number): SharedEngine | null {
  if (webglFailed || typeof document === "undefined") return null;

  if (!sharedEngine) {
    try {
      const glCanvas = document.createElement("canvas");
      const probeGl = glCanvas.getContext("webgl2") || glCanvas.getContext("webgl");
      if (!probeGl) {
        webglFailed = true;
        return null;
      }
      const isSoftwareGl = detectSoftwareGl(probeGl);
      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
      });

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      roomEnv.dispose();
      pmrem.dispose();

      sharedEngine = {
        renderer,
        envMap: envRT.texture,
        maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1),
        isSoftwareGl,
        width: w,
        height: h,
        stageCache: new Map<string, ActiveStage>(),
      };
    } catch {
      webglFailed = true;
      return null;
    }
  }

  if (sharedEngine.width !== w || sharedEngine.height !== h) {
    sharedEngine.renderer.setSize(w, h, false);
    sharedEngine.width = w;
    sharedEngine.height = h;
  }

  return sharedEngine;
}

function safeHex(val: string | undefined, fallback: string): string {
  if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) return val.trim().toLowerCase();
  return fallback.toLowerCase();
}

function shadeHex(hex: string, factor: number): string {
  _tmpColor.set(safeHex(hex, "#3b82f6")).multiplyScalar(factor);
  return `#${_tmpColor.getHexString()}`;
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const a = new THREE.Color(safeHex(hexA, "#3b82f6"));
  const b = new THREE.Color(safeHex(hexB, "#ffffff"));
  a.lerp(b, t);
  return `#${a.getHexString()}`;
}

function colorDist(hexA: string, hexB: string): number {
  const a = new THREE.Color(safeHex(hexA, "#000000"));
  const b = new THREE.Color(safeHex(hexB, "#ffffff"));
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function createStageTracker(aniso: number) {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  return {
    geometries,
    materials,
    textures,
    aniso,
    trackGeo: <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    },
    trackMat: <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    },
    trackTex: <T extends THREE.Texture>(t: T): T => {
      t.anisotropy = aniso;
      textures.push(t);
      return t;
    },
  };
}

type StageTracker = ReturnType<typeof createStageTracker>;

function disposeStage(stage: ActiveStage | null) {
  if (!stage) return;
  for (const ch of stage.characters) ch.face.texture.dispose();
  for (const g of stage.disposables.geometries) g.dispose();
  for (const m of stage.disposables.materials) m.dispose();
  for (const t of stage.disposables.textures) t.dispose();
  stage.scene.clear();
}

// ---------------------------------------------------------------------------
// Character Uniqueness Guard — Guarantees NO two characters ever look alike!
// ---------------------------------------------------------------------------

const DISTINCT_SHIRTS = ["#dc2626", "#2563eb", "#0d9488", "#f59e0b", "#7c3aed", "#db2777", "#16a34a", "#ea580c"];
const DISTINCT_HAIRS = ["#1b1614", "#8b4513", "#d4a359", "#9a3412", "#475569", "#2f1b0e", "#c2410c", "#e5c17d"];
const DISTINCT_SKINS = ["#f1c27d", "#8d5524", "#e0ac69", "#c68642", "#ffdbac", "#6b4226"];
const DISTINCT_STYLES: AnimatedCharacterSpec["hairStyle"][] = ["spiky", "long", "curly", "bun", "short", "bald"];
const DISTINCT_ACCESSORIES: CharacterAccessory[] = ["headphones", "glasses", "cap", "scarf", "beanie", "tie"];
const DISTINCT_IRISES = ["#3b82f6", "#4d2f1a", "#15803d", "#92400e", "#6366f1", "#0f766e"];

function diversifyCharacterSpecs(specs: AnimatedCharacterSpec[]): AnimatedCharacterSpec[] {
  const usedShirts: string[] = [];
  const usedHairs: string[] = [];
  const usedStyles: string[] = [];
  return specs.map((orig, idx) => {
    const ch = { ...orig };
    ch.skinHex = safeHex(ch.skinHex, DISTINCT_SKINS[idx % DISTINCT_SKINS.length]);
    ch.shirtHex = safeHex(ch.shirtHex, DISTINCT_SHIRTS[idx % DISTINCT_SHIRTS.length]);
    ch.hairHex = safeHex(ch.hairHex, DISTINCT_HAIRS[idx % DISTINCT_HAIRS.length]);
    ch.pantsHex = safeHex(ch.pantsHex, idx % 2 === 0 ? "#1e293b" : "#1d3557");

    if (idx > 0) {
      if (usedShirts.some((s) => colorDist(s, ch.shirtHex) < 0.38)) {
        ch.shirtHex = DISTINCT_SHIRTS.find((c) => usedShirts.every((s) => colorDist(s, c) >= 0.38)) || DISTINCT_SHIRTS[idx % DISTINCT_SHIRTS.length];
      }
      if (usedHairs.some((h) => colorDist(h, ch.hairHex) < 0.25)) {
        ch.hairHex = DISTINCT_HAIRS.find((c) => usedHairs.every((h) => colorDist(h, c) >= 0.25)) || DISTINCT_HAIRS[idx % DISTINCT_HAIRS.length];
      }
      if (usedStyles.includes(ch.hairStyle)) {
        ch.hairStyle = DISTINCT_STYLES.find((st) => !usedStyles.includes(st)) || DISTINCT_STYLES[idx % DISTINCT_STYLES.length];
      }
      if (ch.accessory === "none" && specs[0].accessory === "none") {
        ch.accessory = DISTINCT_ACCESSORIES[idx % DISTINCT_ACCESSORIES.length];
      }
      if (!ch.scale || Math.abs(ch.scale - (specs[0].scale || 1)) < 0.04) {
        ch.scale = idx % 2 === 1 ? 0.93 : 1.06;
      }
    }
    usedShirts.push(ch.shirtHex);
    usedHairs.push(ch.hairHex);
    usedStyles.push(ch.hairStyle);
    return ch;
  });
}

// ---------------------------------------------------------------------------
// High-Resolution Procedural PBR Textures (Zero External Assets!)
// ---------------------------------------------------------------------------

function makeHairStrandTexture(baseHex: string, highlightHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, shadeHex(baseHex, 0.55));
  grad.addColorStop(0.5, baseHex);
  grad.addColorStop(0.88, highlightHex);
  grad.addColorStop(1, mixHex(highlightHex, "#ffffff", 0.16));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 3) {
    const a = 0.06 + ((x * 17) % 10) * 0.012;
    ctx.fillStyle = x % 6 === 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctx.fillRect(x, 0, 1.5, 256);
  }
  const sheen = ctx.createLinearGradient(0, 48, 0, 120);
  sheen.addColorStop(0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.22)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 48, 256, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeClothingTextures(
  shirtHex: string,
  skinHex: string,
  styleIdx: number,
  isBlocky: boolean
): { front: THREE.CanvasTexture; plain: THREE.CanvasTexture; sleeve: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;

  const base = safeHex(shirtHex, "#2563eb");
  const dark = shadeHex(base, 0.68);
  const light = mixHex(base, "#ffffff", 0.58);
  const pattern = styleIdx % 4;

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);

  // Fine woven fabric / knit ribbing bump map
  const step = pattern === 2 ? 10 : 6;
  for (let x = 0; x < 512; x += step) {
    ctx.fillStyle = "rgba(0,0,0,0.065)";
    ctx.fillRect(x, 0, Math.max(2, step * 0.4), 512);
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    ctx.fillRect(x + step * 0.4, 0, Math.max(1, step * 0.28), 512);
    bCtx.fillStyle = "#565656";
    bCtx.fillRect(x, 0, Math.max(2, step * 0.4), 512);
    bCtx.fillStyle = "#b8b8b8";
    bCtx.fillRect(x + step * 0.4, 0, Math.max(1, step * 0.3), 512);
  }
  for (let y = 0; y < 512; y += 8) {
    ctx.fillStyle = "rgba(0,0,0,0.025)";
    ctx.fillRect(0, y, 512, 2);
  }

  // Save clean body (no collar/zipper) for side/back faces
  const pc = document.createElement("canvas");
  pc.width = 512;
  pc.height = 512;
  const pCtx = pc.getContext("2d")!;
  pCtx.drawImage(c, 0, 0);

  if (pattern === 0) {
    // Tailored Zip Jacket over white/dark tee
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(204, 0, 104, 512);
    ctx.fillStyle = dark;
    ctx.fillRect(194, 0, 16, 512);
    ctx.fillRect(302, 0, 16, 512);
    // Silver zipper teeth
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(200, 30, 4, 480);
    ctx.fillRect(308, 30, 4, 480);
    // Side zip pockets
    ctx.fillStyle = dark;
    ctx.fillRect(62, 310, 96, 18);
    ctx.fillRect(354, 310, 96, 18);
    ctx.fillRect(0, 464, 512, 48);
  } else if (pattern === 1) {
    // Cozy Pullover Hoodie with pocket & drawstrings
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.roundRect(108, 286, 296, 148, 24);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(210, 48, 9, 134);
    ctx.fillRect(293, 48, 9, 134);
    ctx.beginPath();
    ctx.arc(214, 186, 8, 0, Math.PI * 2);
    ctx.arc(297, 186, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(0, 462, 512, 50);
  } else if (pattern === 2) {
    // Ribbed Striped Knit Sweater
    for (const [y, h] of [[116, 44], [250, 44], [360, 38]]) {
      ctx.fillStyle = light;
      ctx.fillRect(0, y, 512, h);
      pCtx.fillStyle = light;
      pCtx.fillRect(0, y, 512, h);
      for (let x = 0; x < 512; x += step) {
        ctx.fillStyle = "rgba(0,0,0,0.06)";
        ctx.fillRect(x, y, 3, h);
      }
    }
    ctx.fillStyle = dark;
    ctx.fillRect(0, 456, 512, 56);
    pCtx.fillStyle = dark;
    pCtx.fillRect(0, 456, 512, 56);
  } else {
    // Smart Casual Blazer / Varsity Top
    ctx.fillStyle = light;
    ctx.fillRect(190, 0, 132, 512);
    ctx.fillStyle = dark;
    ctx.fillRect(0, 462, 512, 50);
    // Buttons
    ctx.fillStyle = "#1e293b";
    for (const by of [210, 290, 370]) {
      ctx.beginPath();
      ctx.arc(256, by, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    // Chest badge stripe
    ctx.fillStyle = "#facc15";
    ctx.fillRect(344, 136, 86, 22);
  }

  // Crew neck shadow ONLY on front face for blocky mode
  if (isBlocky) {
    ctx.fillStyle = shadeHex(base, 0.45);
    ctx.beginPath();
    ctx.arc(256, -8, 108, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = safeHex(skinHex, "#f1c27d");
    ctx.beginPath();
    ctx.arc(256, -8, 72, 0, Math.PI);
    ctx.fill();
  }

  // Matching sleeve canvas
  const sc = document.createElement("canvas");
  sc.width = 256;
  sc.height = 512;
  const sCtx = sc.getContext("2d")!;
  sCtx.fillStyle = base;
  sCtx.fillRect(0, 0, 256, 512);
  for (let x = 0; x < 256; x += step) {
    sCtx.fillStyle = "rgba(0,0,0,0.065)";
    sCtx.fillRect(x, 0, 3, 512);
  }
  if (pattern === 2) {
    sCtx.fillStyle = light;
    sCtx.fillRect(0, 116, 256, 44);
    sCtx.fillRect(0, 250, 256, 44);
  } else if (pattern === 3) {
    sCtx.fillStyle = light;
    sCtx.fillRect(0, 180, 256, 28);
    sCtx.fillRect(0, 224, 256, 28);
  }
  sCtx.fillStyle = dark;
  sCtx.fillRect(0, isBlocky ? 380 : 458, 256, 54);
  if (isBlocky) {
    sCtx.fillStyle = safeHex(skinHex, "#f1c27d");
    sCtx.fillRect(0, 416, 256, 96);
  }

  const front = new THREE.CanvasTexture(c);
  front.colorSpace = THREE.SRGBColorSpace;
  const plain = new THREE.CanvasTexture(pc);
  plain.colorSpace = THREE.SRGBColorSpace;
  const sleeve = new THREE.CanvasTexture(sc);
  sleeve.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bc);
  return { front, plain, sleeve, bump };
}

function makeDenimPantsTexture(pantsHex: string, accentHex: string, isBlocky: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const base = safeHex(pantsHex, "#1d3557");
  const dark = shadeHex(base, 0.72);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.04)";
    ctx.fillRect(0, y, 256, 2);
  }
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, 256, 36);
  ctx.strokeStyle = "#facc15";
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 40);
  ctx.lineTo(128, isBlocky ? 404 : 492);
  ctx.stroke();
  ctx.setLineDash([]);
  if (isBlocky) {
    ctx.fillStyle = dark;
    ctx.fillRect(0, 396, 256, 28);
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 424, 256, 60);
    ctx.fillStyle = accentHex;
    ctx.fillRect(16, 448, 224, 18);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 484, 256, 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodPlankPBR(baseHex = "#7d4a28", repX = 3, repY = 3): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#a0a0a0";
  bCtx.fillRect(0, 0, 512, 512);
  const dark = shadeHex(baseHex, 0.65);
  const light = mixHex(baseHex, "#f59e0b", 0.18);
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    ctx.fillStyle = row % 3 === 0 ? light : row % 2 === 0 ? baseHex : dark;
    ctx.fillRect(0, y, 512, 61);
    for (let g = 0; g < 18; g++) {
      ctx.fillStyle = g % 2 === 0 ? "rgba(0,0,0,0.1)" : "rgba(255,215,150,0.06)";
      ctx.fillRect(0, y + ((g * 17 + row * 11) % 58), 512, 2);
      bCtx.fillStyle = g % 2 === 0 ? "#7a7a7a" : "#bdbdbd";
      bCtx.fillRect(0, y + ((g * 17 + row * 11) % 58), 512, 2);
    }
    ctx.fillStyle = "rgba(12,5,2,0.82)";
    ctx.fillRect(0, y + 61, 512, 3);
    bCtx.fillStyle = "#181818";
    bCtx.fillRect(0, y + 61, 512, 3);
    const joint = ((row * 173 + 90) % 420) + 40;
    ctx.fillRect(joint, y, 4, 61);
    bCtx.fillRect(joint, y, 4, 61);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repX, repY);
  return { map, bumpMap };
}

function makeBrickPBR(baseHex = "#8c3b2b", repX = 3, repY = 2): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#222222";
  bCtx.fillRect(0, 0, 512, 512);
  const bh = 32;
  const bw = 64;
  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const shade = 0.8 + ((row * 13 + col * 29) & 7) * 0.055;
      ctx.fillStyle = shadeHex(baseHex, shade);
      ctx.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
      bCtx.fillStyle = "#c8c8c8";
      bCtx.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repX, repY);
  return { map, bumpMap };
}

function makeSidingPBR(baseHex = "#f1ece1", repX = 2, repY = 3): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;
  const rows = 10;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    const g = ctx.createLinearGradient(0, y, 0, y + rh);
    g.addColorStop(0, mixHex(baseHex, "#ffffff", 0.08));
    g.addColorStop(0.75, baseHex);
    g.addColorStop(1, shadeHex(baseHex, 0.72));
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 512, rh);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, y + rh - 3, 512, 3);
    const bg = bCtx.createLinearGradient(0, y, 0, y + rh);
    bg.addColorStop(0, "#d8d8d8");
    bg.addColorStop(0.88, "#6a6a6a");
    bg.addColorStop(1, "#1e1e1e");
    bCtx.fillStyle = bg;
    bCtx.fillRect(0, y, 512, rh);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repX, repY);
  return { map, bumpMap };
}

function makeShinglePBR(baseHex = "#334155", repX = 3, repY = 2): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;
  ctx.fillStyle = shadeHex(baseHex, 0.65);
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#222222";
  bCtx.fillRect(0, 0, 512, 512);
  const rows = 12;
  const cols = 10;
  const rh = 512 / rows;
  const cw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const shade = 0.84 + ((r * 17 + col * 31) & 7) * 0.045;
      ctx.fillStyle = shadeHex(baseHex, shade);
      ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      ctx.fillStyle = "rgba(0,0,0,0.32)";
      ctx.fillRect(col * cw + off + 2, r * rh + rh - 5, cw - 4, 4);
      bCtx.fillStyle = r % 2 === 0 ? "#c4c4c4" : "#b0b0b0";
      bCtx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repX, repY);
  return { map, bumpMap };
}

function makePlasterWallPBR(baseHex: string): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bc = document.createElement("canvas");
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, mixHex(baseHex, "#ffffff", 0.14));
  g.addColorStop(0.55, baseHex);
  g.addColorStop(1, shadeHex(baseHex, 0.78));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.04)";
    ctx.fillRect((i * 89) % 512, (i * 53) % 512, 16, 12);
    bCtx.fillStyle = i % 2 === 0 ? "#969696" : "#6a6a6a";
    bCtx.fillRect((i * 89) % 512, (i * 53) % 512, 6, 6);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bc);
  return { map, bumpMap };
}

function makeRugTexture(accentHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f5efe6";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(18, 18, 220, 220);
  ctx.strokeStyle = shadeHex(accentHex, 0.6);
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, 172, 172);
  ctx.fillStyle = mixHex(accentHex, "#ffffff", 0.65);
  ctx.beginPath();
  ctx.moveTo(128, 64);
  ctx.lineTo(192, 128);
  ctx.lineTo(128, 192);
  ctx.lineTo(64, 128);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePaintingTexture(seed: number, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  if (seed % 2 === 0) {
    grad.addColorStop(0, "#1e3a8a");
    grad.addColorStop(0.6, "#ec4899");
    grad.addColorStop(1, "#fdba74");
  } else {
    grad.addColorStop(0, "#0f172a");
    grad.addColorStop(0.55, accentHex);
    grad.addColorStop(1, "#38bdf8");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = "#fef08a";
  ctx.beginPath();
  ctx.arc(seed % 2 === 0 ? 175 : 75, 62, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.moveTo(0, 192);
  ctx.lineTo(60, 118);
  ctx.lineTo(132, 154);
  ctx.lineTo(196, 98);
  ctx.lineTo(256, 192);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeNeonSignTexture(text: string, bgHex: string, textHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = textHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 80);
  ctx.fillStyle = textHex;
  ctx.font = '900 42px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAwningTexture(colorA: string, colorB = "#f8fafc"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? colorA : colorB;
    ctx.fillRect(x, 0, 32, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTexture(kind: "road" | "grass" | "turf" | "wood" | "tile" | "snow" | "concrete" | "rubber"): THREE.CanvasTexture {
  if (kind === "wood") return makeWoodPlankPBR("#7d4e2d", 6, 6).map;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  if (kind === "road") {
    ctx.fillStyle = "#262b34";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3600; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.09)";
      ctx.fillRect((i * 97) % 512, (i * 53) % 512, 2, 2);
    }
    ctx.fillStyle = "#facc15";
    for (let y = 16; y < 512; y += 96) ctx.fillRect(248, y, 16, 52);
  } else if (kind === "grass") {
    ctx.fillStyle = "#2f853c";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4200; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(134,239,172,0.14)" : i % 2 === 0 ? "rgba(20,83,45,0.18)" : "rgba(74,222,128,0.1)";
      ctx.fillRect((i * 73) % 512, (i * 41) % 512, 3, 7);
    }
  } else if (kind === "turf") {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#1b6d37" : "#228344";
      ctx.fillRect(0, i * 64, 512, 64);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.78)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(256, 256, 62, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "tile") {
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        const even = ((x + y) / 64) % 2 === 0;
        ctx.fillStyle = even ? "#ede6da" : "#374151";
        ctx.fillRect(x, y, 64, 64);
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 64, 64);
      }
    }
  } else if (kind === "rubber") {
    ctx.fillStyle = "#1f242e";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2800; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(56,189,248,0.16)" : "rgba(255,255,255,0.08)";
      ctx.fillRect((i * 83) % 512, (i * 59) % 512, 3, 3);
    }
  } else if (kind === "concrete") {
    ctx.fillStyle = "#848d9a";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)";
      ctx.fillRect((i * 67) % 512, (i * 47) % 512, 4, 4);
    }
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeRect(256, 256, 256, 256);
  } else {
    ctx.fillStyle = "#e2ebf5";
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function makeSkyTexture(topHex: string, midHex: string, botHex: string, stars: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.55, midHex);
  grad.addColorStop(1, botHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  if (stars) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (let i = 0; i < 85; i++) {
      ctx.beginPath();
      ctx.arc((i * 73) % 256, (i * 37) % 145, i % 4 === 0 ? 1.6 : 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWindowFacadeTexture(baseHex: string, litHex: string, night: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 5; col++) {
      const lit = (row * 7 + col * 13) % (night ? 3 : 2) !== 0;
      ctx.fillStyle = lit ? litHex : night ? "#0f172a" : "#60a5fa";
      ctx.fillRect(20 + col * 46, 22 + row * 40, 28, 24);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(22 + col * 46, 24 + row * 40, 10, 8);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeScreenTexture(accentHex: string, variant = 0): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 256, 160);
  grad.addColorStop(0, "#0b1120");
  grad.addColorStop(1, variant % 2 === 0 ? accentHex : "#0ea5e9");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(20, 24, 140, 10);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillRect(20, 44, 96, 8);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#22c55e" : "#38bdf8";
    const bh = 24 + ((i * 23 + variant * 11) % 60);
    ctx.fillRect(24 + i * 36, 140 - bh, 22, bh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 140;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#c8a378";
  ctx.fillRect(0, 0, 256, 140);
  ctx.strokeStyle = "#7a5b38";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 130);
  ctx.fillStyle = "#1f2937";
  ctx.font = 'bold 46px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeClockTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96);
    ctx.rotate(a);
    ctx.fillRect(i % 3 === 0 ? -5 : -3, -10, i % 3 === 0 ? 10 : 6, i % 3 === 0 ? 22 : 14);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeScoreboardTexture(accentHex: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#090d16";
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.fillStyle = "#38bdf8";
  ctx.font = '900 42px "Bricolage Grotesque", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("HOME   2  :  1   AWAY", 256, 86);
  ctx.fillStyle = "#facc15";
  ctx.font = '800 32px "Bricolage Grotesque", sans-serif';
  ctx.fillText("LIVE  •  89:42", 256, 142);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 512x512 Lifelike Glossy Eyes + Expressive Animated Face Decal
// ---------------------------------------------------------------------------

function createFaceCanvasRig(charIndex: number, spec: AnimatedCharacterSpec): FaceCanvasRig {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const h = hashStr(spec.name || spec.id || `c${charIndex}`);
  const isFem = spec.hairStyle === "long" || spec.hairStyle === "bun";
  return {
    canvas,
    ctx,
    texture,
    lastKey: "",
    irisHex: DISTINCT_IRISES[(h + charIndex) % DISTINCT_IRISES.length],
    hasFreckles: h % 3 === 1,
    hasBlush: isFem || h % 4 === 2,
    hasLashes: isFem,
    lipHex: isFem ? "#c25967" : "#9c5c52",
  };
}

function updateFaceTexture(
  face: FaceCanvasRig,
  emotion: CharacterEmotion,
  mouthOpen: number,
  blink: boolean,
  isBeard: boolean,
  isBlocky: boolean,
  hairHex: string,
  speechLevel = 0
) {
  const qMouth = Math.round(mouthOpen * 10);
  const qBrow = speechLevel > 0.55 ? 2 : speechLevel > 0.32 ? 1 : 0;
  const key = `${emotion}|${qMouth}|${qBrow}|${blink ? 1 : 0}|${isBeard ? 1 : 0}|${isBlocky ? 1 : 0}`;
  if (key === face.lastKey) return;
  face.lastKey = key;

  const { ctx } = face;
  ctx.clearRect(0, 0, 512, 512);

  if (isBeard) {
    ctx.fillStyle = shadeHex(hairHex, 0.85);
    ctx.beginPath();
    ctx.roundRect(96, 360, 320, 124, 58);
    ctx.fill();
  }

  const eyeY = isBlocky ? 200 : 210;
  const lx = isBlocky ? 186 : 178;
  const rx = isBlocky ? 326 : 334;

  // Soft warm cheeks / freckles in Lifelike 3D mode
  if (!isBlocky && face.hasBlush) {
    ctx.fillStyle = "rgba(244, 114, 114, 0.2)";
    ctx.beginPath();
    ctx.ellipse(lx - 26, eyeY + 70, 38, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(rx + 26, eyeY + 70, 38, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!isBlocky && face.hasFreckles) {
    ctx.fillStyle = "rgba(120, 72, 42, 0.35)";
    for (const [fx, fy] of [[lx - 32, eyeY + 62], [lx - 14, eyeY + 72], [lx - 2, eyeY + 58], [rx + 32, eyeY + 62], [rx + 14, eyeY + 72], [rx + 2, eyeY + 58]]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const drawEye = (cx: number) => {
    if (blink) {
      ctx.strokeStyle = "#18181b";
      ctx.lineWidth = isBlocky ? 20 : 12;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - 32, eyeY + 8);
      ctx.quadraticCurveTo(cx, eyeY + 20, cx + 32, eyeY + 8);
      ctx.stroke();
      return;
    }

    if (isBlocky) {
      ctx.fillStyle = "#09090b";
      ctx.beginPath();
      if (emotion === "shocked") ctx.ellipse(cx, eyeY, 24, 42, 0, 0, Math.PI * 2);
      else if (emotion === "tired") ctx.ellipse(cx, eyeY + 12, 22, 18, 0, 0, Math.PI * 2);
      else ctx.ellipse(cx, eyeY, 19, 39, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Lifelike glossy eyes with colored iris, shading, pupil & dual specular catchlights!
    const eyeH = emotion === "shocked" ? 44 : emotion === "tired" ? 20 : 34;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, 38, eyeH, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.clip();

    // Soft upper eyelid AO shadow
    const lidGrad = ctx.createLinearGradient(cx, eyeY - eyeH, cx, eyeY + 6);
    lidGrad.addColorStop(0, "rgba(0,0,0,0.22)");
    lidGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lidGrad;
    ctx.fillRect(cx - 42, eyeY - eyeH, 84, eyeH + 6);

    // Iris with radial gradient
    const irisGrad = ctx.createRadialGradient(cx, eyeY + 2, 6, cx, eyeY + 2, 24);
    irisGrad.addColorStop(0, shadeHex(face.irisHex, 1.3));
    irisGrad.addColorStop(0.75, face.irisHex);
    irisGrad.addColorStop(1, shadeHex(face.irisHex, 0.4));
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(cx, eyeY + 2, 24, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = "#09090b";
    ctx.beginPath();
    ctx.arc(cx, eyeY + 2, emotion === "shocked" ? 9 : 13, 0, Math.PI * 2);
    ctx.fill();

    // Dual corneal specular catchlights
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(cx - 9, eyeY - 9, 8, 6, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 9, eyeY + 9, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp upper lash line
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = face.hasLashes ? 11 : 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.ellipse(cx, eyeY, 39, eyeH, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  };

  drawEye(lx);
  drawEye(rx);

  // Expressive eyebrows matched to hair color with subtle speech-driven lift!
  ctx.strokeStyle = isBlocky ? "#09090b" : shadeHex(hairHex, 0.72);
  ctx.lineWidth = isBlocky ? 16 : 13;
  ctx.lineCap = "round";
  const browLift = qBrow === 2 ? -10 : qBrow === 1 ? -5 : 0;
  const showBrows = !isBlocky || emotion === "angry" || emotion === "determined" || emotion === "sad" || emotion === "shocked";
  if (showBrows) {
    ctx.save();
    ctx.translate(0, browLift);
    if (emotion === "angry" || emotion === "determined") {
      ctx.beginPath();
      ctx.moveTo(lx - 36, 134);
      ctx.lineTo(lx + 32, 158);
      ctx.moveTo(rx - 32, 158);
      ctx.lineTo(rx + 36, 134);
      ctx.stroke();
    } else if (emotion === "sad") {
      ctx.beginPath();
      ctx.moveTo(lx - 34, 158);
      ctx.lineTo(lx + 32, 134);
      ctx.moveTo(rx - 32, 134);
      ctx.lineTo(rx + 34, 158);
      ctx.stroke();
    } else if (emotion === "shocked") {
      ctx.beginPath();
      ctx.moveTo(lx - 32, 128);
      ctx.quadraticCurveTo(lx, 110, lx + 32, 126);
      ctx.moveTo(rx - 32, 126);
      ctx.quadraticCurveTo(rx, 110, rx + 32, 128);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(lx - 32, 148);
      ctx.quadraticCurveTo(lx, 136, lx + 30, 146);
      ctx.moveTo(rx - 30, 146);
      ctx.quadraticCurveTo(rx, 136, rx + 32, 148);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Animated mouth decal
  const my = isBlocky ? 328 : 352;
  ctx.strokeStyle = isBlocky ? "#09090b" : face.lipHex;
  ctx.lineWidth = isBlocky ? 22 : 14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (mouthOpen > 0.14) {
    const openH = 14 + mouthOpen * 58;
    ctx.fillStyle = "#3a1216";
    ctx.beginPath();
    if (emotion === "shocked") {
      ctx.ellipse(256, my + 12, 34, openH * 0.85, 0, 0, Math.PI * 2);
    } else if (emotion === "sad") {
      ctx.arc(256, my + 48, 56, Math.PI * 1.15, Math.PI * 1.85);
      ctx.closePath();
    } else {
      ctx.moveTo(176, my - 4);
      ctx.quadraticCurveTo(256, my + openH + 28, 336, my - 4);
      ctx.closePath();
    }
    ctx.fill();
    if (emotion !== "shocked" && emotion !== "sad") {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(194, my - 2, 124, 15);
      if (openH > 32) {
        ctx.fillStyle = "#e11d48";
        ctx.beginPath();
        ctx.ellipse(256, my + openH * 0.65, 36, Math.max(8, openH * 0.22), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.stroke();
  } else {
    ctx.beginPath();
    if (emotion === "sad") {
      ctx.arc(256, my + 68, 60, Math.PI * 1.2, Math.PI * 1.8);
    } else if (emotion === "angry") {
      ctx.moveTo(196, my + 20);
      ctx.quadraticCurveTo(256, my + 4, 316, my + 20);
    } else if (emotion === "shocked") {
      ctx.fillStyle = "#3a1216";
      ctx.ellipse(256, my + 12, 24, 32, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.arc(256, my - 42, isBlocky ? 98 : 82, Math.PI * 0.22, Math.PI * 0.78);
    }
    ctx.stroke();
  }

  face.texture.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Head Geometry & Sculpted Multi-Part Hair (Respects EVERY character's true hairHex!)
// ---------------------------------------------------------------------------

function makeRobloxHeadGeometry(radius = 0.34, height = 0.66): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const halfH = height * 0.5;
  const bevel = 0.135;
  const cylTop = halfH - bevel;
  const cylBot = -halfH + bevel;
  pts.push(new THREE.Vector2(0, -halfH));
  pts.push(new THREE.Vector2(radius * 0.6, -halfH));
  for (let i = 1; i <= 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius - bevel + Math.cos(a) * bevel, cylBot + Math.sin(a) * bevel));
  }
  pts.push(new THREE.Vector2(radius, cylTop));
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius - bevel + Math.cos(a) * bevel, cylTop + Math.sin(a) * bevel));
  }
  pts.push(new THREE.Vector2(0, halfH));
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return geo;
}

function makeLifelikeHeadGeometry(): THREE.LatheGeometry {
  // Subtle sculpted human jawline, fuller cheeks, tall rounded cranium
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.11, -0.335),
    new THREE.Vector2(0.21, -0.28),
    new THREE.Vector2(0.295, -0.17),
    new THREE.Vector2(0.335, -0.02),
    new THREE.Vector2(0.34, 0.12),
    new THREE.Vector2(0.315, 0.25),
    new THREE.Vector2(0.24, 0.34),
    new THREE.Vector2(0.12, 0.385),
    new THREE.Vector2(0.0, 0.395),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

function normalizeGeoUVs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  if (!bb || !pos || !uv) return geo;
  const spanX = Math.max(0.001, bb.max.x - bb.min.x);
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / spanX, (pos.getY(i) - bb.min.y) / spanY);
  }
  uv.needsUpdate = true;
  return geo;
}

function makeTaperedLockGeometry(length = 0.34, radius = 0.11): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.92, 0.03 * length),
    new THREE.Vector2(radius, 0.18 * length),
    new THREE.Vector2(radius * 0.84, 0.45 * length),
    new THREE.Vector2(radius * 0.56, 0.72 * length),
    new THREE.Vector2(radius * 0.24, 0.92 * length),
    new THREE.Vector2(0.0, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedHair(
  hairStyle: AnimatedCharacterSpec["hairStyle"],
  hairHex: string,
  t: StageTracker
): THREE.Group {
  const g = new THREE.Group();
  if (hairStyle === "bald") return g;

  const baseColor = safeHex(hairHex, "#2b1d14");
  const tipColor = mixHex(baseColor, "#fffbeb", 0.2);

  const strandTex = t.trackTex(makeHairStrandTexture(baseColor, tipColor));
  const matHair = t.trackMat(
    new THREE.MeshStandardMaterial({
      map: strandTex,
      roughness: 0.52,
      metalness: 0.04,
    })
  );
  const matHairDark = t.trackMat(
    new THREE.MeshStandardMaterial({
      color: shadeHex(baseColor, 0.78),
      roughness: 0.58,
      metalness: 0.02,
    })
  );

  // Tightly fitted cranium base shell — leaves the +Z face cleanly open above eyebrows
  const skull = new THREE.Mesh(
    t.trackGeo(new THREE.SphereGeometry(0.354, 28, 20, Math.PI, Math.PI, 0, Math.PI * 0.68)),
    matHair
  );
  skull.position.set(0, 0.12, -0.01);
  skull.scale.set(1.01, 1.0, 1.02);
  skull.castShadow = true;
  g.add(skull);

  const crownDome = new THREE.Mesh(
    t.trackGeo(new THREE.SphereGeometry(0.356, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.44)),
    matHair
  );
  crownDome.position.set(0, 0.125, -0.005);
  crownDome.castShadow = true;
  g.add(crownDome);

  if (hairStyle === "short") {
    // Clean modern tapered crop with soft angled forehead fringe
    const topVolume = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.355, 24, 16)), matHair);
    topVolume.scale.set(0.99, 0.52, 1.02);
    topVolume.position.set(0, 0.31, 0.01);
    topVolume.castShadow = true;
    const fringe = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.24, 20, 12)), matHair);
    fringe.scale.set(1.28, 0.38, 0.68);
    fringe.position.set(0.02, 0.27, 0.22);
    fringe.rotation.z = -0.14;
    fringe.rotation.x = 0.24;
    const nape = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.32, 0.29, 0.24, 20, 1, false, Math.PI, Math.PI)), matHairDark);
    nape.position.set(0, -0.04, -0.02);
    g.add(topVolume, fringe, nape);
  } else if (hairStyle === "spiky") {
    // Sleek overlapping curved quiff locks built from smooth LatheGeometry teardrops (zero boxy slab!)
    const lockGeo = t.trackGeo(makeTaperedLockGeometry(0.34, 0.115));
    const locks = [
      { x: 0.0, y: 0.31, z: 0.16, rx: 0.58, rz: -0.08, s: 1.08 },
      { x: -0.12, y: 0.3, z: 0.12, rx: 0.45, rz: 0.22, s: 0.96 },
      { x: 0.12, y: 0.3, z: 0.12, rx: 0.48, rz: -0.24, s: 0.96 },
      { x: -0.05, y: 0.32, z: -0.02, rx: 0.22, rz: 0.12, s: 1.0 },
      { x: 0.08, y: 0.32, z: -0.02, rx: 0.22, rz: -0.14, s: 0.95 },
      { x: -0.2, y: 0.26, z: 0.04, rx: 0.3, rz: 0.48, s: 0.84 },
      { x: 0.2, y: 0.26, z: 0.04, rx: 0.3, rz: -0.48, s: 0.84 },
    ];
    for (const l of locks) {
      const m = new THREE.Mesh(lockGeo, matHair);
      m.position.set(l.x, l.y, l.z);
      m.rotation.set(l.rx, 0, l.rz);
      m.scale.setScalar(l.s);
      m.castShadow = true;
      g.add(m);
    }
    const baseBlend = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.33, 20, 14)), matHairDark);
    baseBlend.scale.set(1.0, 0.55, 1.04);
    baseBlend.position.set(0, 0.28, -0.01);
    g.add(baseBlend);
  } else if (hairStyle === "long") {
    // Smooth silky layered hair hood + sleek tapered back silhouette + face-framing side layers
    const backPts = [
      new THREE.Vector2(0.0, -0.58),
      new THREE.Vector2(0.29, -0.56),
      new THREE.Vector2(0.36, -0.35),
      new THREE.Vector2(0.38, -0.06),
      new THREE.Vector2(0.365, 0.14),
      new THREE.Vector2(0.32, 0.28),
      new THREE.Vector2(0.0, 0.35),
    ];
    const drape = new THREE.Mesh(
      t.trackGeo(new THREE.LatheGeometry(backPts, 28, Math.PI * 0.96, Math.PI * 1.08)),
      matHair
    );
    drape.position.set(0, 0.12, -0.02);
    drape.scale.set(1.02, 1.0, 0.96);
    drape.castShadow = true;
    g.add(drape);

    // Soft side-parted forehead bangs hugging brow cleanly
    for (const [bx, rz, rx, sx] of [[-0.14, 0.36, 0.22, 0.85], [0.11, -0.34, 0.24, 1.05]] as const) {
      const bang = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.22, 18, 12)), matHair);
      bang.scale.set(sx, 0.42, 0.72);
      bang.position.set(bx, 0.31, 0.2);
      bang.rotation.set(rx, 0, rz);
      g.add(bang);
    }

    // Smooth flat-oval cheek framing layers curving softly down past jawline
    for (const s of [-1, 1] as const) {
      const lock = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.11, 0.48, 8, 14)), matHair);
      lock.scale.set(0.62, 1.0, 0.95);
      lock.position.set(s * 0.335, -0.04, 0.04);
      lock.rotation.z = s * 0.08;
      lock.castShadow = true;
      g.add(lock);
    }
  } else if (hairStyle === "bun") {
    // Sleek pulled-back updo with smooth sculpted bun & neat hair tie
    const sweepL = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.22, 16, 12)), matHair);
    sweepL.scale.set(0.95, 0.42, 0.72);
    sweepL.position.set(-0.12, 0.31, 0.19);
    sweepL.rotation.set(0.2, 0, 0.32);
    const sweepR = sweepL.clone();
    sweepR.position.x = 0.12;
    sweepR.rotation.z = -0.32;
    const bunMain = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.2, 22, 18)), matHair);
    bunMain.scale.set(1.06, 0.94, 0.96);
    bunMain.position.set(0, 0.49, -0.18);
    bunMain.castShadow = true;
    const tie = new THREE.Mesh(
      t.trackGeo(new THREE.TorusGeometry(0.13, 0.028, 10, 22)),
      t.trackMat(new THREE.MeshStandardMaterial({ color: "#e11d48", roughness: 0.45 }))
    );
    tie.position.set(0, 0.39, -0.16);
    tie.rotation.x = Math.PI * 0.42;
    g.add(sweepL, sweepR, bunMain, tie);
  } else {
    // Cohesive sculpted curly crown dome with tightly embedded subtle curls (zero floating meatballs!)
    const baseDome = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.395, 24, 18)), matHairDark);
    baseDome.scale.set(1.04, 0.72, 1.04);
    baseDome.position.set(0, 0.25, -0.02);
    baseDome.castShadow = true;
    g.add(baseDome);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ringR = i % 2 === 0 ? 0.24 : 0.15;
      const coil = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.115, 10, 8)), i % 2 === 0 ? matHair : matHairDark);
      coil.position.set(Math.cos(a) * ringR, 0.36 + (i % 3) * 0.03, Math.sin(a) * ringR - 0.02);
      g.add(coil);
    }
  }
  return g;
}

// ---------------------------------------------------------------------------
// Multi-Part 3D Props Builder
// ---------------------------------------------------------------------------

function buildPropMesh(prop: CharacterProp, accentHex: string, t: StageTracker): THREE.Group | null {
  if (prop === "none") return null;
  const g = new THREE.Group();
  const std = (color: string, roughness = 0.45, metalness = 0.08, emissive?: string, ei = 0) =>
    t.trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: emissive ? new THREE.Color(emissive) : undefined, emissiveIntensity: ei }));

  if (prop === "food-bag") {
    const bag = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.32, 0.38, 0.2, 2, 0.025)), std("#d6a874", 0.85, 0));
    const label = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.18, 0.1, 0.21)), std("#ef4444", 0.5, 0));
    g.add(bag, label);
  } else if (prop === "coffee-cup") {
    const cup = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.095, 0.075, 0.24, 16)), std("#f8fafc", 0.35, 0));
    const sleeve = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.092, 0.084, 0.09, 16)), std("#92400e", 0.88, 0));
    const lid = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.035, 16)), std("#1e293b", 0.4, 0.1));
    lid.position.y = 0.13;
    g.add(cup, sleeve, lid);
  } else if (prop === "money") {
    g.add(new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.32, 0.1, 0.16, 2, 0.02)), std("#16a34a", 0.65, 0)));
    g.add(new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.07, 0.11, 0.17)), std("#facc15", 0.35, 0.65)));
  } else if (prop === "phone") {
    g.add(new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.16, 0.28, 0.035, 2, 0.01)), std("#0f172a", 0.22, 0.78)));
    const scr = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.13, 0.24)), std("#38bdf8", 0.15, 0, "#38bdf8", 1.1));
    scr.position.z = 0.02;
    g.add(scr);
  } else if (prop === "laptop") {
    g.add(new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.46, 0.035, 0.32, 2, 0.01)), std("#64748b", 0.28, 0.82)));
    const lid = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.46, 0.3, 0.03, 2, 0.01)), std("#475569", 0.28, 0.82));
    lid.position.set(0, 0.15, -0.14);
    lid.rotation.x = -0.18;
    const scr = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.4, 0.24)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeScreenTexture(accentHex)) })));
    scr.position.set(0, 0.15, -0.122);
    scr.rotation.x = -0.18;
    g.add(lid, scr);
  } else if (prop === "controller") {
    const body = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.32, 0.12, 0.12, 2, 0.03)), std("#18181b", 0.3, 0.3));
    const b1 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.022, 8, 8)), std("#38bdf8", 0.2, 0, "#38bdf8", 1.3));
    b1.position.set(0.08, 0.02, 0.066);
    const b2 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.022, 8, 8)), std("#f43f5e", 0.2, 0, "#f43f5e", 1.3));
    b2.position.set(-0.08, 0.02, 0.066);
    g.add(body, b1, b2);
  } else if (prop === "umbrella") {
    const pole = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.3, 8)), std("#334155", 0.3, 0.8));
    pole.position.y = 0.55;
    const dome = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.75, 0.32, 8)), std("#2563eb", 0.45, 0.05));
    dome.position.y = 1.18;
    g.add(pole, dome);
  } else if (prop === "trophy") {
    const base = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.22, 0.09, 0.22)), std("#1c1917", 0.3, 0.2));
    const stem = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 0.16, 12)), std("#eab308", 0.2, 0.92));
    stem.position.y = 0.12;
    const cup = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.18, 0.09, 0.26, 16)), std("#facc15", 0.16, 0.96));
    cup.position.y = 0.3;
    g.add(base, stem, cup);
  } else if (prop === "mic") {
    const handle = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.3, 12)), std("#1e293b", 0.4, 0.6));
    const head = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.065, 14, 14)), std("#94a3b8", 0.35, 0.85));
    head.position.y = 0.18;
    g.add(handle, head);
  } else if (prop === "sign-help") {
    const board = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.68, 0.36, 0.035)), t.trackMat(new THREE.MeshStandardMaterial({ map: t.trackTex(makeSignTexture("HELP")), roughness: 0.92 })));
    board.position.set(-0.08, 0.08, 0.14);
    g.add(board);
  } else if (prop === "soccer-ball") {
    g.add(new THREE.Mesh(t.trackGeo(new THREE.IcosahedronGeometry(0.2, 1)), std("#f8fafc", 0.4, 0.05)));
    g.add(new THREE.Mesh(t.trackGeo(new THREE.IcosahedronGeometry(0.205, 0)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#111827", wireframe: true }))));
  } else if (prop === "heart") {
    const l = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.1, 14, 14)), std("#ef4444", 0.25, 0.1, "#ef4444", 0.6));
    l.position.set(-0.065, 0.06, 0);
    const r = l.clone();
    r.position.x = 0.065;
    const tip = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.14, 0.2, 14)), std("#ef4444", 0.25, 0.1, "#ef4444", 0.6));
    tip.rotation.x = Math.PI;
    tip.position.set(0, -0.04, 0);
    g.add(l, r, tip);
  } else if (prop === "coin") {
    const coin = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20)), std("#facc15", 0.16, 0.95, "#eab308", 0.25));
    coin.rotation.x = Math.PI / 2;
    g.add(coin);
  } else if (prop === "book") {
    g.add(new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.26, 0.34, 0.055, 2, 0.01)), std(accentHex, 0.6, 0)));
    const pages = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.23, 0.31, 0.06)), std("#f8fafc", 0.9, 0));
    pages.position.x = 0.012;
    g.add(pages);
  } else if (prop === "bouquet") {
    const wrap = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.15, 0.32, 8)), std("#f5d0fe", 0.78, 0));
    wrap.rotation.x = Math.PI;
    ["#fb7185", "#facc15", "#f43f5e", "#a855f7"].forEach((c, i) => {
      const fl = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.075, 10, 10)), std(c, 0.5, 0));
      fl.position.set(Math.cos(i * 1.57) * 0.085, 0.15 + (i % 2) * 0.04, Math.sin(i * 1.57) * 0.085);
      g.add(fl);
    });
    g.add(wrap);
  } else {
    return null;
  }
  return g;
}

// ---------------------------------------------------------------------------
// Articulated Character Rig (Lifelike Smooth 3D OR Crisp Blocky R6!)
// ---------------------------------------------------------------------------

function buildCharacterRig(
  spec: AnimatedCharacterSpec,
  visualStyle: "blocky" | "cartoon",
  accentHex: string,
  t: StageTracker,
  sitOnBench: boolean,
  charIndex: number
): CharacterRig {
  const isBlocky = visualStyle === "blocky";
  const skin = safeHex(spec.skinHex, "#f1c27d");
  const shirt = safeHex(spec.shirtHex, DISTINCT_SHIRTS[charIndex % DISTINCT_SHIRTS.length]);
  const pants = safeHex(spec.pantsHex, "#1e293b");
  const hair = safeHex(spec.hairHex, DISTINCT_HAIRS[charIndex % DISTINCT_HAIRS.length]);

  const matSkin = t.trackMat(
    isBlocky
      ? new THREE.MeshPhysicalMaterial({ color: skin, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.25 })
      : new THREE.MeshPhysicalMaterial({ color: skin, roughness: 0.56, metalness: 0.0, sheen: 0.22, sheenRoughness: 0.72, sheenColor: new THREE.Color("#ffd7c2") })
  );

  const shirtMaps = makeClothingTextures(shirt, skin, charIndex, isBlocky);
  t.trackTex(shirtMaps.front);
  t.trackTex(shirtMaps.plain);
  t.trackTex(shirtMaps.sleeve);
  t.trackTex(shirtMaps.bump);
  const pantsTex = t.trackTex(makeDenimPantsTexture(pants, shirt, isBlocky));

  const matShirtFront = t.trackMat(new THREE.MeshStandardMaterial({ map: shirtMaps.front, bumpMap: shirtMaps.bump, bumpScale: 0.016, roughness: 0.72 }));
  const matShirtPlain = t.trackMat(new THREE.MeshStandardMaterial({ map: shirtMaps.plain, bumpMap: shirtMaps.bump, bumpScale: 0.016, roughness: 0.72 }));
  const matShirtTop = t.trackMat(new THREE.MeshStandardMaterial({ color: shirt, bumpMap: shirtMaps.bump, bumpScale: 0.014, roughness: 0.72 }));
  const matSleeve = t.trackMat(new THREE.MeshStandardMaterial({ map: shirtMaps.sleeve, bumpMap: shirtMaps.bump, bumpScale: 0.016, roughness: 0.72 }));
  const matPants = t.trackMat(new THREE.MeshStandardMaterial({ map: pantsTex, roughness: 0.8, metalness: 0.02 }));
  const matShoe = t.trackMat(new THREE.MeshStandardMaterial({ color: "#18181b", roughness: 0.48 }));
  const matSole = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.7 }));
  const matStripe = t.trackMat(new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.4 }));

  const root = new THREE.Group();
  root.scale.setScalar(spec.scale || 1);

  const contactDisc = new THREE.Mesh(
    t.trackGeo(new THREE.PlaneGeometry(1.45, 1.45)),
    t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeSoftContactShadowTex()), transparent: true, depthWrite: false }))
  );
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.016;
  root.add(contactDisc);

  const hipPivot = new THREE.Group();
  hipPivot.position.y = isBlocky ? 1.0 : 1.08;
  root.add(hipPivot);

  let leftKnee: THREE.Group | null = null;
  let rightKnee: THREE.Group | null = null;
  let leftElbow: THREE.Group | null = null;
  let rightElbow: THREE.Group | null = null;

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * (isBlocky ? 0.252 : 0.19), 0, 0);
    if (isBlocky) {
      const legMesh = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.495, 1.0, 0.495)), matPants);
      legMesh.position.y = -0.5;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      hip.add(legMesh);
      hipPivot.add(hip);
      return { hip, knee: null };
    }
    // Lifelike articulated thigh -> knee -> calf -> detailed sneaker!
    const thigh = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.145, 0.34, 6, 14)), matPants);
    thigh.position.y = -0.25;
    thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.52;
    const calf = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.118, 0.34, 6, 14)), matPants);
    calf.position.y = -0.23;
    calf.castShadow = true;
    knee.add(calf);
    const shoeUpper = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.24, 0.14, 0.38, 2, 0.05)), matShoe);
    shoeUpper.position.set(0, -0.46, 0.07);
    const shoeSole = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.255, 0.05, 0.4, 2, 0.02)), matSole);
    shoeSole.position.set(0, -0.535, 0.07);
    const shoeAccent = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.248, 0.032, 0.18)), matStripe);
    shoeAccent.position.set(0, -0.47, 0.05);
    knee.add(shoeUpper, shoeSole, shoeAccent);
    hip.add(knee);
    hipPivot.add(hip);
    return { hip, knee };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  leftKnee = legL.knee;
  rightKnee = legR.knee;

  const torsoPivot = new THREE.Group();
  hipPivot.add(torsoPivot);

  if (isBlocky) {
    const chest = new THREE.Mesh(
      t.trackGeo(new THREE.BoxGeometry(1.0, 1.0, 0.5)),
      [matShirtPlain, matShirtPlain, matShirtTop, matShirtTop, matShirtFront, matShirtPlain]
    );
    chest.position.y = 0.5;
    chest.castShadow = true;
    chest.receiveShadow = true;
    torsoPivot.add(chest);
  } else {
    // Sculpted lifelike torso with waist taper, shoulders, belt, collar & neck!
    const pelvis = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.58, 0.24, 0.34, 2, 0.08)), matPants);
    pelvis.position.y = 0.06;
    const belt = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.6, 0.075, 0.36)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#1c1917", roughness: 0.4 })));
    belt.position.y = 0.18;
    const buckle = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.1, 0.07, 0.04)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#facc15", roughness: 0.2, metalness: 0.9 })));
    buckle.position.set(0, 0.18, 0.185);
    const chest = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.76, 0.84, 0.42, 3, 0.13)), matShirtFront);
    chest.position.y = 0.62;
    chest.castShadow = true;
    chest.receiveShadow = true;
    const collar = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.16, 0.045, 10, 20)), matShirtTop);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.03;
    const neck = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.125, 0.145, 0.24, 16)), matSkin);
    neck.position.y = 1.12;
    torsoPivot.add(pelvis, belt, buckle, chest, collar, neck);
  }

  if (spec.accessory === "scarf") {
    const scarfMat = t.trackMat(new THREE.MeshStandardMaterial({ color: charIndex % 2 === 0 ? "#ef4444" : "#f59e0b", roughness: 0.86 }));
    const ring = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(isBlocky ? 0.31 : 0.21, 0.072, 10, 20)), scarfMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = isBlocky ? 0.96 : 1.05;
    const tail = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.15, 0.46, 0.065, 2, 0.015)), scarfMat);
    tail.position.set(0.15, isBlocky ? 0.72 : 0.8, 0.24);
    tail.rotation.z = -0.14;
    torsoPivot.add(ring, tail);
  } else if (spec.accessory === "tie") {
    const blade = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.11, 0.5, 0.04)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.45 })));
    blade.position.set(0, 0.66, isBlocky ? 0.27 : 0.22);
    torsoPivot.add(blade);
  }

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (isBlocky ? 0.75 : 0.48), isBlocky ? 0.92 : 0.94, 0);
    if (isBlocky) {
      const armMesh = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.495, 1.0, 0.495)), matSleeve);
      armMesh.position.y = -0.42;
      armMesh.castShadow = true;
      shoulder.add(armMesh);
      const handAnchor = new THREE.Group();
      handAnchor.position.set(0, -0.9, 0.2);
      shoulder.add(handAnchor);
      torsoPivot.add(shoulder);
      return { shoulder, elbow: null, handAnchor };
    }
    const deltoid = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.135, 14, 12)), matSleeve);
    const upperArm = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.115, 0.28, 6, 12)), matSleeve);
    upperArm.position.y = -0.2;
    upperArm.castShadow = true;
    const elbow = new THREE.Group();
    elbow.position.y = -0.42;
    const forearm = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.095, 0.26, 6, 12)), matSleeve);
    forearm.position.y = -0.18;
    forearm.castShadow = true;
    const hand = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.1, 14, 12)), matSkin);
    hand.scale.set(0.88, 1.12, 0.72);
    hand.position.y = -0.39;
    const thumb = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.028, 0.06, 4, 8)), matSkin);
    thumb.position.set(-side * 0.075, -0.36, 0.055);
    thumb.rotation.z = side * 0.6;
    const handAnchor = new THREE.Group();
    handAnchor.position.set(0, -0.42, 0.14);
    elbow.add(forearm, hand, thumb, handAnchor);
    shoulder.add(deltoid, upperArm, elbow);
    torsoPivot.add(shoulder);
    return { shoulder, elbow, handAnchor };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);
  leftElbow = armL.elbow;
  rightElbow = armR.elbow;

  const propMesh = buildPropMesh(spec.prop, accentHex, t);
  if (propMesh) armR.handAnchor.add(propMesh);

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.y = isBlocky ? 1.0 : 1.18;
  torsoPivot.add(headPivot);

  const headMesh = new THREE.Mesh(
    isBlocky ? t.trackGeo(makeRobloxHeadGeometry(0.34, 0.66)) : t.trackGeo(makeLifelikeHeadGeometry()),
    matSkin
  );
  headMesh.position.y = isBlocky ? 0.31 : 0.36;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Lifelike ears & sculpted nose bridge!
  if (!isBlocky) {
    for (const s of [-1, 1] as const) {
      const ear = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.072, 12, 10)), matSkin);
      ear.scale.set(0.55, 1.05, 0.85);
      ear.position.set(s * 0.34, 0.35, -0.02);
      headPivot.add(ear);
    }
    const nose = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.048, 12, 10)), matSkin);
    nose.scale.set(0.85, 1.05, 1.18);
    nose.position.set(0, 0.3, 0.335);
    headPivot.add(nose);
  }

  const face = createFaceCanvasRig(charIndex, spec);
  updateFaceTexture(face, spec.emotion, 0, false, spec.accessory === "beard", isBlocky, hair);
  const faceMesh = new THREE.Mesh(
    t.trackGeo(new THREE.CylinderGeometry(isBlocky ? 0.343 : 0.344, isBlocky ? 0.343 : 0.322, isBlocky ? 0.48 : 0.5, 28, 1, true, -0.72, 1.44)),
    t.trackMat(
      new THREE.MeshStandardMaterial({
        map: face.texture,
        roughness: 0.58,
        metalness: 0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    )
  );
  faceMesh.position.set(0, isBlocky ? 0.31 : 0.35, 0);
  headPivot.add(faceMesh);

  const hairGroup = buildSculptedHair(spec.hairStyle, hair, t);
  hairGroup.position.y = isBlocky ? 0.33 : 0.38;
  headPivot.add(hairGroup);

  const acc = spec.accessory;
  if (acc === "beanie") {
    const matBeanie = t.trackMat(new THREE.MeshStandardMaterial({ color: "#475569", roughness: 0.92 }));
    const dome = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.365, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55)), matBeanie);
    dome.position.y = isBlocky ? 0.48 : 0.54;
    const cuff = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.345, 0.068, 10, 22)), matBeanie);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = isBlocky ? 0.52 : 0.58;
    headPivot.add(dome, cuff);
  } else if (acc === "cap") {
    const matCap = t.trackMat(new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.55 }));
    const top = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.355, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)), matCap);
    top.position.y = isBlocky ? 0.53 : 0.57;
    const brim = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.56, 0.04, 0.34, 2, 0.015)), matCap);
    brim.position.set(0, isBlocky ? 0.53 : 0.57, 0.34);
    headPivot.add(top, brim);
  } else if (acc === "headphones") {
    const matHp = t.trackMat(new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.25, metalness: 0.65 }));
    const matPad = t.trackMat(new THREE.MeshStandardMaterial({ color: shirt, emissive: new THREE.Color(shirt), emissiveIntensity: 0.35 }));
    const band = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.38, 0.036, 10, 24, Math.PI)), matHp);
    band.position.y = isBlocky ? 0.42 : 0.46;
    const cupL = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 14)), matPad);
    cupL.rotation.z = Math.PI / 2;
    cupL.position.set(-0.37, isBlocky ? 0.33 : 0.37, 0);
    const cupR = cupL.clone();
    cupR.position.x = 0.37;
    headPivot.add(band, cupL, cupR);
  } else if (acc === "crown") {
    const matGold = t.trackMat(new THREE.MeshStandardMaterial({ color: "#facc15", roughness: 0.18, metalness: 0.96 }));
    const ring = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.26, 0.24, 0.14, 12)), matGold);
    ring.position.y = isBlocky ? 0.72 : 0.79;
    headPivot.add(ring);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const pt = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.052, 0.14, 4)), matGold);
      pt.position.set(Math.cos(a) * 0.2, isBlocky ? 0.84 : 0.91, Math.sin(a) * 0.2);
      headPivot.add(pt);
    }
  } else if (acc === "glasses") {
    const matFrame = t.trackMat(new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.2, metalness: 0.8 }));
    const rimL = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.095, 0.017, 8, 16)), matFrame);
    rimL.position.set(-0.125, isBlocky ? 0.36 : 0.39, 0.34);
    const rimR = rimL.clone();
    rimR.position.x = 0.125;
    const bridge = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, 0.02, 0.02)), matFrame);
    bridge.position.set(0, isBlocky ? 0.36 : 0.39, 0.345);
    headPivot.add(rimL, rimR, bridge);
  }

  const baseX = spec.position === "left" ? -0.92 : spec.position === "right" ? 0.92 : 0;
  const baseZ = spec.position === "center" ? 0.2 : 0.04;
  const baseRotY = spec.facing === "right" ? 0.36 : spec.facing === "left" ? -0.36 : 0.08;
  const seatY = sitOnBench ? -0.26 : 0;

  root.position.set(baseX, seatY, baseZ);
  root.rotation.y = baseRotY;

  const overheadBaseY = isBlocky ? 3.04 : 3.22;
  const overheadSprite = buildOverheadStatSprite(spec.overheadStat, spec.overheadColor, spec.name, t);
  if (overheadSprite) {
    overheadSprite.position.set(0, overheadBaseY, 0);
    root.add(overheadSprite);
  }

  return {
    spec,
    root,
    hipPivot,
    torsoPivot,
    headPivot,
    leftShoulder: armL.shoulder,
    rightShoulder: armR.shoulder,
    leftElbow,
    rightElbow,
    leftHip: legL.hip,
    rightHip: legR.hip,
    leftKnee,
    rightKnee,
    rightHandAnchor: armR.handAnchor,
    face,
    baseX,
    baseZ,
    baseRotY,
    seatY,
    badgeColor: shirt,
    overheadSprite,
    overheadBaseY,
  };
}

function makeSoftContactShadowTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(0,0,0,0.48)");
  g.addColorStop(0.5, "rgba(0,0,0,0.2)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function pickOverheadAccent(raw: string, explicitHex?: string): string {
  if (explicitHex && /^#[0-9a-fA-F]{6}$/.test(explicitHex.trim())) return explicitHex.trim();
  const s = raw.toLowerCase();
  if (/^\$0(\.0+)?$|\bbroke\b|\bbankrupt\b|\blost\b|-\s*\$|\b0\s*hp\b|\bbronze\b/.test(s)) return "#ef4444";
  if (/\$|worth|million|billion|cash|rich|profit|coin/.test(s)) return "#10b981";
  if (/legend|champ|grand|king|crown|#1|max|gold|pro|ssl|supersonic/.test(s)) return "#facc15";
  if (/iq|lvl|level|xp|follow|sub|view|rank|plat|diamond/.test(s)) return "#38bdf8";
  if (/hp|love|heart/.test(s)) return "#fb7185";
  return "#facc15";
}

function buildOverheadStatSprite(
  statText: string | undefined,
  explicitColor: string | undefined,
  charName: string,
  t: StageTracker
): THREE.Sprite | null {
  const label = String(statText || "").trim().slice(0, 20);
  if (!label) return null;
  if (label.toLowerCase() === String(charName || "").trim().toLowerCase()) return null;

  const accent = pickOverheadAccent(label, explicitColor);
  const cw = 512;
  const ch = 152;
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d")!;

  ctx.clearRect(0, 0, cw, ch);
  ctx.font = '800 50px "Bricolage Grotesque", system-ui, sans-serif';
  const upper = label.toUpperCase();
  const textW = Math.min(352, ctx.measureText(upper).width);
  const iconPad = 62;
  const pillW = Math.max(196, Math.min(cw - 44, textW + iconPad + 72));
  const pillH = 88;
  const px = (cw - pillW) * 0.5;
  const py = (ch - pillH) * 0.5;
  const r = pillH * 0.5;

  // Soft outer luminous halo
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 22;
  ctx.fillStyle = "rgba(8, 12, 22, 0.88)";
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, r);
  ctx.fill();
  ctx.restore();

  // Frosted obsidian glass body + subtle vertical specular sheen
  const bodyGrad = ctx.createLinearGradient(0, py, 0, py + pillH);
  bodyGrad.addColorStop(0, "rgba(28, 36, 56, 0.92)");
  bodyGrad.addColorStop(0.45, "rgba(10, 14, 24, 0.92)");
  bodyGrad.addColorStop(1, "rgba(6, 9, 16, 0.95)");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, r);
  ctx.fill();

  // Crisp glowing metallic rim border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(px + 2, py + 2, pillW - 4, pillH - 4, r - 2);
  ctx.stroke();

  // Inner top glass reflection highlight
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(px + 10, py + 7, pillW - 20, pillH * 0.42, r * 0.6);
  ctx.stroke();

  // Topic-matched circular badge icon on the left
  const ix = px + 46;
  const iy = py + pillH * 0.5;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(ix, iy, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#090d16";
  ctx.strokeStyle = "#090d16";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const lower = label.toLowerCase();
  if (/\$|worth|cash|million|billion|coin|rich/.test(lower)) {
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("$", ix, iy + 1.5);
  } else if (/hp|heart|love/.test(lower)) {
    ctx.beginPath();
    ctx.arc(ix - 6, iy - 4, 7, Math.PI, 0);
    ctx.arc(ix + 6, iy - 4, 7, Math.PI, 0);
    ctx.lineTo(ix, iy + 12);
    ctx.closePath();
    ctx.fill();
  } else if (/legend|champ|grand|king|#1|gold|ssl|supersonic|rank|crown/.test(lower)) {
    ctx.beginPath();
    ctx.moveTo(ix - 12, iy + 9);
    ctx.lineTo(ix - 14, iy - 7);
    ctx.lineTo(ix - 5, iy + 1);
    ctx.lineTo(ix, iy - 11);
    ctx.lineTo(ix + 5, iy + 1);
    ctx.lineTo(ix + 14, iy - 7);
    ctx.lineTo(ix + 12, iy + 9);
    ctx.closePath();
    ctx.fill();
  } else {
    // Crisp lightning bolt for IQ / speed / level / followers / power / timers
    ctx.beginPath();
    ctx.moveTo(ix + 3, iy - 13);
    ctx.lineTo(ix - 8, iy + 2);
    ctx.lineTo(ix, iy + 2);
    ctx.lineTo(ix - 3, iy + 13);
    ctx.lineTo(ix + 8, iy - 2);
    ctx.lineTo(ix, iy - 2);
    ctx.closePath();
    ctx.fill();
  }

  // Sharp high-contrast stat value text
  ctx.font = '800 50px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tx = px + iconPad + (pillW - iconPad - 12) * 0.5;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillText(upper, tx + 2, iy + 3, textW + 10);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(upper, tx, iy + 1, textW + 10);

  const tex = t.trackTex(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = t.trackMat(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.68, 0.5, 1);
  sprite.renderOrder = 10;
  return sprite;
}

// ---------------------------------------------------------------------------
// Rich Multi-Part World Prop Helpers (Make EVERY background feel alive!)
// ---------------------------------------------------------------------------

function addLushTree(parent: THREE.Object3D, x: number, z: number, scale: number, isSnow: boolean, isBlocky: boolean, t: StageTracker) {
  const g = new THREE.Group();
  const barkMaps = makeWoodPlankPBR("#5b3b24", 1, 2);
  t.trackTex(barkMaps.map);
  t.trackTex(barkMaps.bumpMap);
  const trunkMat = t.trackMat(new THREE.MeshStandardMaterial({ map: barkMaps.map, bumpMap: barkMaps.bumpMap, bumpScale: 0.04, roughness: 0.94 }));
  const trunk = new THREE.Mesh(
    isBlocky ? t.trackGeo(new THREE.BoxGeometry(0.42, 2.25, 0.42)) : t.trackGeo(new THREE.CylinderGeometry(0.14, 0.28, 2.25, 10)),
    trunkMat
  );
  trunk.position.y = 1.12;
  trunk.castShadow = true;
  g.add(trunk);

  // Grounded flared root collar
  if (!isBlocky) {
    for (let r = 0; r < 3; r++) {
      const a = (r / 3) * Math.PI * 2 + 0.4;
      const root = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.12, 0.45, 7)), trunkMat);
      root.position.set(Math.cos(a) * 0.18, 0.14, Math.sin(a) * 0.18);
      root.rotation.z = -Math.cos(a) * 0.72;
      root.rotation.x = Math.sin(a) * 0.72;
      g.add(root);
    }
  }

  const greens = isSnow ? ["#e2e8f0", "#cbd5e1", "#f8fafc", "#94a3b8"] : ["#2d5a27", "#3f7a32", "#4c8f38", "#264e22"];
  if (isBlocky) {
    const t1 = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.15, 1.3, 2.15, 2, 0.08)), t.trackMat(new THREE.MeshStandardMaterial({ color: greens[1], roughness: 0.88 })));
    t1.position.y = 2.45;
    t1.castShadow = true;
    const t2 = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(1.5, 1.0, 1.5, 2, 0.08)), t.trackMat(new THREE.MeshStandardMaterial({ color: greens[2], roughness: 0.86 })));
    t2.position.y = 3.35;
    t2.castShadow = true;
    const t3 = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.9, 0.65, 0.9, 2, 0.06)), t.trackMat(new THREE.MeshStandardMaterial({ color: greens[0], roughness: 0.9 })));
    t3.position.y = 3.98;
    g.add(t1, t2, t3);
  } else {
    const puffs = [
      [0, 2.85, 0, 1.02],
      [-0.64, 2.42, 0.28, 0.76],
      [0.66, 2.45, -0.24, 0.78],
      [0.18, 2.32, 0.6, 0.68],
      [-0.22, 2.36, -0.58, 0.7],
      [-0.28, 3.32, -0.1, 0.66],
      [0.34, 3.22, 0.22, 0.6],
    ];
    puffs.forEach(([px, py, pz, pr], i) => {
      const leaf = new THREE.Mesh(t.trackGeo(new THREE.IcosahedronGeometry(pr, 2)), t.trackMat(new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.88, flatShading: true })));
      leaf.position.set(px, py, pz);
      leaf.scale.y = 0.82;
      leaf.castShadow = true;
      g.add(leaf);
    });
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  return g;
}

function addDetailedHouse(parent: THREE.Object3D, x: number, z: number, styleIdx: number, isNight: boolean, t: StageTracker) {
  const palettes = [
    { wall: "#ede6d8", roof: "#334155", shutter: "#1e3a5f", door: "#7c2d12", trim: "#f8fafc" },
    { wall: "#9cb5a4", roof: "#2c353d", shutter: "#263b2d", door: "#8b4513", trim: "#f8fafc" },
    { wall: "#8eaac2", roof: "#374151", shutter: "#1e293b", door: "#991b1b", trim: "#f8fafc" },
    { wall: "#e6cfa8", roof: "#4a3326", shutter: "#4a2e1f", door: "#14532d", trim: "#fffbeb" },
    { wall: "#cf9382", roof: "#27272a", shutter: "#3f2e2b", door: "#1e3a5f", trim: "#f8fafc" },
  ];
  const p = palettes[styleIdx % palettes.length];
  const isTwoStory = styleIdx % 2 === 1;
  const hw = 3.5 + (styleIdx % 2) * 0.45;
  const hh = isTwoStory ? 3.2 : 2.35;
  const hd = 2.8;
  const roofH = 1.42;

  const g = new THREE.Group();
  const sidingMaps = makeSidingPBR(p.wall, 2, isTwoStory ? 3 : 2);
  t.trackTex(sidingMaps.map);
  t.trackTex(sidingMaps.bumpMap);
  const wallMat = t.trackMat(new THREE.MeshStandardMaterial({ map: sidingMaps.map, bumpMap: sidingMaps.bumpMap, bumpScale: 0.025, roughness: 0.78 }));

  const shingleMaps = makeShinglePBR(p.roof, 4, 2);
  t.trackTex(shingleMaps.map);
  t.trackTex(shingleMaps.bumpMap);
  const roofMat = t.trackMat(new THREE.MeshStandardMaterial({ map: shingleMaps.map, bumpMap: shingleMaps.bumpMap, bumpScale: 0.03, roughness: 0.72 }));

  const trimMat = t.trackMat(new THREE.MeshStandardMaterial({ color: p.trim, roughness: 0.55 }));
  const stoneMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#64748b", roughness: 0.9 }));
  const shutterMat = t.trackMat(new THREE.MeshStandardMaterial({ color: p.shutter, roughness: 0.65 }));
  const doorMat = t.trackMat(new THREE.MeshStandardMaterial({ color: p.door, roughness: 0.5 }));
  const brassMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#eab308", roughness: 0.2, metalness: 0.92 }));
  const glassMat = t.trackMat(
    isNight
      ? new THREE.MeshBasicMaterial({ color: "#fde68a" })
      : new THREE.MeshPhysicalMaterial({ color: "#7dd3fc", roughness: 0.08, metalness: 0.65, clearcoat: 1.0, clearcoatRoughness: 0.06 })
  );

  // Raised stone foundation plinth so house is grounded firmly
  const plinth = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(hw + 0.16, 0.34, hd + 0.16)), stoneMat);
  plinth.position.y = 0.17;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main clapboard siding body
  const body = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(hw, hh, hd)), wallMat);
  body.position.y = 0.34 + hh * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Crisp white corner trim pilasters
  for (const cx of [-hw / 2, hw / 2]) {
    for (const cz of [-hd / 2, hd / 2]) {
      const pil = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.14, hh + 0.04, 0.14)), trimMat);
      pil.position.set(cx, 0.34 + hh * 0.5, cz);
      g.add(pil);
    }
  }
  // Eave fascia trim band
  const fascia = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(hw + 0.36, 0.14, hd + 0.32)), trimMat);
  fascia.position.y = 0.34 + hh;
  g.add(fascia);

  // Real pitched overhanging gable roof (extruded gable walls + sloped shingle slabs + ridge cap)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-hw * 0.5, 0);
  gableShape.lineTo(hw * 0.5, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = t.trackGeo(new THREE.ExtrudeGeometry(gableShape, { depth: hd, bevelEnabled: false }));
  gableGeo.translate(0, 0, -hd * 0.5);
  const gable = new THREE.Mesh(gableGeo, wallMat);
  gable.position.y = 0.34 + hh;
  gable.castShadow = true;
  g.add(gable);

  const halfSpan = hw * 0.5 + 0.38;
  const slopeLen = Math.hypot(halfSpan, roofH + 0.12);
  const slopeAngle = Math.atan2(roofH + 0.12, halfSpan);
  for (const side of [-1, 1] as const) {
    const slab = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(slopeLen, 0.14, hd + 0.52)), roofMat);
    slab.position.set(side * halfSpan * 0.5, 0.34 + hh + roofH * 0.5 + 0.04, 0);
    slab.rotation.z = -side * slopeAngle;
    slab.castShadow = true;
    g.add(slab);
  }
  const ridgeCap = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.24, 0.14, hd + 0.56)), roofMat);
  ridgeCap.position.y = 0.34 + hh + roofH + 0.1;
  g.add(ridgeCap);

  // Brick chimney with flared stone cap
  const brickMaps = makeBrickPBR("#7c2d12", 1, 2);
  t.trackTex(brickMaps.map);
  const chim = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.46, 1.15, 0.46)), t.trackMat(new THREE.MeshStandardMaterial({ map: brickMaps.map, roughness: 0.85 })));
  chim.position.set(hw * 0.28, 0.34 + hh + roofH * 0.65 + 0.32, -0.45);
  const cCap = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.6, 0.1, 0.6)), stoneMat);
  cCap.position.set(hw * 0.28, 0.34 + hh + roofH * 0.65 + 0.92, -0.45);
  g.add(chim, cCap);

  // Covered Front Porch (deck, stone steps, columns, sloped awning roof, warm sconce)
  const fZ = hd * 0.5;
  const porchW = 1.65;
  const porchD = 0.85;
  const deck = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(porchW, 0.32, porchD)), stoneMat);
  deck.position.set(0, 0.16, fZ + porchD * 0.5);
  const step = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.15, 0.16, 0.42)), stoneMat);
  step.position.set(0, 0.08, fZ + porchD + 0.21);
  g.add(deck, step);
  for (const cx of [-porchW * 0.42, porchW * 0.42]) {
    const col = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.11, 1.48, 0.11)), trimMat);
    col.position.set(cx, 0.32 + 0.74, fZ + porchD - 0.1);
    g.add(col);
  }
  const pRoof = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(porchW + 0.28, 0.11, porchD + 0.22)), roofMat);
  pRoof.position.set(0, 1.84, fZ + porchD * 0.5);
  pRoof.rotation.x = 0.18;
  g.add(pRoof);

  // Front walkway path to sidewalk
  const walk = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.95, 2.2)), stoneMat);
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.025, fZ + porchD + 1.35);
  g.add(walk);

  // Framed front door with brass handle + small top glass lite + glowing porch lantern
  const dFrame = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.84, 1.38, 0.09)), trimMat);
  dFrame.position.set(0, 0.32 + 0.69, fZ + 0.02);
  const door = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.68, 1.28, 0.11)), doorMat);
  door.position.set(0, 0.32 + 0.64, fZ + 0.03);
  const knob = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.04, 8, 8)), brassMat);
  knob.position.set(0.22, 0.92, fZ + 0.1);
  const dLite = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.32, 0.26)), glassMat);
  dLite.position.set(0, 1.32, fZ + 0.09);
  const sconce = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.07, 8, 8)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a" })));
  sconce.position.set(0.56, 1.36, fZ + 0.12);
  g.add(dFrame, door, knob, dLite, sconce);

  // Detailed multi-pane windows with shutters, mullions, sills & flower boxes!
  const addWindow = (wx: number, wy: number, ww: number, wh: number, flowerBox: boolean) => {
    const wf = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(ww + 0.12, wh + 0.12, 0.08)), trimMat);
    wf.position.set(wx, wy, fZ + 0.02);
    const pane = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(ww, wh)), glassMat);
    pane.position.set(wx, wy, fZ + 0.068);
    const mV = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.04, wh, 0.03)), trimMat);
    mV.position.set(wx, wy, fZ + 0.072);
    const mH = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(ww, 0.04, 0.03)), trimMat);
    mH.position.set(wx, wy, fZ + 0.072);
    const sill = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(ww + 0.2, 0.07, 0.18)), trimMat);
    sill.position.set(wx, wy - wh * 0.5 - 0.06, fZ + 0.06);
    g.add(wf, pane, mV, mH, sill);
    for (const s of [-1, 1] as const) {
      const sh = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.18, wh + 0.06, 0.05)), shutterMat);
      sh.position.set(wx + s * (ww * 0.5 + 0.16), wy, fZ + 0.04);
      g.add(sh);
    }
    if (flowerBox) {
      const box = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(ww + 0.1, 0.16, 0.18)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.8 })));
      box.position.set(wx, wy - wh * 0.5 - 0.16, fZ + 0.14);
      const bush = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(ww, 0.1, 0.12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#15803d", roughness: 0.9 })));
      bush.position.set(wx, wy - wh * 0.5 - 0.06, fZ + 0.14);
      g.add(box, bush);
    }
  };

  addWindow(-hw * 0.31, 1.32, 0.62, 0.72, true);
  addWindow(hw * 0.31, 1.32, 0.62, 0.72, true);
  if (isTwoStory) {
    addWindow(-hw * 0.31, 2.55, 0.58, 0.64, false);
    addWindow(0, 2.55, 0.58, 0.64, false);
    addWindow(hw * 0.31, 2.55, 0.58, 0.64, false);
  } else {
    // Gable attic round accent window
    const attic = new THREE.Mesh(t.trackGeo(new THREE.CircleGeometry(0.24, 16)), glassMat);
    attic.position.set(0, 0.34 + hh + roofH * 0.44, fZ + 0.02);
    const aRim = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.25, 0.04, 8, 16)), trimMat);
    aRim.position.set(0, 0.34 + hh + roofH * 0.44, fZ + 0.03);
    g.add(attic, aRim);
  }

  g.position.set(x, 0, z);
  parent.add(g);
}

function addBush(parent: THREE.Object3D, x: number, z: number, flowers: boolean, t: StageTracker) {
  const g = new THREE.Group();
  const matLeaf = t.trackMat(new THREE.MeshStandardMaterial({ color: "#15803d", roughness: 0.88 }));
  const b1 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.42, 10, 8)), matLeaf);
  b1.position.y = 0.28;
  const b2 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.32, 10, 8)), matLeaf);
  b2.position.set(0.32, 0.22, 0.12);
  g.add(b1, b2);
  if (flowers) {
    const fCols = ["#f43f5e", "#facc15", "#ec4899"];
    for (let i = 0; i < 4; i++) {
      const fl = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.06, 6, 6)), t.trackMat(new THREE.MeshStandardMaterial({ color: fCols[i % fCols.length], roughness: 0.5 })));
      fl.position.set(-0.18 + i * 0.16, 0.48 + (i % 2) * 0.08, 0.22);
      g.add(fl);
    }
  }
  g.position.set(x, 0, z);
  parent.add(g);
}

function addStreetLamp(parent: THREE.Object3D, x: number, z: number, night: boolean, t: StageTracker) {
  const g = new THREE.Group();
  const poleMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.35, metalness: 0.82 }));
  const pole = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 4.5, 10)), poleMat);
  pole.position.y = 2.25;
  const base = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.4, 10)), poleMat);
  base.position.y = 0.2;
  const arm = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.95, 0.08, 0.08)), poleMat);
  arm.position.set(0.4, 4.42, 0);
  const bulb = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.2, 12, 12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#fef08a", emissive: new THREE.Color("#fde047"), emissiveIntensity: night ? 2.4 : 0.35 })));
  bulb.position.set(0.82, 4.26, 0);
  g.add(pole, base, arm, bulb);
  g.position.set(x, 0, z);
  parent.add(g);
  if (night) {
    const pt = new THREE.PointLight("#fde68a", 12, 12, 2);
    pt.position.set(x + 0.82, 4.0, z);
    parent.add(pt);
  }
}

function addTrafficLight(parent: THREE.Object3D, x: number, z: number, t: StageTracker) {
  const poleMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.35, metalness: 0.8 }));
  const g = new THREE.Group();
  const pole = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 3.9, 8)), poleMat);
  pole.position.y = 1.95;
  const box = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.32, 0.86, 0.28, 2, 0.03)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.45 })));
  box.position.y = 3.55;
  const red = t.trackMat(new THREE.MeshBasicMaterial({ color: "#ef4444" }));
  const yellow = t.trackMat(new THREE.MeshBasicMaterial({ color: "#422006" }));
  const green = t.trackMat(new THREE.MeshBasicMaterial({ color: "#052e16" }));
  const r = new THREE.Mesh(t.trackGeo(new THREE.CircleGeometry(0.085, 12)), red);
  r.position.set(0, 3.8, 0.145);
  const y = new THREE.Mesh(t.trackGeo(new THREE.CircleGeometry(0.085, 12)), yellow);
  y.position.set(0, 3.55, 0.145);
  const gr = new THREE.Mesh(t.trackGeo(new THREE.CircleGeometry(0.085, 12)), green);
  gr.position.set(0, 3.3, 0.145);
  g.add(pole, box, r, y, gr);
  g.position.set(x, 0, z);
  parent.add(g);
  return { red, yellow, green };
}

function addBench(parent: THREE.Object3D, x: number, z: number, t: StageTracker) {
  const g = new THREE.Group();
  const woodMaps = makeWoodPlankPBR("#8b5a2b", 2, 1);
  t.trackTex(woodMaps.map);
  t.trackTex(woodMaps.bumpMap);
  const wood = t.trackMat(new THREE.MeshStandardMaterial({ map: woodMaps.map, bumpMap: woodMaps.bumpMap, bumpScale: 0.02, roughness: 0.72 }));
  const metal = t.trackMat(new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.38, metalness: 0.82 }));
  const seat = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.5, 0.14, 0.72, 2, 0.02)), wood);
  seat.position.y = 0.62;
  const back = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.5, 0.7, 0.12, 2, 0.02)), wood);
  back.position.set(0, 1.05, -0.32);
  back.rotation.x = -0.14;
  for (const lx of [-1.05, 1.05]) {
    const leg = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.12, 0.62, 0.68)), metal);
    leg.position.set(lx, 0.31, 0);
    g.add(leg);
  }
  g.add(seat, back);
  g.position.set(x, 0, z);
  parent.add(g);
}

function addPottedPlant(parent: THREE.Object3D, x: number, z: number, scale: number, t: StageTracker) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.24, 0.17, 0.42, 12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#b45309", roughness: 0.75 })));
  pot.position.y = 0.21;
  const soil = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#3f2e21", roughness: 0.95 })));
  soil.position.y = 0.41;
  g.add(pot, soil);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.13, 0.56, 6)), t.trackMat(new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? "#16a34a" : "#15803d", roughness: 0.7 })));
    leaf.position.set(Math.cos(a) * 0.14, 0.68, Math.sin(a) * 0.14);
    leaf.rotation.z = -Math.cos(a) * 0.45;
    leaf.rotation.x = Math.sin(a) * 0.45;
    g.add(leaf);
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
}

function addDetailedCar(colorHex: string, isTaxi: boolean, t: StageTracker): THREE.Group {
  const g = new THREE.Group();
  const paint = t.trackMat(new THREE.MeshPhysicalMaterial({ color: isTaxi ? "#facc15" : colorHex, roughness: 0.2, metalness: 0.55, clearcoat: 0.9, clearcoatRoughness: 0.12 }));
  const glass = t.trackMat(new THREE.MeshPhysicalMaterial({ color: "#0f172a", roughness: 0.08, metalness: 0.85, clearcoat: 1 }));
  const tireMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.9 }));
  const rimMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.25, metalness: 0.92 }));
  const body = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.9, 0.62, 1.38, 2, 0.08)), paint);
  body.position.y = 0.58;
  body.castShadow = true;
  const cabin = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(1.55, 0.54, 1.24, 2, 0.08)), glass);
  cabin.position.set(-0.18, 1.12, 0);
  const roof = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(1.42, 0.08, 1.18, 2, 0.03)), paint);
  roof.position.set(-0.18, 1.39, 0);
  if (isTaxi) {
    const sign = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.24)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#fef08a", emissive: new THREE.Color("#facc15"), emissiveIntensity: 1.4 })));
    sign.position.set(-0.15, 1.5, 0);
    g.add(sign);
  }
  const hlMat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef9c3" }));
  const tlMat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#ef4444" }));
  for (const wz of [-0.42, 0.42]) {
    const hl = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.26)), hlMat);
    hl.position.set(1.45, 0.62, wz);
    const tl = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, 0.16, 0.26)), tlMat);
    tl.position.set(-1.45, 0.62, wz);
    g.add(hl, tl);
  }
  for (const [wx, wz] of [[-0.92, 0.7], [0.92, 0.7], [-0.92, -0.7], [0.92, -0.7]]) {
    const wheel = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16)), tireMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.32, wz);
    const hub = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 12)), rimMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.32, wz);
    g.add(wheel, hub);
  }
  g.add(body, cabin, roof);
  return g;
}

function addSkyWindow(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, night: boolean, isSunset: boolean, t: StageTracker) {
  const g = new THREE.Group();
  const skyTex = t.trackTex(
    makeSkyTexture(
      night ? "#091124" : isSunset ? "#6d28d9" : "#2563eb",
      night ? "#1e3a8a" : isSunset ? "#f43f5e" : "#60a5fa",
      night ? "#3b82f6" : isSunset ? "#fde68a" : "#dbeafe",
      night
    )
  );
  const pane = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(w, h)), t.trackMat(new THREE.MeshBasicMaterial({ map: skyTex })));
  g.add(pane);
  // Distant building silhouettes inside window view!
  for (let i = 0; i < 4; i++) {
    const bh = 0.4 + (i % 3) * 0.35;
    const sil = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(w * 0.22, bh)), t.trackMat(new THREE.MeshBasicMaterial({ color: night ? "#020617" : "#334155" })));
    sil.position.set(-w * 0.34 + i * (w * 0.23), -h * 0.5 + bh * 0.5, 0.01);
    g.add(sil);
  }
  const frameMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.45 }));
  const top = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(w + 0.22, 0.14, 0.18)), frameMat);
  top.position.y = h / 2 + 0.04;
  const bot = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(w + 0.3, 0.14, 0.28)), frameMat);
  bot.position.y = -h / 2 - 0.04;
  const mulV = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, h, 0.1)), frameMat);
  mulV.position.z = 0.03;
  const mulH = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(w, 0.08, 0.1)), frameMat);
  mulH.position.z = 0.03;
  const curtainMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.9 }));
  for (const s of [-1, 1] as const) {
    const side = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.14, h + 0.12, 0.18)), frameMat);
    side.position.x = s * (w / 2 + 0.05);
    const drape = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.45, h + 0.5, 0.16, 2, 0.06)), curtainMat);
    drape.position.set(s * (w / 2 + 0.26), -0.1, 0.12);
    g.add(side, drape);
  }
  g.add(top, bot, mulV, mulH);
  g.position.set(x, y, z);
  parent.add(g);
}

function addBookshelf(parent: THREE.Object3D, x: number, z: number, t: StageTracker) {
  const g = new THREE.Group();
  const woodMaps = makeWoodPlankPBR("#5c3a21", 2, 2);
  t.trackTex(woodMaps.map);
  t.trackTex(woodMaps.bumpMap);
  const wood = t.trackMat(new THREE.MeshStandardMaterial({ map: woodMaps.map, bumpMap: woodMaps.bumpMap, bumpScale: 0.02, roughness: 0.6 }));
  const back = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.5, 2.8, 0.12)), wood);
  back.position.set(0, 1.4, -0.18);
  const sL = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.1, 2.8, 0.45)), wood);
  sL.position.set(-0.72, 1.4, 0);
  const sR = sL.clone();
  sR.position.x = 0.72;
  g.add(back, sL, sR);
  const bookCols = ["#ef4444", "#3b82f6", "#facc15", "#10b981", "#a855f7", "#f97316", "#ec4899"];
  for (let row = 0; row < 4; row++) {
    const sy = 0.42 + row * 0.68;
    const shelf = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.42, 0.08, 0.44)), wood);
    shelf.position.y = sy;
    g.add(shelf);
    for (let b = 0; b < 6; b++) {
      const bh = 0.34 + ((b + row) % 3) * 0.09;
      const book = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.14, bh, 0.28)), t.trackMat(new THREE.MeshStandardMaterial({ color: bookCols[(row * 5 + b) % bookCols.length], roughness: 0.65 })));
      book.position.set(-0.5 + b * 0.19, sy + 0.04 + bh / 2, 0.02);
      book.rotation.z = b === 5 && row % 2 === 0 ? 0.22 : 0;
      g.add(book);
    }
  }
  g.position.set(x, 0, z);
  parent.add(g);
}

function addDeskSetup(parent: THREE.Object3D, x: number, z: number, accentHex: string, t: StageTracker) {
  const g = new THREE.Group();
  const wood = t.trackMat(new THREE.MeshStandardMaterial({ color: "#6b4226", roughness: 0.52 }));
  const metal = t.trackMat(new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.32, metalness: 0.8 }));
  const top = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.1, 0.1, 0.9, 2, 0.02)), wood);
  top.position.y = 1.05;
  top.castShadow = true;
  for (const lx of [-0.92, 0.92]) {
    const leg = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, 1.05, 0.78)), metal);
    leg.position.set(lx, 0.525, 0);
    g.add(leg);
  }
  // Dual glowing monitors!
  for (const [mx, rot, v] of [[-0.44, 0.16, 0], [0.44, -0.16, 1]]) {
    const stand = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.08, 0.28, 0.08)), metal);
    stand.position.set(mx, 1.22, -0.18);
    const frame = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.78, 0.48, 0.05, 2, 0.01)), metal);
    frame.position.set(mx, 1.48, -0.18);
    frame.rotation.y = rot;
    const scr = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.72, 0.42)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeScreenTexture(accentHex, v)) })));
    scr.position.set(mx, 1.48, -0.152);
    scr.rotation.y = rot;
    g.add(stand, frame, scr);
  }
  const kb = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.58, 0.035, 0.2)), metal);
  kb.position.set(0, 1.12, 0.18);
  const lamp = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.14, 0.2, 12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#fef08a", emissive: new THREE.Color("#fde047"), emissiveIntensity: 1.5 })));
  lamp.position.set(-0.82, 1.46, -0.18);
  const lStem = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.4, 8)), metal);
  lStem.position.set(-0.82, 1.26, -0.18);
  g.add(top, kb, lamp, lStem);
  g.position.set(x, 0, z);
  parent.add(g);
}

function addSofa(parent: THREE.Object3D, x: number, z: number, colorHex: string, t: StageTracker) {
  const g = new THREE.Group();
  const fabric = t.trackMat(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.92 }));
  const pillowMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f59e0b", roughness: 0.88 }));
  const base = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.4, 0.48, 0.96, 2, 0.08)), fabric);
  base.position.y = 0.34;
  base.castShadow = true;
  const back = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(2.4, 0.78, 0.26, 2, 0.08)), fabric);
  back.position.set(0, 0.78, -0.36);
  const armL = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.24, 0.56, 0.96, 2, 0.06)), fabric);
  armL.position.set(-1.12, 0.62, 0);
  const armR = armL.clone();
  armR.position.x = 1.12;
  const pilL = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.36, 0.34, 0.14, 2, 0.05)), pillowMat);
  pilL.position.set(-0.78, 0.76, -0.12);
  pilL.rotation.z = 0.16;
  const pilR = pilL.clone();
  pilR.position.x = 0.78;
  pilR.rotation.z = -0.16;
  g.add(base, back, armL, armR, pilL, pilR);
  g.position.set(x, 0, z);
  parent.add(g);
}

function addBird(parent: THREE.Object3D, t: StageTracker) {
  const g = new THREE.Group();
  const mat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#0f172a", side: THREE.DoubleSide }));
  const wingL = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.36, 0.03, 0.12)), mat);
  wingL.position.x = -0.18;
  const wingR = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.36, 0.03, 0.12)), mat);
  wingR.position.x = 0.18;
  g.add(wingL, wingR);
  parent.add(g);
  return { group: g, wingL, wingR };
}

function makePixelSpriteTexture(rows: string[], palette: Record<string, string>): THREE.CanvasTexture {
  const h = rows.length;
  const w = rows[0]?.length || 1;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const col = palette[ch];
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const PIXEL_HEART = [
  "..oo...oo..",
  ".oHHo.oPPo.",
  "oHWWPoPPPPo",
  "oHWWPPPPPPo",
  "oPPPPPPPDDo",
  ".oPPPPPPDo.",
  "..oPPPPDo..",
  "...oPPDo...",
  "....oDo....",
  ".....o.....",
];

const PIXEL_COIN = [
  "...oooooo...",
  "..oYYYYYYo..",
  ".oYWWLLGGYo.",
  "oYWLGGDDGGYo",
  "oYYLGGSSGGYo",
  "oYYLGGGGGGYo",
  "oYYLGGSSGGYo",
  "oYYLGGDDGGYo",
  ".oYGDDDDGYo.",
  "..oYYYYYYo..",
  "...oooooo...",
];

const PIXEL_SPARKLE = [
  ".....W.....",
  ".....Y.....",
  ".....Y.....",
  "....YWY....",
  "...YWWWY...",
  "WYYWWWWWYWW",
  "...YWWWY...",
  "....YWY....",
  ".....Y.....",
  ".....Y.....",
  ".....W.....",
];

const PIXEL_SNOWFLAKE = [
  ".....W.....",
  "..C..W..C..",
  "...C.W.C...",
  ".C..CWC..C.",
  "..C.WWW.C..",
  "WWWWWWWWWWW",
  "..C.WWW.C..",
  ".C..CWC..C.",
  "...C.W.C...",
  "..C..W..C..",
  ".....W.....",
];

const PIXEL_STEAM = [
  "...WWWW...",
  "..WWWWWW..",
  ".WWWGGWWW.",
  "WWWWWWWWWW",
  "WWGGGGGGWW",
  ".WWWWWWWW.",
  "..GGGGGG..",
];

function buildParticles(effect: SceneEffect, t: StageTracker): ParticleSystemRig | null {
  if (effect === "none") return null;
  const count =
    effect === "rain"
      ? 210
      : effect === "snow"
      ? 110
      : effect === "confetti"
      ? 130
      : effect === "coins"
      ? 68
      : effect === "hearts"
      ? 56
      : 72;

  let geo: THREE.BufferGeometry;
  let mat: THREE.Material;

  if (effect === "rain") {
    geo = t.trackGeo(new THREE.BoxGeometry(0.055, 0.72, 0.055));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#7dd3fc", transparent: true, opacity: 0.85 }));
  } else if (effect === "snow") {
    const tex = t.trackTex(makePixelSpriteTexture(PIXEL_SNOWFLAKE, { W: "#ffffff", C: "#bae6fd" }));
    geo = t.trackGeo(new THREE.PlaneGeometry(0.36, 0.36));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  } else if (effect === "confetti") {
    geo = t.trackGeo(new THREE.BoxGeometry(0.24, 0.24, 0.05));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  } else if (effect === "coins") {
    const tex = t.trackTex(
      makePixelSpriteTexture(PIXEL_COIN, {
        o: "#78350f",
        Y: "#facc15",
        L: "#fde047",
        W: "#fefce8",
        G: "#eab308",
        D: "#ca8a04",
        S: "#fef08a",
      })
    );
    geo = t.trackGeo(new THREE.PlaneGeometry(0.54, 0.54));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  } else if (effect === "hearts") {
    const tex = t.trackTex(
      makePixelSpriteTexture(PIXEL_HEART, {
        o: "#881337",
        P: "#fb7185",
        H: "#fda4af",
        W: "#ffffff",
        D: "#e11d48",
      })
    );
    geo = t.trackGeo(new THREE.PlaneGeometry(0.52, 0.52));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  } else if (effect === "steam") {
    const tex = t.trackTex(makePixelSpriteTexture(PIXEL_STEAM, { W: "#f8fafc", G: "#cbd5e1" }));
    geo = t.trackGeo(new THREE.PlaneGeometry(0.62, 0.46));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8, alphaTest: 0.35, side: THREE.DoubleSide }));
  } else if (effect === "speed-lines") {
    geo = t.trackGeo(new THREE.BoxGeometry(0.11, 0.11, 2.2));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a", transparent: true, opacity: 0.82 }));
  } else {
    const tex = t.trackTex(makePixelSpriteTexture(PIXEL_SPARKLE, { W: "#ffffff", Y: "#facc15" }));
    geo = t.trackGeo(new THREE.PlaneGeometry(0.46, 0.46));
    mat = t.trackMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  }

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  const palette = ["#f43f5e", "#facc15", "#38bdf8", "#22c55e", "#a855f7", "#fb923c"];
  const seeds = new Float32Array(count * 6);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    // Keep speed-lines near frame edges so they frame characters cleanly
    const rawX = (((i * 73) % 100) / 100 - 0.5) * 14;
    seeds[i * 6 + 0] = effect === "speed-lines" ? (rawX < 0 ? Math.min(-2.1, rawX) : Math.max(2.1, rawX)) : rawX;
    seeds[i * 6 + 1] = (((i * 41) % 100) / 100) * 9;
    seeds[i * 6 + 2] = (((i * 59) % 100) / 100 - 0.5) * 8.5;
    seeds[i * 6 + 3] = 0.72 + ((i * 19) % 10) * 0.1;
    seeds[i * 6 + 4] = i * 0.87;
    seeds[i * 6 + 5] = (i % 2 === 0 ? 1 : -1) * (1.4 + (i % 4) * 0.75);
    if (effect === "confetti") {
      c.set(palette[i % palette.length]);
      mesh.setColorAt(i, c);
    } else if (effect === "rain") {
      c.set(i % 4 === 0 ? "#e0f2fe" : "#38bdf8");
      mesh.setColorAt(i, c);
    } else if (effect === "speed-lines") {
      c.set(i % 3 === 0 ? "#ffffff" : i % 3 === 1 ? "#fde047" : "#38bdf8");
      mesh.setColorAt(i, c);
    }
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { kind: effect, mesh, seeds, count, boundsH: 9 };
}

// ---------------------------------------------------------------------------
// Packed, Cinematic, Real-World-Inspired 3D Stage Builder
// ---------------------------------------------------------------------------

function buildStage(spec: AnimatedSceneSpec, accentHex: string, envMap: THREE.Texture, maxAniso: number, signature: string): ActiveStage {
  const t = createStageTracker(maxAniso);
  const scene = new THREE.Scene();
  scene.environment = envMap;

  const isBlocky = (spec.visualStyle || "cartoon") === "blocky";
  const bg: SceneBackground = spec.background || "small-town";
  const timeOfDay = spec.timeOfDay || "day";
  const isNight = timeOfDay === "night" || bg === "city-street-rain" || bg === "snow-night" || bg === "stage-spotlight";
  const isSunset = timeOfDay === "sunset" || bg === "rooftop-sunset";
  const isIndoor = bg === "bedroom-desk" || bg === "office-work" || bg === "cafe-shop" || bg === "kitchen-warm" || bg === "gym-training" || bg === "school-hall";

  let skyTop = "#1d4ed8";
  let skyMid = "#60a5fa";
  let skyBot = "#dbeafe";
  let fogHex = "#c7ddfa";
  if (isNight) {
    skyTop = "#050914";
    skyMid = "#0f1c3d";
    skyBot = "#1e325c";
    fogHex = "#162447";
  } else if (isSunset) {
    skyTop = "#4c1d95";
    skyMid = "#e11d48";
    skyBot = "#fdba74";
    fogHex = "#eb9a74";
  }

  scene.background = t.trackTex(makeSkyTexture(skyTop, skyMid, skyBot, isNight));
  if (!isIndoor && bg !== "stage-spotlight") {
    scene.fog = new THREE.FogExp2(fogHex, isNight ? 0.022 : 0.013);
  }

  const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 100);
  camera.position.set(0, 2.05, 5.4);

  // Cinematic 3-point warm/cool film lighting rig + tracking speaker spotlight
  scene.add(new THREE.HemisphereLight(isNight ? "#60a5fa" : isSunset ? "#fed7aa" : "#eef6ff", isNight ? "#1e1b4b" : "#5c4028", isNight ? 0.58 : 0.8));

  const keyLight = new THREE.DirectionalLight(isNight ? "#dbeafe" : isSunset ? "#ffd199" : "#fff7e8", isNight ? 1.4 : 2.0);
  keyLight.position.set(5.2, 8.8, 6.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(isSunset ? "#fb7185" : isNight ? "#38bdf8" : "#c7d2fe", isNight ? 1.25 : 0.92);
  rimLight.position.set(-4.5, 5.2, -5.5);
  scene.add(rimLight);

  // Soft warm front-bounce fill light lifts shadow detail on faces, siding & clothing without flattening depth
  const fillLight = new THREE.DirectionalLight(isNight ? "#60a5fa" : "#ffeed6", isNight ? 0.36 : 0.58);
  fillLight.position.set(-4.2, 2.4, 6.2);
  fillLight.castShadow = false;
  scene.add(fillLight);

  const speakerLight = new THREE.SpotLight("#fff6df", isNight ? 18 : 13, 15, Math.PI / 5.4, 0.72, 1.3);
  speakerLight.position.set(0, 4.9, 3.1);
  speakerLight.castShadow = false;
  scene.add(speakerLight);
  scene.add(speakerLight.target);

  const movingCars: ActiveStage["movingCars"] = [];
  const spotlights: ActiveStage["spotlights"] = [];
  const swayingTrees: ActiveStage["swayingTrees"] = [];
  const driftingClouds: ActiveStage["driftingClouds"] = [];
  const flyingBirds: ActiveStage["flyingBirds"] = [];
  const eqBars: THREE.Mesh[] = [];
  const clockHands: ActiveStage["clockHands"] = {};
  const trafficLights: ActiveStage["trafficLights"] = [];
  let crowdMesh: ActiveStage["crowdMesh"] = null;
  let swingingBag: THREE.Group | null = null;

  // Sky orb + soft atmospheric halo + layered horizon silhouettes + drifting clouds + birds for outdoor scenes
  if (!isIndoor && bg !== "stage-spotlight") {
    const orbX = isNight ? 3.8 : -3.2;
    const orbY = isSunset ? 5.2 : 8.2;
    const orbZ = -18.5;
    const orb = new THREE.Mesh(
      t.trackGeo(new THREE.SphereGeometry(isNight ? 0.78 : isSunset ? 1.85 : 1.15, 20, 20)),
      t.trackMat(new THREE.MeshBasicMaterial({ color: isNight ? "#e0e7ff" : isSunset ? "#fde68a" : "#fef08a" }))
    );
    orb.position.set(orbX, orbY, orbZ);
    scene.add(orb);

    // Radial atmospheric glow halo behind the sun/moon
    const haloCanvas = document.createElement("canvas");
    haloCanvas.width = 256;
    haloCanvas.height = 256;
    const hctx = haloCanvas.getContext("2d");
    if (hctx) {
      const g = hctx.createRadialGradient(128, 128, 12, 128, 128, 126);
      if (isNight) {
        g.addColorStop(0, "rgba(191,219,254,0.68)");
        g.addColorStop(0.38, "rgba(96,165,250,0.22)");
        g.addColorStop(1, "rgba(30,58,138,0)");
      } else if (isSunset) {
        g.addColorStop(0, "rgba(254,240,138,0.86)");
        g.addColorStop(0.35, "rgba(251,146,60,0.34)");
        g.addColorStop(1, "rgba(225,29,72,0)");
      } else {
        g.addColorStop(0, "rgba(255,251,235,0.82)");
        g.addColorStop(0.35, "rgba(253,224,71,0.24)");
        g.addColorStop(1, "rgba(96,165,250,0)");
      }
      hctx.fillStyle = g;
      hctx.fillRect(0, 0, 256, 256);
    }
    const haloTex = t.trackTex(new THREE.CanvasTexture(haloCanvas));
    haloTex.colorSpace = THREE.SRGBColorSpace;
    const haloSprite = new THREE.Sprite(
      t.trackMat(
        new THREE.SpriteMaterial({
          map: haloTex,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );
    haloSprite.position.set(orbX, orbY, orbZ + 0.35);
    const haloSize = isSunset ? 13.5 : isNight ? 6.8 : 9.2;
    haloSprite.scale.set(haloSize, haloSize, 1);
    scene.add(haloSprite);

    // Distant layered atmospheric hills / skyline silhouettes so the horizon never ends abruptly
    const farRidgeMat = t.trackMat(
      new THREE.MeshBasicMaterial({
        color: isNight ? "#0b1530" : isSunset ? "#7c2d5e" : "#8fb3e8",
        transparent: true,
        opacity: 0.72,
      })
    );
    const midRidgeMat = t.trackMat(
      new THREE.MeshBasicMaterial({
        color: isNight ? "#122146" : isSunset ? "#9f3a5b" : "#6b95d2",
        transparent: true,
        opacity: 0.8,
      })
    );
    const isCityHorizon = bg === "city-street-rain" || bg === "city-street-day" || bg === "car-road" || bg === "rooftop-sunset";
    for (let i = -8; i <= 8; i++) {
      if (isCityHorizon) {
        const bw = 2.6 + (Math.abs(i * 7) % 3) * 0.9;
        const bh = 4.8 + ((Math.abs(i * 5) + 2) % 5) * 2.1;
        const farTower = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(bw, bh, 1.5)), farRidgeMat);
        farTower.position.set(i * 3.1, bh * 0.5 - 0.3, -27.5);
        scene.add(farTower);
      } else {
        const r = 4.8 + (Math.abs(i * 3) % 4) * 1.4;
        const farHill = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(r, 14, 10)), farRidgeMat);
        farHill.scale.set(1.35, 0.72 + (Math.abs(i) % 3) * 0.14, 0.48);
        farHill.position.set(i * 4.2, -0.8, -28.0);
        scene.add(farHill);

        const mr = 3.4 + (Math.abs(i * 5) % 3) * 1.1;
        const midHill = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(mr, 12, 10)), midRidgeMat);
        midHill.scale.set(1.5, 0.56 + (Math.abs(i + 1) % 3) * 0.12, 0.45);
        midHill.position.set(i * 3.9 + 1.6, -0.9, -23.5);
        scene.add(midHill);
      }
    }

    const cloudMat = t.trackMat(new THREE.MeshStandardMaterial({ color: isNight ? "#334155" : isSunset ? "#fed7aa" : "#ffffff", roughness: 0.94 }));
    for (let i = 0; i < 6; i++) {
      const cg = new THREE.Group();
      cg.add(new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.82, 10, 8)), cloudMat));
      const p2 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.62, 10, 8)), cloudMat);
      p2.position.set(0.7, 0.14, 0);
      const p3 = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.58, 10, 8)), cloudMat);
      p3.position.set(-0.7, -0.05, 0);
      cg.add(p2, p3);
      const bx = -11 + i * 4.4;
      cg.position.set(bx, 6.4 + (i % 3) * 0.9, -15 - (i % 2) * 3.5);
      scene.add(cg);
      driftingClouds.push({ group: cg, speed: 0.25 + (i % 3) * 0.12, baseX: bx });
    }

    if (!isNight) {
      for (let i = 0; i < 4; i++) {
        const b = addBird(scene, t);
        flyingBirds.push({ ...b, speed: 0.45 + i * 0.08, radius: 4 + i * 1.1, y: 5.2 + (i % 2) * 1.1, phase: i * 1.6 });
      }
    }
  }

  const floorKind =
    bg === "stadium-field" ? "turf" : bg === "small-town" || bg === "park-bench" ? "grass" : bg === "snow-night" ? "snow" : bg === "cafe-shop" || bg === "kitchen-warm" || bg === "school-hall" ? "tile" : bg === "gym-training" ? "rubber" : bg === "rooftop-sunset" ? "concrete" : isIndoor ? "wood" : "road";
  const floorTex = t.trackTex(makeFloorTexture(floorKind));
  const floorMat = new THREE.MeshPhysicalMaterial({
    map: floorTex,
    roughness:
      bg === "city-street-rain" ? 0.14 : floorKind === "tile" ? 0.28 : floorKind === "wood" ? 0.36 : floorKind === "turf" || floorKind === "grass" ? 0.92 : 0.78,
    metalness: bg === "city-street-rain" ? 0.46 : floorKind === "tile" ? 0.08 : 0.04,
    clearcoat: bg === "city-street-rain" ? 0.72 : floorKind === "tile" ? 0.35 : floorKind === "wood" ? 0.28 : 0.0,
    clearcoatRoughness: bg === "city-street-rain" ? 0.12 : floorKind === "tile" ? 0.24 : 0.32,
  });
  const floor = new THREE.Mesh(
    t.trackGeo(new THREE.PlaneGeometry(66, 66)),
    t.trackMat(floorMat)
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  if (bg === "city-street-rain" || bg === "city-street-day" || bg === "car-road" || bg === "snow-night") {
    // Detailed Urban Street with sidewalk, curbs, crosswalk, shops, awnings, neon signs, bus stop, traffic light & multi-lane cars!
    const sw = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(36, 0.16, 4.6)), t.trackMat(new THREE.MeshStandardMaterial({ color: bg === "snow-night" ? "#e2e8f0" : "#64748b", roughness: 0.78 })));
    sw.position.set(0, 0.06, -0.5);
    sw.receiveShadow = true;
    scene.add(sw);
    // Zebra crosswalk stripes in foreground road
    const stripeMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.7 }));
    for (let s = -2; s <= 2; s++) {
      const zStripe = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.55, 2.2)), stripeMat);
      zStripe.rotation.x = -Math.PI / 2;
      zStripe.position.set(s * 1.1, 0.02, -3.5);
      scene.add(zStripe);
    }
    // Shopfront buildings with brick textures, awnings & glowing neon signs!
    const neonDefs = [
      { txt: "COFFEE", col: "#fb923c", bg: "#1c1917" },
      { txt: "PIZZA", col: "#f43f5e", bg: "#0f172a" },
      { txt: "OPEN 24H", col: "#34d399", bg: "#022c22" },
      { txt: "MARKET", col: "#38bdf8", bg: "#082f49" },
      { txt: "ARCADE", col: "#e879f9", bg: "#2e1065" },
    ];
    const bCols = isNight ? ["#1e293b", "#312e81", "#2c1d21", "#1e3a5f"] : ["#9a4c36", "#64748b", "#475569", "#7c5840"];
    for (let i = -3; i <= 3; i++) {
      const bw = 2.9;
      const bh = 6.2 + ((Math.abs(i * 3) + 1) % 3) * 2.4;
      const bldg = new THREE.Mesh(
        t.trackGeo(new THREE.BoxGeometry(bw, bh, 3.0)),
        t.trackMat(new THREE.MeshStandardMaterial({ map: t.trackTex(makeWindowFacadeTexture(bCols[Math.abs(i) % bCols.length], "#fde68a", isNight)), roughness: 0.55, metalness: 0.15 }))
      );
      bldg.position.set(i * 3.15, bh / 2, -7.2);
      scene.add(bldg);
      // Ground-floor awning + glowing storefront window
      const nd = neonDefs[Math.abs(i + 3) % neonDefs.length];
      // Architectural rooftop cornice ledge
      const cornice = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(bw + 0.24, 0.34, 3.24)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.7 })));
      cornice.position.set(i * 3.15, bh + 0.14, -7.2);
      scene.add(cornice);
      const awning = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(2.5, 0.2, 0.95)), t.trackMat(new THREE.MeshStandardMaterial({ map: t.trackTex(makeAwningTexture(nd.col)), roughness: 0.8 })));
      awning.position.set(i * 3.15, 2.25, -5.35);
      awning.rotation.x = 0.22;
      scene.add(awning);
      const shopWin = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(2.1, 1.5)), t.trackMat(new THREE.MeshBasicMaterial({ color: isNight ? "#fef08a" : "#bae6fd" })));
      shopWin.position.set(i * 3.15, 1.15, -5.68);
      scene.add(shopWin);
      if (i >= -2 && i <= 2) {
        const sign = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(1.8, 0.62)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeNeonSignTexture(nd.txt, nd.bg, nd.col)) })));
        sign.position.set(i * 3.15, 2.95, -5.62);
        scene.add(sign);
      }
    }
    // Street props: lamps, traffic light, bench, trash bin, hydrant, bus shelter, trees!
    addStreetLamp(scene, -2.85, -1.65, isNight, t);
    addStreetLamp(scene, 2.85, -1.65, isNight, t);
    trafficLights.push(addTrafficLight(scene, 3.1, -2.4, t));
    addBench(scene, -0.92, -0.1, t);
    const bin = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.22, 0.2, 0.68, 12)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.4, metalness: 0.7 })));
    bin.position.set(-2.35, 0.46, -0.4);
    const hydrant = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.56, 10)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.35, metalness: 0.3 })));
    hydrant.position.set(2.25, 0.4, -1.4);
    scene.add(bin, hydrant);
    swayingTrees.push({ group: addLushTree(scene, -4.1, -1.9, 0.92, bg === "snow-night", isBlocky, t), phase: 0 });
    swayingTrees.push({ group: addLushTree(scene, 4.1, -1.9, 0.95, bg === "snow-night", isBlocky, t), phase: 1.7 });

    // Multi-lane traffic moving in both directions + parked curb car
    const car1 = addDetailedCar("#ef4444", false, t);
    car1.position.set(-4, 0, -3.15);
    scene.add(car1);
    movingCars.push({ group: car1, dir: 1, speed: 3.6, range: 13, offset: 0, laneZ: -3.15 });
    const car2 = addDetailedCar("#facc15", true, t);
    car2.position.set(5, 0, -4.65);
    car2.rotation.y = Math.PI;
    scene.add(car2);
    movingCars.push({ group: car2, dir: -1, speed: 4.1, range: 13, offset: 4, laneZ: -4.65 });
    const parked = addDetailedCar("#2563eb", false, t);
    parked.position.set(-4.8, 0, -2.55);
    scene.add(parked);
  } else if (bg === "small-town" || bg === "park-bench") {
    const roadTex = t.trackTex(makeFloorTexture("road"));
    roadTex.repeat.set(6, 1);
    const road = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(46, 3.8)), t.trackMat(new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 })));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, -3.5);
    scene.add(road);

    // Concrete sidewalk & curb separating the street from the suburban front lawns!
    const curbMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.82 }));
    const sidewalk = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(46, 0.14, 1.15)), curbMat);
    sidewalk.position.set(0, 0.05, -5.85);
    sidewalk.receiveShadow = true;
    scene.add(sidewalk);

    // Picket fence with proper vertical posts, post caps & twin horizontal rails!
    const fenceMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.68 }));
    for (let x = -11; x <= 11; x += 0.48) {
      const p = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.11, 0.82, 0.05)), fenceMat);
      p.position.set(x, 0.48, -6.48);
      scene.add(p);
    }
    for (let x = -10.5; x <= 10.5; x += 3.5) {
      const post = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.18, 0.98, 0.18)), fenceMat);
      post.position.set(x, 0.56, -6.48);
      const cap = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.24)), fenceMat);
      cap.position.set(x, 1.07, -6.48);
      scene.add(post, cap);
    }
    for (const ry of [0.34, 0.72]) {
      const rail = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(22.5, 0.07, 0.07)), fenceMat);
      rail.position.set(0, ry, -6.48);
      scene.add(rail);
    }

    // Showcase-grade architectural suburban houses (gable roofs, clapboard siding, porches, shutters, flower boxes)!
    for (let i = -2; i <= 2; i++) {
      addDetailedHouse(scene, i * 5.4, -9.8, i + 2, isNight, t);
    }

    // Lush trees, flower bushes, lampposts, mailbox, bench & fountain!
    swayingTrees.push({ group: addLushTree(scene, -3.5, -2.0, 1.0, false, isBlocky, t), phase: 0.2 });
    swayingTrees.push({ group: addLushTree(scene, 3.6, -2.2, 1.08, false, isBlocky, t), phase: 1.7 });
    swayingTrees.push({ group: addLushTree(scene, -5.8, -5.2, 1.2, false, isBlocky, t), phase: 2.8 });
    swayingTrees.push({ group: addLushTree(scene, 5.9, -5.5, 1.15, false, isBlocky, t), phase: 0.9 });
    addBush(scene, -2.2, -1.65, true, t);
    addBush(scene, 2.3, -1.75, true, t);
    addBush(scene, -1.6, -5.4, true, t);
    addBush(scene, 1.7, -5.4, true, t);
    addStreetLamp(scene, -2.7, -1.8, isNight, t);
    addStreetLamp(scene, 2.8, -1.8, isNight, t);
    if (bg === "park-bench") addBench(scene, -0.92, -0.1, t);
    // Cute mailbox
    const mbPost = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.1, 0.9, 0.1)), fenceMat);
    mbPost.position.set(2.05, 0.45, -1.9);
    const mbBox = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.28, 0.22, 0.42, 2, 0.04)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#2563eb", roughness: 0.35 })));
    mbBox.position.set(2.05, 0.96, -1.9);
    scene.add(mbPost, mbBox);
    // Two moving cars
    const c1 = addDetailedCar("#facc15", true, t);
    c1.position.set(-4, 0, -2.9);
    scene.add(c1);
    movingCars.push({ group: c1, dir: 1, speed: 3.1, range: 13, offset: 1.5, laneZ: -2.9 });
    const c2 = addDetailedCar("#10b981", false, t);
    c2.position.set(6, 0, -4.2);
    c2.rotation.y = Math.PI;
    scene.add(c2);
    movingCars.push({ group: c2, dir: -1, speed: 3.5, range: 13, offset: 6, laneZ: -4.2 });
  } else if (bg === "stadium-field") {
    // 3D soccer goal with net bars + giant glowing Jumbotron + floodlight towers + 180 animated cheering crowd!
    const goalMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.3, metalness: 0.4 }));
    for (const gx of [-2.4, 2.4]) {
      const post = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 10)), goalMat);
      post.position.set(gx, 1.05, -4.6);
      scene.add(post);
    }
    const cross = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 4.9, 10)), goalMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 2.1, -4.6);
    const net = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(4.8, 2.05)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#e2e8f0", wireframe: true, transparent: true, opacity: 0.42 })));
    net.position.set(0, 1.05, -5.2);
    scene.add(cross, net);

    // Grandstand tiers + glowing LED ribbon board
    const stand = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(24, 4.2, 3.8)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.78 })));
    stand.position.set(0, 2.1, -9.2);
    const ribbon = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(18, 0.55, 0.2)), t.trackMat(new THREE.MeshBasicMaterial({ color: accentHex })));
    ribbon.position.set(0, 1.35, -7.2);
    const jumbotron = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(6.8, 2.55, 0.3)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeScoreboardTexture(accentHex)) })));
    jumbotron.position.set(0, 5.8, -8.5);
    scene.add(stand, ribbon, jumbotron);

    const crowdCount = 180;
    const crowd = new THREE.InstancedMesh(t.trackGeo(new THREE.CapsuleGeometry(0.14, 0.24, 4, 8)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7 })), crowdCount);
    const base = new Float32Array(crowdCount * 3);
    const cols = ["#ef4444", "#3b82f6", "#facc15", "#22c55e", "#f97316", "#ec4899", "#f8fafc"];
    const c = new THREE.Color();
    for (let i = 0; i < crowdCount; i++) {
      const cx = -10.5 + (i % 30) * 0.72;
      const cy = 2.0 + Math.floor(i / 30) * 0.56;
      const cz = -7.5 - Math.floor(i / 30) * 0.42;
      base[i * 3 + 0] = cx;
      base[i * 3 + 1] = cy;
      base[i * 3 + 2] = cz;
      _tmpDummy.position.set(cx, cy, cz);
      _tmpDummy.updateMatrix();
      crowd.setMatrixAt(i, _tmpDummy.matrix);
      c.set(cols[(i * 7) % cols.length]);
      crowd.setColorAt(i, c);
    }
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
    crowd.frustumCulled = false;
    scene.add(crowd);
    crowdMesh = { mesh: crowd, base, count: crowdCount };

    addStreetLamp(scene, -4.8, -5.8, true, t);
    addStreetLamp(scene, 4.8, -5.8, true, t);
  } else if (bg === "stage-spotlight") {
    // Concert Stage with glowing LED equalizer wall, truss rig, speaker stacks, velvet curtains & volumetric cones!
    const stageCyl = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(4.4, 4.7, 0.35, 36)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#0b1120", roughness: 0.16, metalness: 0.85 })));
    stageCyl.position.y = -0.16;
    const glowRing = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(4.4, 0.08, 12, 48)), t.trackMat(new THREE.MeshBasicMaterial({ color: accentHex })));
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.04;
    scene.add(stageCyl, glowRing);
    // Pulsing LED Equalizer backdrop
    const eqBack = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(8.5, 4.5, 0.25)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#090d16", roughness: 0.5 })));
    eqBack.position.set(0, 2.5, -4.2);
    scene.add(eqBack);
    for (let i = 0; i < 12; i++) {
      const bar = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.45, 1.0, 0.14)), t.trackMat(new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? accentHex : "#38bdf8" })));
      bar.position.set(-3.3 + i * 0.6, 1.2, -4.0);
      scene.add(bar);
      eqBars.push(bar);
    }
    // Speaker stacks + curtains
    const spMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#18181b", roughness: 0.65 }));
    for (const sx of [-3.9, 3.9]) {
      const spk = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.1, 2.2, 0.9)), spMat);
      spk.position.set(sx, 1.1, -2.5);
      const curt = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.6, 6.2, 0.4)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#7f1d1d", roughness: 0.95 })));
      curt.position.set(sx * 1.22, 3.1, -3.5);
      scene.add(spk, curt);
    }
    const truss = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(9.2, 0.24, 0.24)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#64748b", roughness: 0.3, metalness: 0.9 })));
    truss.position.set(0, 5.2, -1.8);
    scene.add(truss);
    for (const [lx, col, ang] of [[-2.6, accentHex, -1.1], [2.6, "#facc15", 1.1]] as const) {
      const sp = new THREE.SpotLight(col, 48, 22, Math.PI / 5, 0.6, 1.5);
      sp.position.set(lx, 5.1, -1.2);
      scene.add(sp, sp.target);
      const cone = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(1.4, 5.2, 18, 1, true)), t.trackMat(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })));
      cone.position.set(lx * 0.6, 2.7, -0.6);
      scene.add(cone);
      spotlights.push({ light: sp, cone, baseAngle: ang });
    }
  } else if (bg === "rooftop-sunset") {
    // Concrete rooftop parapet, wooden pergola with glowing Edison string lights & panoramic skyline!
    const wallMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#475569", roughness: 0.85 }));
    const parapet = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(16, 1.15, 0.4)), wallMat);
    parapet.position.set(0, 0.58, -3.2);
    const rail = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(16, 0.08, 0.08)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", metalness: 0.85, roughness: 0.3 })));
    rail.position.set(0, 1.55, -3.2);
    scene.add(parapet, rail);
    for (let i = -4; i <= 4; i++) {
      const bh = 5 + ((Math.abs(i * 5) + 2) % 5) * 2.1;
      const bldg = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(2.6, bh, 2.4)), t.trackMat(new THREE.MeshStandardMaterial({ map: t.trackTex(makeWindowFacadeTexture("#1e293b", "#fdba74", true)), roughness: 0.5 })));
      bldg.position.set(i * 2.8, bh / 2 - 2.0, -10.5 - (Math.abs(i) % 2) * 2.5);
      scene.add(bldg);
    }
    const postMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#5c3a21", roughness: 0.72 }));
    for (const px of [-2.8, 2.8]) {
      const post = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.18, 4.1, 0.18)), postMat);
      post.position.set(px, 2.05, -2.5);
      scene.add(post);
    }
    const beam = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(6.2, 0.16, 0.16)), postMat);
    beam.position.set(0, 4.05, -2.5);
    scene.add(beam);
    const bulbMat = t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a" }));
    for (let i = -4; i <= 4; i++) {
      const b = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.08, 8, 8)), bulbMat);
      b.position.set(i * 0.62, 3.88 - Math.cos(i * 0.35) * 0.12, -2.5);
      scene.add(b);
    }
    addPottedPlant(scene, -2.35, -2.1, 1.25, t);
    addPottedPlant(scene, 2.35, -2.1, 1.2, t);
    addBench(scene, -0.92, -1.9, t);
  } else {
    // PACKED REAL-LIFE INTERIORS (bedroom-desk, office-work, cafe-shop, kitchen-warm, gym-training, school-hall)
    const wallHex = bg === "cafe-shop" ? "#7c2d12" : bg === "kitchen-warm" ? "#f5e6c8" : bg === "gym-training" ? "#334155" : bg === "office-work" ? "#cbd5e1" : bg === "school-hall" ? "#e2e8f0" : "#dbeafe";
    const wallMaps = bg === "cafe-shop" ? makeBrickPBR("#7f2f24", 4, 2) : makePlasterWallPBR(wallHex);
    t.trackTex(wallMaps.map);
    t.trackTex(wallMaps.bumpMap);
    const wallMat = t.trackMat(new THREE.MeshStandardMaterial({ map: wallMaps.map, bumpMap: wallMaps.bumpMap, bumpScale: 0.02, roughness: 0.78 }));
    const backWall = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(14, 5.4, 0.4)), wallMat);
    backWall.position.set(0, 2.7, -4.4);
    backWall.receiveShadow = true;
    const rightWall = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.4, 5.4, 10)), wallMat);
    rightWall.position.set(4.1, 2.7, -0.4);
    const leftWall = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.4, 5.4, 10)), wallMat);
    leftWall.position.set(-4.1, 2.7, -0.4);
    const ceilMaps = makeWoodPlankPBR("#5c3a21", 4, 3);
    t.trackTex(ceilMaps.map);
    t.trackTex(ceilMaps.bumpMap);
    const ceiling = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(14, 0.35, 10)), t.trackMat(new THREE.MeshStandardMaterial({ map: ceilMaps.map, bumpMap: ceilMaps.bumpMap, bumpScale: 0.02, roughness: 0.6 })));
    ceiling.position.set(0, 4.95, -0.8);
    // White baseboard trim along bottom of back wall
    const baseTrim = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(14, 0.24, 0.46)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.5 })));
    baseTrim.position.set(0, 0.12, -4.35);
    scene.add(backWall, rightWall, leftWall, ceiling, baseTrim);

    // Warm area rug anchoring characters!
    const rug = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(4.8, 3.0)), t.trackMat(new THREE.MeshStandardMaterial({ map: t.trackTex(makeRugTexture(accentHex)), roughness: 0.96 })));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.018, -0.2);
    scene.add(rug);

    // Wall clock with animated hands!
    const clockFace = new THREE.Mesh(t.trackGeo(new THREE.CircleGeometry(0.42, 24)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeClockTexture()) })));
    clockFace.position.set(2.55, 3.35, -4.16);
    const cRim = new THREE.Mesh(t.trackGeo(new THREE.TorusGeometry(0.44, 0.04, 8, 24)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.35, metalness: 0.7 })));
    cRim.position.set(2.55, 3.35, -4.16);
    const hHand = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.035, 0.22, 0.02)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#0f172a" })));
    hHand.position.set(2.55, 3.35, -4.14);
    const mHand = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.024, 0.3, 0.02)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#dc2626" })));
    mHand.position.set(2.55, 3.35, -4.13);
    scene.add(clockFace, cRim, hHand, mHand);
    clockHands.hour = hHand;
    clockHands.minute = mHand;

    // Warm overhead pendant light
    const cord = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 8)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#111827" })));
    cord.position.set(0, 4.42, -1.6);
    const shade = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(0.42, 0.28, 16)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.35, metalness: 0.65 })));
    shade.position.set(0, 3.92, -1.6);
    const bulb = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.11, 10, 10)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a" })));
    bulb.position.set(0, 3.82, -1.6);
    scene.add(cord, shade, bulb);
    const pLight = new THREE.PointLight("#ffedd5", 10, 12, 2);
    pLight.position.set(0, 3.6, -1.2);
    scene.add(pLight);

    if (bg === "cafe-shop") {
      // Espresso bar, display case, neon menu sign, Edison bulbs & bistro plants!
      const bar = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(5.6, 1.15, 0.95)), t.trackMat(new THREE.MeshStandardMaterial({ map: ceilMaps.map, roughness: 0.5 })));
      bar.position.set(0, 0.58, -3.2);
      const esp = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(0.9, 0.55, 0.5, 2, 0.04)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", metalness: 0.92, roughness: 0.18 })));
      esp.position.set(-1.3, 1.44, -3.2);
      const pastryCase = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.4, 0.52, 0.65)), t.trackMat(new THREE.MeshPhysicalMaterial({ color: "#e0f2fe", roughness: 0.08, transparent: true, opacity: 0.42 })));
      pastryCase.position.set(1.1, 1.42, -3.2);
      const menu = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(2.4, 0.92)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeNeonSignTexture("MENU", "#0f172a", "#fde047")) })));
      menu.position.set(0, 2.95, -4.16);
      scene.add(bar, esp, pastryCase, menu);
      for (let i = -3; i <= 3; i++) {
        const eb = new THREE.Mesh(t.trackGeo(new THREE.SphereGeometry(0.075, 8, 8)), t.trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a" })));
        eb.position.set(i * 0.85, 3.72 - Math.cos(i * 0.4) * 0.16, -2.5);
        scene.add(eb);
      }
      addPottedPlant(scene, -3.1, -2.8, 1.25, t);
      addPottedPlant(scene, 3.1, -2.8, 1.15, t);
    } else if (bg === "kitchen-warm") {
      // Full Kitchen: cabinets, marble counter, fridge, stove & hanging utensils
      const cabMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.48 }));
      const counter = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(5.6, 1.05, 0.9)), cabMat);
      counter.position.set(-0.6, 0.52, -3.65);
      const top = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(5.7, 0.08, 0.96)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.25 })));
      top.position.set(-0.6, 1.08, -3.65);
      const fridge = new THREE.Mesh(t.trackGeo(new RoundedBoxGeometry(1.15, 2.8, 0.95, 2, 0.05)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.72, roughness: 0.28 })));
      fridge.position.set(2.85, 1.4, -3.65);
      const upperCab = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(3.8, 1.05, 0.5)), cabMat);
      upperCab.position.set(-1.3, 3.2, -3.95);
      const stove = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.0, 1.04, 0.94)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.35, metalness: 0.6 })));
      stove.position.set(0.45, 0.52, -3.65);
      scene.add(counter, top, fridge, upperCab, stove);
      addPottedPlant(scene, -2.9, -2.4, 0.95, t);
    } else if (bg === "gym-training") {
      // Modern Gym: mirror wall, squat rack/barbell, dumbbell rack, punching bag!
      const mirror = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(5.8, 2.6)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#93c5fd", roughness: 0.06, metalness: 0.92 })));
      mirror.position.set(0, 2.25, -4.16);
      scene.add(mirror);
      const rackMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.35, metalness: 0.85 }));
      const barMat = t.trackMat(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.2, metalness: 0.95 }));
      for (const rx of [-2.3, -1.0]) {
        const up = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.1, 2.7, 0.1)), rackMat);
        up.position.set(rx, 1.35, -3.0);
        scene.add(up);
      }
      const barbell = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 10)), barMat);
      barbell.rotation.z = Math.PI / 2;
      barbell.position.set(-1.65, 1.85, -3.0);
      scene.add(barbell);
      for (const px of [-2.6, -0.7]) {
        const plate = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#ef4444", roughness: 0.45 })));
        plate.rotation.z = Math.PI / 2;
        plate.position.set(px, 1.85, -3.0);
        scene.add(plate);
      }
      // Swinging heavy punching bag!
      swingingBag = new THREE.Group();
      swingingBag.position.set(2.35, 4.4, -2.5);
      const chain = new THREE.Mesh(t.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 8)), barMat);
      chain.position.y = -0.65;
      const bagBody = new THREE.Mesh(t.trackGeo(new THREE.CapsuleGeometry(0.28, 1.35, 8, 16)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.48 })));
      bagBody.position.y = -2.0;
      swingingBag.add(chain, bagBody);
      scene.add(swingingBag);
    } else if (bg === "school-hall") {
      // School Hallway: colorful metal lockers, cork bulletin board & trophy display!
      const lockColors = ["#2563eb", "#1d4ed8", "#2563eb", "#1d4ed8", "#2563eb", "#1d4ed8"];
      for (let i = 0; i < 6; i++) {
        const lk = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.66, 2.7, 0.55)), t.trackMat(new THREE.MeshStandardMaterial({ color: lockColors[i], roughness: 0.38, metalness: 0.45 })));
        lk.position.set(-2.9 + i * 0.7, 1.35, -3.85);
        scene.add(lk);
        const vent = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(0.4, 0.16, 0.04)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#0f172a" })));
        vent.position.set(-2.9 + i * 0.7, 2.25, -3.56);
        scene.add(vent);
      }
      const board = new THREE.Mesh(t.trackGeo(new THREE.BoxGeometry(1.8, 1.15, 0.08)), t.trackMat(new THREE.MeshStandardMaterial({ color: "#b45309", roughness: 0.9 })));
      board.position.set(2.1, 2.1, -4.16);
      scene.add(board);
      const exitSign = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(0.75, 0.3)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makeNeonSignTexture("EXIT", "#14532d", "#4ade80")) })));
      exitSign.position.set(0, 3.65, -4.16);
      scene.add(exitSign);
      addPottedPlant(scene, 3.1, -2.5, 1.1, t);
    } else {
      // Cozy Living Room / Bedroom / Office: window with city view, volumetric sunbeam, sofa, dual-monitor desk, bookshelf, paintings & plants!
      addSkyWindow(scene, -0.35, 2.55, -4.16, 2.35, 1.85, isNight, isSunset, t);
      if (!isNight) {
        const beamMat = t.trackMat(
          new THREE.MeshBasicMaterial({
            color: isSunset ? "#fed7aa" : "#fef9c3",
            transparent: true,
            opacity: isSunset ? 0.11 : 0.075,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
          })
        );
        const beam = new THREE.Mesh(t.trackGeo(new THREE.ConeGeometry(2.3, 5.8, 18, 1, true)), beamMat);
        beam.position.set(0.15, 1.35, -1.75);
        beam.rotation.set(0.86, 0, -0.2);
        scene.add(beam);
      }
      addBookshelf(scene, -2.85, -3.85, t);
      addDeskSetup(scene, 2.1, -3.4, accentHex, t);
      addSofa(scene, -0.65, -2.75, bg === "office-work" ? "#334155" : "#4f46e5", t);
      const art1 = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(1.1, 0.82)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makePaintingTexture(1, accentHex)) })));
      art1.position.set(-2.9, 3.35, -4.16);
      const art2 = new THREE.Mesh(t.trackGeo(new THREE.PlaneGeometry(1.05, 0.78)), t.trackMat(new THREE.MeshBasicMaterial({ map: t.trackTex(makePaintingTexture(2, accentHex)) })));
      art2.position.set(1.5, 3.1, -4.16);
      scene.add(art1, art2);
      addPottedPlant(scene, -3.3, -2.0, 1.15, t);
      addPottedPlant(scene, 3.35, -2.1, 1.1, t);
    }
  }

  // Diversify characters strictly so NO two ever resemble each other!
  const rawSpecs = spec.characters?.length
    ? spec.characters.slice(0, 3)
    : [{
        id: "hero",
        name: "Alex",
        role: "Host",
        position: "center" as const,
        facing: "front" as const,
        speaking: true,
        action: "talking" as CharacterAction,
        emotion: "happy" as CharacterEmotion,
        skinHex: "#f1c27d",
        shirtHex: accentHex || "#dc2626",
        pantsHex: "#1e293b",
        hairHex: "#1b1614",
        hairStyle: "spiky" as const,
        accessory: "headphones" as CharacterAccessory,
        prop: "none" as CharacterProp,
      }];

  const distinctSpecs = diversifyCharacterSpecs(rawSpecs);
  const hasBench = bg === "city-street-rain" || bg === "park-bench";
  const characters = distinctSpecs.map((ch, idx) =>
    buildCharacterRig(ch, spec.visualStyle || "cartoon", accentHex, t, hasBench && ch.action === "sitting-sad", idx)
  );
  for (const ch of characters) scene.add(ch.root);

  const particles = buildParticles(spec.effect || "none", t);
  if (particles) scene.add(particles.mesh);

  return {
    signature,
    scene,
    camera,
    characters,
    particles,
    movingCars,
    spotlights,
    swayingTrees,
    driftingClouds,
    flyingBirds,
    eqBars,
    clockHands,
    crowdMesh,
    trafficLights,
    swingingBag,
    speakerLight,
    disposables: { geometries: t.geometries, materials: t.materials, textures: t.textures },
  };
}

function smooth(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function poseCharacter(
  ch: CharacterRig,
  tSec: number,
  sceneProgress: number,
  sceneIndex: number,
  isSolo: boolean,
  hasTwoChars: boolean,
  speechLevel: number,
  isSpeaking: boolean,
  isBlocky: boolean,
  isActiveSpeaker: boolean,
  speakerX: number
) {
  const { action, emotion } = ch.spec;
  const activeTalk = isSpeaking && isActiveSpeaker;
  // STRICT single-speaker mouth sync: listener keeps mouth closed so audience instantly sees who is talking!
  const mouthOpen = activeTalk ? Math.min(1, speechLevel * 1.25) : 0;
  const blink = Math.sin(tSec * 0.95 + ch.baseX * 3.1 + sceneIndex) > 0.972;

  updateFaceTexture(ch.face, emotion, mouthOpen, blink, ch.spec.accessory === "beard", isBlocky, ch.spec.hairHex, activeTalk ? speechLevel : 0);

  // Damped spring entry anticipation & settle so scene cuts feel alive and fluid (never snapped/robotic)
  const enterT = Math.min(1, tSec / 0.42);
  const settleSpring = 1 - Math.exp(-enterT * 6.5) * Math.cos(enterT * Math.PI * 2.2);
  const sway = Math.sin(tSec * 1.9 + ch.baseX * 2.3 + sceneIndex);
  const breathe = Math.sin(tSec * 2.7 + ch.baseX * 1.4);

  const hipY = isBlocky ? 1.0 : 1.08;
  // 3D depth separation: active speaker steps forward smoothly into focus, listener eases slightly back
  const targetZShift = hasTwoChars ? (isActiveSpeaker ? 0.36 : -0.28) : 0;
  const entryZOffset = (1 - settleSpring) * (isActiveSpeaker ? -0.24 : 0.14);
  ch.root.position.set(ch.baseX + sway * 0.018, ch.seatY, ch.baseZ + targetZShift + entryZOffset);
  // Active speaker angles more openly toward camera; listener turns inward toward the speaker
  ch.root.rotation.set(0, hasTwoChars ? (isActiveSpeaker ? ch.baseRotY * 0.45 : ch.baseRotY * 0.95) : ch.baseRotY, 0);
  ch.hipPivot.position.set(0, hipY + breathe * 0.014, 0);
  ch.torsoPivot.rotation.set(breathe * 0.016, 0, sway * 0.022);
  ch.headPivot.rotation.set(0, 0, 0);
  ch.leftShoulder.rotation.set(0, 0, 0.05 + breathe * 0.02);
  ch.rightShoulder.rotation.set(0, 0, -0.05 - breathe * 0.02);
  if (ch.leftElbow) ch.leftElbow.rotation.set(-0.2 + breathe * 0.03, 0, 0);
  if (ch.rightElbow) ch.rightElbow.rotation.set(-0.2 - breathe * 0.03, 0, 0);
  ch.leftHip.rotation.set(0, 0, 0);
  ch.rightHip.rotation.set(0, 0, 0);
  if (ch.leftKnee) ch.leftKnee.rotation.set(0, 0, 0);
  if (ch.rightKnee) ch.rightKnee.rotation.set(0, 0, 0);

  if (hasTwoChars && !isActiveSpeaker) {
    // Listener eye-line locks naturally toward whoever is speaking with gentle reactive nods
    const lookDx = speakerX - ch.baseX;
    const gazeYaw = Math.max(-0.56, Math.min(0.56, Math.atan2(lookDx, 0.72)));
    ch.headPivot.rotation.y = gazeYaw + Math.sin(tSec * 1.15 + sceneIndex) * 0.045;
    ch.headPivot.rotation.z = Math.sin(tSec * 1.45 + sceneIndex) * 0.048;
    ch.torsoPivot.position.y = Math.sin(tSec * 2.2 + ch.baseX) * 0.016;
  } else {
    const facePeerYaw = hasTwoChars ? (ch.baseX < 0 ? 0.14 : -0.14) : 0;
    ch.headPivot.rotation.y = facePeerYaw + Math.sin(tSec * 1.35 + sceneIndex) * 0.07;
    ch.torsoPivot.position.y = Math.sin(tSec * 2.6 + ch.baseX) * 0.02;
    if (activeTalk) {
      // Natural speech-driven head nod & micro-expressive bounce synced directly to real audio RMS
      ch.headPivot.rotation.x = -0.045 * speechLevel + Math.sin(tSec * 9.4) * 0.045 * speechLevel;
      ch.torsoPivot.rotation.x += 0.035 + speechLevel * 0.05;
    }
  }

  // Crisp spring pop-in & smooth floating bob for topic-specific 3D overhead stat badges
  if (ch.overheadSprite) {
    const popT = Math.min(1, tSec / 0.36);
    const popScale = 0.25 + 0.75 * (1 - Math.exp(-popT * 8) * Math.cos(popT * Math.PI * 2.1));
    ch.overheadSprite.scale.set(1.68 * popScale, 0.5 * popScale, 1);
    ch.overheadSprite.position.y = ch.overheadBaseY + Math.sin(tSec * 2.6 + ch.baseX * 1.9 + sceneIndex) * 0.055;
  }

  // Expressive, reactive listener pose (no longer frozen!) reacting to the speaker's energy & emotion
  const quietPose =
    action === "sitting-sad" ||
    action === "crying" ||
    action === "sleeping" ||
    action === "holding-phone" ||
    action === "working-laptop" ||
    action === "thinking";
  if (hasTwoChars && !isActiveSpeaker && !quietPose) {
    const reactShift = Math.sin(tSec * 2.4 + sceneIndex * 1.3) * 0.08;
    const isHype = emotion === "happy" || emotion === "determined";
    const isTense = emotion === "shocked" || emotion === "angry";
    ch.root.position.x = ch.baseX + (isTense ? (ch.baseX < speakerX ? -0.14 : 0.14) : reactShift);
    if (isHype) {
      ch.hipPivot.position.y = hipY + Math.abs(Math.sin(tSec * 4.2 + sceneIndex)) * 0.055;
      ch.leftShoulder.rotation.set(-0.35, 0, 0.28 + Math.sin(tSec * 4.2) * 0.12);
      ch.rightShoulder.rotation.set(-0.35, 0, -0.28 - Math.sin(tSec * 4.2) * 0.12);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.65;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.65;
    } else if (isTense) {
      ch.torsoPivot.rotation.x = -0.1;
      ch.leftShoulder.rotation.set(-0.62, 0, 0.26);
      ch.rightShoulder.rotation.set(-0.62, 0, -0.26);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.9;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.9;
    } else {
      const listenerMode = sceneIndex % 3;
      if (listenerMode === 0) {
        // Arms relaxed, nodding & shifting weight
        ch.leftShoulder.rotation.set(-0.1 + breathe * 0.04, 0, 0.12 + sway * 0.04);
        ch.rightShoulder.rotation.set(-0.1 - breathe * 0.04, 0, -0.12 + sway * 0.04);
        if (ch.leftElbow) ch.leftElbow.rotation.x = -0.3;
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.3;
      } else if (listenerMode === 1) {
        // Thoughtful cross-arm stance
        ch.leftShoulder.rotation.set(-0.72, 0.25, 0.18);
        ch.rightShoulder.rotation.set(-0.72, -0.25, -0.18);
        if (ch.leftElbow) ch.leftElbow.rotation.x = -1.05;
        if (ch.rightElbow) ch.rightElbow.rotation.x = -1.05;
      } else {
        // Hands-on-hips confident listening stance
        ch.leftShoulder.rotation.set(0.05, 0, 0.56);
        ch.rightShoulder.rotation.set(0.05, 0, -0.56);
        if (ch.leftElbow) ch.leftElbow.rotation.set(-0.35, 0, -0.68);
        if (ch.rightElbow) ch.rightElbow.rotation.set(-0.35, 0, 0.68);
      }
    }
    ch.headPivot.rotation.x = Math.sin(tSec * 2.5 + sceneIndex) * 0.08;
    return;
  }

  const talkBeat = activeTalk ? speechLevel * Math.sin(tSec * 7.8 + sceneIndex) : 0;
  const talkLift = activeTalk ? speechLevel * 0.22 : 0;
  const dirTowardPeer = hasTwoChars ? (ch.baseX < speakerX ? 1 : ch.baseX > speakerX ? -1 : ch.baseX < 0 ? 1 : -1) : sceneIndex % 2 === 0 ? 1 : -1;

  switch (action) {
    case "walking": {
      const stride = Math.sin(tSec * 6.8);
      const travel = Math.sin(sceneProgress * Math.PI * 1.4 - 0.7) * (isSolo ? 0.85 : 0.34);
      ch.root.position.x = ch.baseX + travel;
      ch.root.position.z = ch.baseZ + targetZShift + entryZOffset + (1 - Math.abs(Math.cos(sceneProgress * Math.PI))) * 0.28;
      ch.root.rotation.y = ch.baseRotY + Math.cos(sceneProgress * Math.PI * 1.4 - 0.7) * 0.38;
      ch.hipPivot.position.y = hipY + Math.abs(stride) * 0.1;
      ch.torsoPivot.rotation.y = -stride * 0.18;
      ch.torsoPivot.rotation.z = stride * 0.055;
      ch.leftHip.rotation.x = stride * 0.65;
      ch.rightHip.rotation.x = -stride * 0.65;
      if (ch.leftKnee) ch.leftKnee.rotation.x = Math.max(0, -stride * 0.72);
      if (ch.rightKnee) ch.rightKnee.rotation.x = Math.max(0, stride * 0.72);
      ch.leftShoulder.rotation.x = -stride * 0.56;
      ch.rightShoulder.rotation.x = stride * 0.56 - talkLift * 0.6;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.4;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.4 - talkLift * 0.5;
      break;
    }
    case "sitting-sad": {
      const sigh = Math.sin(tSec * 1.85);
      ch.leftHip.rotation.x = -1.35;
      ch.rightHip.rotation.x = -1.35;
      if (ch.leftKnee) ch.leftKnee.rotation.x = 1.35;
      if (ch.rightKnee) ch.rightKnee.rotation.x = 1.35;
      ch.torsoPivot.rotation.x = 0.24 + sigh * 0.05;
      ch.torsoPivot.rotation.z = Math.sin(tSec * 1.15) * 0.045;
      ch.headPivot.rotation.x = 0.26 + sigh * 0.065;
      ch.headPivot.rotation.y = Math.sin(tSec * 0.9) * 0.12;
      ch.leftShoulder.rotation.x = -0.34 + sigh * 0.04;
      ch.rightShoulder.rotation.x = -0.4 + Math.sin(tSec * 2.2) * 0.08;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.7;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.78;
      break;
    }
    case "waving": {
      const bounce = Math.abs(Math.sin(tSec * 4.4)) * 0.08;
      ch.root.position.x = ch.baseX + Math.sin(tSec * 1.7 + sceneIndex) * 0.2;
      ch.hipPivot.position.y = hipY + bounce;
      ch.rightShoulder.rotation.set(-0.22, 0, -2.52 + Math.sin(tSec * 8.2) * 0.3);
      if (ch.rightElbow) ch.rightElbow.rotation.set(-0.2, 0, -0.38 + Math.sin(tSec * 8.2 + 0.5) * 0.34);
      ch.leftShoulder.rotation.set(-0.15 - talkLift * 0.5, 0, 0.22 + Math.sin(tSec * 3.1) * 0.1);
      ch.torsoPivot.rotation.z = -0.06 + Math.sin(tSec * 3.8) * 0.055;
      ch.headPivot.rotation.z = 0.09 + Math.sin(tSec * 3.8) * 0.05;
      break;
    }
    case "cheering": {
      const jump = Math.abs(Math.sin(tSec * 6.8));
      ch.root.position.x = ch.baseX + Math.sin(tSec * 2.2 + sceneIndex) * 0.24;
      ch.hipPivot.position.y = hipY + jump * 0.36;
      ch.leftHip.rotation.x = -jump * 0.25;
      ch.rightHip.rotation.x = jump * 0.18;
      ch.leftShoulder.rotation.set(-0.14, 0, 2.58 + Math.sin(tSec * 7.6) * 0.22);
      ch.rightShoulder.rotation.set(-0.14, 0, -2.58 - Math.sin(tSec * 7.6 + 0.6) * 0.22);
      if (ch.leftKnee) ch.leftKnee.rotation.x = jump * 0.38;
      if (ch.rightKnee) ch.rightKnee.rotation.x = jump * 0.38;
      ch.torsoPivot.rotation.y = Math.sin(tSec * 3.6) * 0.24;
      ch.headPivot.rotation.x = -0.12 + Math.sin(tSec * 6.8) * 0.08;
      break;
    }
    case "laughing":
      ch.root.position.x = ch.baseX - Math.sin(tSec * 2.8) * 0.12;
      ch.hipPivot.position.y = hipY + Math.abs(Math.sin(tSec * 9.0)) * 0.12;
      ch.torsoPivot.rotation.x = -0.22 + Math.sin(tSec * 9.0) * 0.12;
      ch.torsoPivot.rotation.z = Math.sin(tSec * 4.5) * 0.08;
      ch.headPivot.rotation.x = -0.26 + Math.sin(tSec * 9.0 + 0.4) * 0.09;
      ch.headPivot.rotation.z = Math.sin(tSec * 4.5) * 0.1;
      ch.leftShoulder.rotation.x = -0.56 + Math.sin(tSec * 9.0) * 0.1;
      ch.rightShoulder.rotation.x = -0.5 - Math.sin(tSec * 9.0) * 0.1;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.95;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.95;
      break;
    case "giving": {
      const reach = smooth(0.5 + 0.5 * Math.sin(tSec * 2.7));
      ch.root.position.x = ch.baseX + dirTowardPeer * reach * 0.22;
      ch.root.position.z = ch.baseZ + targetZShift + entryZOffset + reach * 0.18;
      ch.torsoPivot.rotation.x = 0.13 + reach * 0.16;
      ch.rightShoulder.rotation.x = -1.08 - reach * 0.34;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.32 + reach * 0.24;
      ch.leftShoulder.rotation.x = -0.5 - talkLift * 0.4;
      ch.headPivot.rotation.x = -0.04 + reach * 0.07;
      break;
    }
    case "receiving": {
      const bob = Math.sin(tSec * 3.2) * 0.06;
      ch.root.position.x = ch.baseX + dirTowardPeer * 0.12;
      ch.hipPivot.position.y = hipY + Math.max(0, Math.sin(tSec * 3.2)) * 0.06;
      ch.torsoPivot.rotation.x = 0.12 + bob;
      ch.leftShoulder.rotation.x = -1.0 + bob;
      ch.rightShoulder.rotation.x = -1.0 + bob;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.62 - bob;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.62 - bob;
      ch.headPivot.rotation.x = 0.06 + Math.sin(tSec * 2.4) * 0.05;
      break;
    }
    case "pointing": {
      const stepIn = smooth(Math.min(1, tSec / 0.38));
      const jab = Math.sin(tSec * 5.8) * 0.12 + talkBeat * 0.14;
      ch.root.position.x = ch.baseX + dirTowardPeer * stepIn * 0.24;
      ch.root.position.z = ch.baseZ + targetZShift + entryZOffset + stepIn * 0.26;
      ch.leftHip.rotation.x = -0.22 * stepIn;
      ch.rightHip.rotation.x = 0.18 * stepIn;
      ch.rightShoulder.rotation.set(-1.42 + jab, -0.24, -0.14);
      if (ch.rightElbow) ch.rightElbow.rotation.set(-0.08 + jab * 0.5, 0, 0);
      ch.leftShoulder.rotation.set(0.06 - talkLift * 0.5, 0, 0.32);
      ch.torsoPivot.rotation.y = -0.24 * dirTowardPeer + sway * 0.06;
      ch.headPivot.rotation.y += 0.1 * dirTowardPeer;
      break;
    }
    case "shrugging": {
      const env = smooth(Math.sin(tSec * 2.6) * 1.4 + 0.45);
      ch.root.position.z = ch.baseZ + targetZShift + entryZOffset - env * 0.14;
      ch.leftShoulder.rotation.set(-0.22, 0, 0.72 + env * 0.48);
      ch.rightShoulder.rotation.set(-0.22, 0, -0.72 - env * 0.48);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.88;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.88;
      ch.headPivot.rotation.z = 0.19 * env + Math.sin(tSec * 2.1) * 0.05;
      ch.torsoPivot.rotation.y = Math.sin(tSec * 1.9) * 0.14;
      break;
    }
    case "shocked": {
      const recoil = Math.exp(-tSec * 3.2) * Math.sin(tSec * 18) * 0.1;
      const hop = Math.max(0, Math.sin(Math.min(Math.PI, tSec * 6.5))) * 0.34;
      const backStep = smooth(Math.min(1, tSec / 0.28));
      ch.root.position.z = ch.baseZ + targetZShift + entryZOffset - backStep * 0.32;
      ch.root.position.x = ch.baseX - dirTowardPeer * backStep * 0.18;
      ch.hipPivot.position.y = hipY + hop;
      ch.leftHip.rotation.x = -0.26 * backStep;
      ch.rightHip.rotation.x = 0.15 * backStep;
      ch.torsoPivot.rotation.x = -0.26 + recoil;
      ch.headPivot.rotation.x = -0.15 + recoil * 1.5;
      ch.leftShoulder.rotation.set(-1.5 + recoil, 0, 0.62);
      ch.rightShoulder.rotation.set(-1.5 - recoil, 0, -0.62);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.75;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.75;
      break;
    }
    case "crying":
      ch.torsoPivot.rotation.x = 0.22 + Math.sin(tSec * 6.0) * 0.045;
      ch.torsoPivot.rotation.z = Math.sin(tSec * 2.4) * 0.045;
      ch.headPivot.rotation.x = 0.24 + Math.sin(tSec * 6.0) * 0.05;
      ch.leftShoulder.rotation.set(-1.48, 0, 0.26);
      ch.rightShoulder.rotation.set(-1.48 + Math.sin(tSec * 6.0) * 0.11, 0, -0.26);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -1.28;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -1.28;
      break;
    case "arguing": {
      const beat = Math.sin(tSec * 5.6);
      ch.root.position.x = ch.baseX + dirTowardPeer * (0.14 + Math.abs(beat) * 0.14);
      ch.hipPivot.position.y = hipY + Math.abs(beat) * 0.07;
      ch.torsoPivot.rotation.y = beat * 0.3;
      ch.torsoPivot.rotation.x = 0.1 + Math.abs(beat) * 0.07;
      ch.headPivot.rotation.x = -0.04 + beat * 0.08;
      ch.rightShoulder.rotation.x = (beat > 0 ? -1.36 : -0.2) - talkLift * 0.35;
      ch.leftShoulder.rotation.x = (beat <= 0 ? -1.32 : -0.2) - talkLift * 0.35;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.4 + beat * 0.18;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.4 - beat * 0.18;
      break;
    }
    case "thinking": {
      const pace = Math.sin(tSec * 1.35 + sceneIndex);
      const step = Math.sin(tSec * 2.7);
      ch.root.position.x = ch.baseX + pace * 0.22;
      ch.leftHip.rotation.x = step * 0.16;
      ch.rightHip.rotation.x = -step * 0.16;
      const tap = Math.sin(tSec * 3.8) * 0.06;
      ch.rightShoulder.rotation.set(-1.34 + tap, 0, -0.2);
      if (ch.rightElbow) ch.rightElbow.rotation.set(-1.34 - tap * 0.8, 0, 0);
      ch.leftShoulder.rotation.set(-0.44, 0, 0.3);
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.92;
      ch.headPivot.rotation.z = 0.16 + Math.sin(tSec * 1.6) * 0.05;
      ch.headPivot.rotation.x = 0.06 + Math.sin(tSec * 2.0) * 0.05;
      break;
    }
    case "working-laptop":
      ch.torsoPivot.rotation.x = 0.14 + breathe * 0.03;
      ch.leftShoulder.rotation.x = -0.96 + Math.sin(tSec * 12.0) * 0.08;
      ch.rightShoulder.rotation.x = -0.96 - Math.sin(tSec * 12.0) * 0.08;
      if (ch.leftElbow) ch.leftElbow.rotation.x = -0.72;
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.72;
      ch.headPivot.rotation.x = 0.16 + Math.sin(tSec * 2.8) * 0.04;
      break;
    case "holding-phone":
      ch.root.position.x = ch.baseX + Math.sin(tSec * 1.4) * 0.1;
      ch.rightShoulder.rotation.set(-1.14 + Math.sin(tSec * 2.8) * 0.045, 0, -0.2);
      if (ch.rightElbow) ch.rightElbow.rotation.x = -0.84 + Math.sin(tSec * 4.6) * 0.05;
      ch.leftShoulder.rotation.set(-0.24 - talkLift * 0.45, 0, 0.22);
      ch.headPivot.rotation.x = 0.16 + Math.sin(tSec * 2.1) * 0.045;
      break;
    case "eating":
      ch.rightShoulder.rotation.set(-1.24 + Math.sin(tSec * 4.2) * 0.26, 0, -0.2);
      if (ch.rightElbow) ch.rightElbow.rotation.x = -1.12;
      ch.headPivot.rotation.x = Math.max(0, Math.sin(tSec * 4.2)) * 0.11;
      break;
    case "sleeping":
      ch.torsoPivot.rotation.x = 0.18 + breathe * 0.03;
      ch.headPivot.rotation.z = 0.32 + breathe * 0.04;
      break;
    default: {
      // 6 distinct kinetic acting beats seeded by sceneIndex so consecutive clips NEVER look repetitive!
      const mode = (sceneIndex + Math.floor(sceneProgress * 2)) % 6;
      if (mode === 0) {
        // Bold step-in explain
        const step = smooth(Math.min(1, sceneProgress * 2.5));
        ch.root.position.z = ch.baseZ + targetZShift + entryZOffset + step * 0.28;
        ch.torsoPivot.rotation.y = -0.16 + sway * 0.07;
        ch.rightShoulder.rotation.set(-0.98 - talkLift - talkBeat * 0.22, 0, -0.18);
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.52 - talkLift * 0.4;
      } else if (mode === 1) {
        // Wide emphatic double-hand gesture + bounce
        ch.hipPivot.position.y = hipY + Math.abs(Math.sin(tSec * 4.0)) * 0.065;
        ch.leftShoulder.rotation.set(-0.82 - talkLift * 0.9 + talkBeat * 0.18, 0, 0.48);
        ch.rightShoulder.rotation.set(-0.82 - talkLift * 0.9 - talkBeat * 0.18, 0, -0.48);
        if (ch.leftElbow) ch.leftElbow.rotation.x = -0.55;
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.55;
      } else if (mode === 2) {
        // Side-step & point/reveal
        ch.root.position.x = ch.baseX + Math.sin(sceneProgress * Math.PI) * 0.26 * dirTowardPeer;
        ch.torsoPivot.rotation.y = 0.2 * dirTowardPeer;
        ch.rightShoulder.rotation.set(-1.32 - talkLift * 0.6, 0.14, -0.12);
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.28 + talkBeat * 0.18;
      } else if (mode === 3) {
        // Question lean-back with head tilt
        ch.torsoPivot.rotation.x = -0.09 + breathe * 0.03;
        ch.headPivot.rotation.z = 0.16 + Math.sin(tSec * 2.1) * 0.06;
        ch.leftShoulder.rotation.set(-0.45 - talkLift * 0.5, 0, 0.62);
        ch.rightShoulder.rotation.set(-0.45 - talkLift * 0.5, 0, -0.62);
        if (ch.leftElbow) ch.leftElbow.rotation.x = -0.9;
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.9;
      } else if (mode === 4) {
        // Secret lean-in with subtle sway
        ch.root.position.z = ch.baseZ + targetZShift + entryZOffset + 0.22;
        ch.torsoPivot.rotation.x = 0.14;
        ch.torsoPivot.rotation.y = Math.sin(tSec * 2.3) * 0.12;
        ch.rightShoulder.rotation.set(-1.05 - talkLift * 0.5, -0.25, -0.12);
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.82;
        ch.leftShoulder.rotation.set(0.02, 0, 0.28);
      } else {
        // Energetic pacing storyteller
        const p = Math.sin(tSec * 2.8);
        ch.root.position.x = ch.baseX + Math.sin(tSec * 1.45) * 0.22;
        ch.hipPivot.position.y = hipY + Math.abs(p) * 0.07;
        ch.leftHip.rotation.x = p * 0.2;
        ch.rightHip.rotation.x = -p * 0.2;
        ch.rightShoulder.rotation.set(-1.0 + p * 0.25 - talkLift * 0.5, 0, -0.2);
        ch.leftShoulder.rotation.set(-0.5 - p * 0.22, 0, 0.25);
        if (ch.rightElbow) ch.rightElbow.rotation.x = -0.45;
      }
      break;
    }
  }
}

function drawCinematicFramePolish(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sceneTime = 0,
  sceneIndex = 0,
  effect: SceneEffect = "none",
  emotion: CharacterEmotion = "neutral"
) {
  // ZERO top badges, ZERO speech bubbles, ZERO name tags — pure clean cinema frame!
  const filmWash = ctx.createLinearGradient(0, 0, w, h);
  filmWash.addColorStop(0, "rgba(255, 224, 178, 0.06)");
  filmWash.addColorStop(0.5, "rgba(0, 0, 0, 0)");
  filmWash.addColorStop(1, "rgba(56, 189, 248, 0.05)");
  ctx.fillStyle = filmWash;
  ctx.fillRect(0, 0, w, h);

  // Dynamic CRISP PIXELIZED story special effects matching Blocky Town 3D!
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const cx = w * 0.5;
  const cy = h * 0.44;
  const px = Math.max(4, Math.round((w / 720) * 6)); // Crisp uniform pixel block size
  const snap = (v: number) => Math.round(v / px) * px;

  // Pixelized blocky anime speed-lines along the frame border on hype/shock/action moments
  if (effect === "speed-lines" || emotion === "shocked") {
    const barCount = 24;
    const outerR = Math.hypot(w, h) * 0.72;
    const innerBase = Math.min(w, h) * 0.34;
    for (let i = 0; i < barCount; i++) {
      const a = (i / barCount) * Math.PI * 2;
      const pulse = 0.72 + ((Math.floor(sceneTime * 12) + i * 5) % 4) * 0.12;
      const r0 = innerBase * pulse;
      const steps = i % 3 === 0 ? 11 : 7;
      ctx.fillStyle =
        effect === "speed-lines"
          ? i % 2 === 0
            ? "rgba(255,255,255,0.58)"
            : "rgba(254,240,138,0.48)"
          : "rgba(250,204,21,0.5)";
      for (let s = 0; s < steps; s++) {
        const rr = r0 + ((outerR - r0) * s) / steps;
        const bsz = px * (1 + Math.floor(s / 4));
        ctx.fillRect(snap(cx + Math.cos(a) * rr), snap(cy + Math.sin(a) * rr), bsz, bsz);
      }
    }
  }

  // Crisp pixel-block shockwave ring expanding at the clip's opening beat
  if (
    sceneTime < 0.44 &&
    (emotion === "shocked" || effect === "confetti" || effect === "coins" || effect === "sparkles" || effect === "speed-lines")
  ) {
    const bt = sceneTime / 0.44;
    const br = Math.min(w, h) * (0.09 + bt * 0.56);
    const alpha = Math.max(0, (1 - bt) * 0.75);
    const blockN = 28;
    ctx.fillStyle =
      effect === "coins" || effect === "sparkles"
        ? `rgba(250,204,21,${alpha.toFixed(3)})`
        : `rgba(255,255,255,${alpha.toFixed(3)})`;
    const bsz = px * Math.max(1, Math.round((1 - bt) * 2.5));
    for (let i = 0; i < blockN; i++) {
      const a = (i / blockN) * Math.PI * 2 + bt * 0.15;
      ctx.fillRect(snap(cx + Math.cos(a) * br), snap(cy + Math.sin(a) * br), bsz, bsz);
    }
  }

  // Crisp pixel-art '+' twinkle stars on sparkles / coins / confetti / hearts
  if (effect === "sparkles" || effect === "coins" || effect === "confetti" || effect === "hearts") {
    const starCount = effect === "sparkles" ? 12 : 7;
    const starPalette =
      effect === "hearts"
        ? ["#fda4af", "#fb7185", "#ffffff"]
        : effect === "confetti"
        ? ["#facc15", "#38bdf8", "#f43f5e", "#4ade80"]
        : ["#fef08a", "#facc15", "#ffffff"];
    for (let i = 0; i < starCount; i++) {
      const seed = sceneIndex * 23 + i * 41;
      const sx = snap(((seed * 97) % (w - 80)) + 40);
      const sy = snap(((seed * 61) % Math.floor(h * 0.6)) + 50);
      const tw = Math.sin(sceneTime * 6.2 + i * 1.9);
      if (tw < 0.05) continue;
      const arm = tw > 0.6 ? 2 : 1;
      ctx.fillStyle = starPalette[i % starPalette.length];
      ctx.fillRect(sx, sy, px, px);
      for (let a = 1; a <= arm; a++) {
        ctx.fillRect(sx + a * px, sy, px, px);
        ctx.fillRect(sx - a * px, sy, px, px);
        ctx.fillRect(sx, sy + a * px, px, px);
        ctx.fillRect(sx, sy - a * px, px, px);
      }
      if (tw > 0.72) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(sx, sy, px, px);
      }
    }
  }

  // Soft emotion/effect rim atmosphere
  const rimTint =
    effect === "hearts"
      ? "rgba(244,63,94,0.16)"
      : effect === "rain"
      ? "rgba(56,189,248,0.14)"
      : effect === "coins" || effect === "confetti"
      ? "rgba(250,204,21,0.13)"
      : emotion === "angry"
      ? "rgba(239,68,68,0.16)"
      : null;
  if (rimTint) {
    const rimGrad = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.max(w, h) * 0.72);
    rimGrad.addColorStop(0, "rgba(0,0,0,0)");
    rimGrad.addColorStop(1, rimTint);
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, w, h);
  }

  // Crisp tiny floating pixel dust squares instead of fuzzy circles
  for (let i = 0; i < 10; i++) {
    const seed = sceneIndex * 19 + i * 31;
    const mx = snap(((seed * 73 + sceneTime * (14 + (i % 3) * 6)) % (w + 60)) - 30);
    const my = snap(((seed * 47 - sceneTime * (9 + (i % 4) * 5)) % (h + 60) + h + 60) % (h + 60) - 30);
    const pulse = 0.14 + Math.abs(Math.sin(sceneTime * 1.9 + i * 1.9)) * 0.26;
    ctx.fillStyle = `rgba(255, 248, 220, ${pulse.toFixed(3)})`;
    ctx.fillRect(mx, my, px, px);
  }
  ctx.restore();

  const bottomGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
  bottomGrad.addColorStop(0, "rgba(0,0,0,0)");
  bottomGrad.addColorStop(1, "rgba(0,0,0,0.48)");
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.35, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.26)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

function buildStageSignature(spec: AnimatedSceneSpec, accentHex: string): string {
  // Intentionally omit `action` (except sitting-sad seatY), `emotion`, and `speaking`
  // so scenes sharing the same location & cast reuse the EXACT same live WebGL stage with 0ms lag!
  const charSig = (spec.characters || [])
    .map(
      (c) =>
        `${c.id}:${c.name}:${c.position}:${c.shirtHex}:${c.skinHex}:${c.hairHex}:${c.hairStyle}:${c.accessory}:${c.prop}:${c.action === "sitting-sad" ? 1 : 0}:${c.scale || 1}:${c.overheadStat || ""}:${c.overheadColor || ""}`
    )
    .join("|");
  return `cinema10|${spec.visualStyle}|${spec.background}|${spec.timeOfDay}|${spec.effect}|${accentHex}|${charSig}`;
}

function getOrBuildStage(
  eng: SharedEngine,
  spec: AnimatedSceneSpec,
  accentHex: string
): ActiveStage {
  const signature = buildStageSignature(spec, accentHex);
  const cached = eng.stageCache.get(signature);
  if (cached) {
    // Refresh LRU order
    eng.stageCache.delete(signature);
    eng.stageCache.set(signature, cached);
    return cached;
  }
  // Evict least-recently-used stage only when cache exceeds capacity
  if (eng.stageCache.size >= MAX_CACHED_STAGES) {
    const oldestKey = eng.stageCache.keys().next().value;
    if (oldestKey !== undefined) {
      disposeStage(eng.stageCache.get(oldestKey) || null);
      eng.stageCache.delete(oldestKey);
    }
  }
  const built = buildStage(spec, accentHex, eng.envMap, eng.maxAnisotropy, signature);
  eng.stageCache.set(signature, built);
  return built;
}

export function preloadThreeShortsScene(
  spec: AnimatedSceneSpec,
  accentHex: string,
  w: number,
  h: number
): void {
  const eng = getEngine(w, h);
  if (!eng) return;
  const sig = buildStageSignature(spec, accentHex);
  if (eng.stageCache.has(sig)) return;
  getOrBuildStage(eng, spec, accentHex);
}

export function drawThreeShortsScene(opts: ThreeRenderOptions): boolean {
  const { ctx, w, h, spec, sceneTime, sceneProgress, sceneIndex, accentHex, speechLevel = 0, isSpeaking = false } = opts;
  const eng = getEngine(w, h);
  if (!eng) return false;

  const stage = getOrBuildStage(eng, spec, accentHex);
  const aspect = w / h;
  stage.camera.aspect = aspect;
  stage.camera.updateProjectionMatrix();

  // Sync live scene-specific action, emotion & speaking flags onto cached character rigs with zero rebuild!
  const liveChars = spec.characters || [];
  for (let i = 0; i < stage.characters.length; i++) {
    const lc = liveChars[i];
    if (lc) {
      stage.characters[i].spec.action = lc.action;
      stage.characters[i].spec.emotion = lc.emotion;
      stage.characters[i].spec.speaking = lc.speaking;
    }
  }

  const isBlocky = (spec.visualStyle || "cartoon") === "blocky";
  const isSolo = stage.characters.length <= 1;
  const hasTwoChars = stage.characters.length >= 2;
  const speakerIdx = Math.max(0, stage.characters.findIndex((c) => c.spec.speaking));
  const activeSpeaker = stage.characters[speakerIdx];
  const activeSpeakerX = activeSpeaker ? activeSpeaker.baseX : 0;

  stage.characters.forEach((ch, idx) => {
    poseCharacter(
      ch,
      sceneTime,
      sceneProgress,
      sceneIndex,
      isSolo,
      hasTwoChars,
      speechLevel,
      isSpeaking,
      isBlocky,
      idx === speakerIdx,
      activeSpeakerX
    );
  });

  // Track dedicated cinema key spotlight directly onto the active speaker
  if (activeSpeaker) {
    const sx = activeSpeaker.root.position.x;
    const sy = 1.78 + activeSpeaker.seatY;
    const sz = activeSpeaker.root.position.z;
    stage.speakerLight.position.set(sx * 0.72, 4.9, sz + 2.85);
    stage.speakerLight.target.position.set(sx, sy, sz);
    stage.speakerLight.target.updateMatrixWorld();
  }

  // Living world background animations!
  for (const car of stage.movingCars) {
    car.group.position.x = car.dir > 0 ? -car.range + ((sceneTime * car.speed + car.offset) % (car.range * 2)) : car.range - ((sceneTime * car.speed + car.offset) % (car.range * 2));
    car.group.position.z = car.laneZ;
  }
  for (const tr of stage.swayingTrees) tr.group.rotation.z = Math.sin(sceneTime * 1.4 + tr.phase) * 0.035;
  for (const cl of stage.driftingClouds) cl.group.position.x = ((cl.baseX + sceneTime * cl.speed + 13) % 26) - 13;
  for (const bd of stage.flyingBirds) {
    const a = sceneTime * bd.speed + bd.phase;
    bd.group.position.set(Math.cos(a) * bd.radius, bd.y + Math.sin(sceneTime * 2 + bd.phase) * 0.2, -10 + Math.sin(a) * 2.5);
    bd.group.rotation.y = -a;
    const flap = Math.sin(sceneTime * 9.5 + bd.phase) * 0.45;
    bd.wingL.rotation.z = flap;
    bd.wingR.rotation.z = -flap;
  }
  for (let i = 0; i < stage.eqBars.length; i++) {
    const bar = stage.eqBars[i];
    const hScale = 0.5 + Math.abs(Math.sin(sceneTime * 5.2 + i * 0.7)) * 2.4;
    bar.scale.y = hScale;
    bar.position.y = 0.5 + hScale * 0.5;
  }
  for (const sp of stage.spotlights) {
    const sx = Math.sin(sceneTime * 1.8 + sp.baseAngle) * 2.4;
    sp.light.target.position.set(sx, 0.8, 0.2);
    if (sp.cone) sp.cone.rotation.z = sx * 0.16;
  }
  if (stage.clockHands.minute) stage.clockHands.minute.rotation.z = -sceneTime * 0.25;
  if (stage.clockHands.hour) stage.clockHands.hour.rotation.z = -sceneTime * 0.02 - 0.8;
  if (stage.swingingBag) stage.swingingBag.rotation.z = Math.sin(sceneTime * 2.1) * 0.14;
  for (const tl of stage.trafficLights) {
    const cyc = Math.floor(sceneTime * 0.4) % 3;
    tl.red.color.set(cyc === 0 ? "#ef4444" : "#450a0a");
    tl.yellow.color.set(cyc === 1 ? "#facc15" : "#422006");
    tl.green.color.set(cyc === 2 ? "#22c55e" : "#052e16");
  }
  if (stage.crowdMesh) {
    const cm = stage.crowdMesh;
    for (let i = 0; i < cm.count; i++) {
      _tmpDummy.position.set(cm.base[i * 3 + 0], cm.base[i * 3 + 1] + Math.abs(Math.sin(sceneTime * 5.5 + i * 0.9)) * 0.22, cm.base[i * 3 + 2]);
      _tmpDummy.rotation.set(0, 0, 0);
      _tmpDummy.updateMatrix();
      cm.mesh.setMatrixAt(i, _tmpDummy.matrix);
    }
    cm.mesh.instanceMatrix.needsUpdate = true;
  }

  if (stage.particles) {
    const p = stage.particles;
    for (let i = 0; i < p.count; i++) {
      const bx = p.seeds[i * 6 + 0];
      const by = p.seeds[i * 6 + 1];
      const bz = p.seeds[i * 6 + 2];
      const spd = p.seeds[i * 6 + 3];
      const ph = p.seeds[i * 6 + 4];
      const spin = p.seeds[i * 6 + 5];
      let x = bx;
      let y = by;
      let z = bz;
      let s = 1;
      let rx = 0;
      let ry = 0;
      let rz = 0;
      if (p.kind === "rain") {
        y = (((by - sceneTime * 12 * spd) % p.boundsH) + p.boundsH) % p.boundsH;
        x = bx - Math.sin(sceneTime * 0.3) * 0.35;
        rz = 0.14;
      } else if (p.kind === "snow") {
        y = (((by - sceneTime * 1.45 * spd) % p.boundsH) + p.boundsH) % p.boundsH;
        x = bx + Math.sin(sceneTime * 1.9 + ph) * 0.55;
        rz = sceneTime * spin * 0.5;
        s = 0.8 + (i % 3) * 0.25;
      } else if (p.kind === "confetti") {
        y = (((by - sceneTime * 3.3 * spd) % p.boundsH) + p.boundsH) % p.boundsH;
        x = bx + Math.sin(sceneTime * 2.1 + ph) * 0.55;
        rx = sceneTime * spin * 1.4;
        ry = sceneTime * spin * 1.8;
        rz = sceneTime * spin * 0.9;
      } else if (p.kind === "coins") {
        y = (((by - sceneTime * 3.1 * spd) % p.boundsH) + p.boundsH) % p.boundsH;
        x = bx + Math.sin(sceneTime * 2.0 + ph) * 0.4;
        // Coin spins cleanly around Y so the pixel coin flips and catches the eye!
        ry = sceneTime * spin * 2.2 + ph;
        s = 0.88 + (i % 3) * 0.16;
      } else if (p.kind === "hearts") {
        y = ((by + sceneTime * 1.9 * spd) % 7.5) + 0.5;
        x = bx + Math.sin(sceneTime * 2.3 + ph) * 0.42;
        rz = Math.sin(sceneTime * 2.6 + ph) * 0.18;
        s = 0.72 + Math.abs(Math.sin(sceneTime * 3.4 + ph)) * 0.42;
      } else if (p.kind === "steam") {
        const life = ((by + sceneTime * 1.65 * spd) % 6.5) / 6.5;
        y = 0.6 + life * 6.5;
        x = bx + Math.sin(sceneTime * 1.7 + ph) * 0.4;
        s = (0.55 + life * 0.95) * (1 - Math.max(0, (life - 0.7) / 0.3));
      } else if (p.kind === "speed-lines") {
        z = ((bz + sceneTime * 18 * spd) % 10) - 5;
      } else {
        // Crisp twinkling pixel stars popping in and out!
        y = by + Math.sin(sceneTime * 2.2 + ph) * 0.32;
        const tw = Math.max(0, Math.sin(sceneTime * 4.5 + ph * 1.3));
        s = tw * 1.15;
        rz = Math.floor(sceneTime * 4 + i) * 0.0;
      }
      _tmpDummy.position.set(x, y, z);
      _tmpDummy.rotation.set(rx, ry, rz);
      _tmpDummy.scale.setScalar(Math.max(0.001, s));
      _tmpDummy.updateMatrix();
      p.mesh.setMatrixAt(i, _tmpDummy.matrix);
    }
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  // TRUE 3D CINEMA CAMERA CHOREOGRAPHY — OTS reverse-angle speaker cuts, parallax orbits, crane drops & dutch tilts!
  let minX = -0.9;
  let maxX = 0.9;
  if (stage.characters.length > 0) {
    minX = Infinity;
    maxX = -Infinity;
    for (const ch of stage.characters) {
      minX = Math.min(minX, ch.root.position.x - 0.85);
      maxX = Math.max(maxX, ch.root.position.x + 0.85);
    }
  }
  const focusX = (minX + maxX) * 0.5;
  const hasOverheadStat = stage.characters.some((c) => Boolean(c.overheadSprite));
  const halfSpanX = Math.max(1.1, (maxX - minX) * 0.5);
  const tanV = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov) / 2);
  const tanH = tanV * aspect;
  const safeHeightHalf = hasOverheadStat ? 1.88 : 1.52;
  const baseSafeDist = Math.max(halfSpanX / tanH, safeHeightHalf / tanV) * 1.06;

  const eased = 0.5 - Math.cos(sceneProgress * Math.PI) / 2;
  const cutPop = 1 - Math.pow(1 - Math.min(1, sceneTime / 0.44), 3);
  const cutZoom = 1.055 - cutPop * 0.055;

  const speaker = activeSpeaker || stage.characters[0];
  const spkX = speaker ? speaker.root.position.x : focusX;
  const spkZ = speaker ? speaker.root.position.z : 0;
  const spkSeat = speaker ? speaker.seatY : 0;
  const isDramatic = speaker && (speaker.spec.action === "shocked" || speaker.spec.action === "arguing" || speaker.spec.emotion === "angry" || speaker.spec.emotion === "shocked");

  const angle = spec.cameraAngle || "medium";
  let targetX = focusX;
  let targetY = 1.68;
  let targetZ = 0;
  let dist = baseSafeDist * (1.02 - eased * 0.14) * cutZoom;
  let azimuth = (sceneIndex % 2 === 0 ? -1 : 1) * (0.16 + eased * 0.18);
  let elevationY = 2.02 + Math.sin(sceneTime * 0.7) * 0.05;
  let dutchRoll = isDramatic ? (sceneIndex % 2 === 0 ? 0.048 : -0.048) * (0.6 + 0.4 * eased) : 0;

  if (angle === "wide") {
    // Establishing crane drop smoothly moving down toward eye level across the 3D world
    dist = baseSafeDist * (1.3 - eased * 0.16) * cutZoom;
    elevationY = 3.25 - eased * 1.1;
    azimuth = -0.3 + eased * 0.56;
    targetY = 1.52;
  } else if (angle === "closeup") {
    // Unobstructed 3/4 reverse-angle shot locked directly onto the forward-stepped active speaker!
    const closeDist = Math.max(1.02 / tanH, (hasOverheadStat ? 1.48 : 1.16) / tanV) * 1.02;
    targetX = spkX;
    targetY = (hasOverheadStat ? 2.12 : 1.9) + spkSeat;
    targetZ = spkZ;
    dist = closeDist * (1.04 - eased * 0.12) * cutZoom;
    const sideDir = hasTwoChars ? (spkX < 0 ? 1 : -1) : sceneIndex % 2 === 0 ? 1 : -1;
    azimuth = sideDir * (0.28 - eased * 0.14);
    elevationY = (hasOverheadStat ? 2.2 : 2.04) + spkSeat - eased * 0.06;
  } else if (angle === "two-shot") {
    // Smooth 3D parallax arc orbit around both characters, gently leaning toward the active speaker
    dist = baseSafeDist * (1.06 - eased * 0.08) * cutZoom;
    targetX = spkX * 0.35 + focusX * 0.65;
    targetZ = spkZ * 0.3;
    azimuth = (sceneIndex % 2 === 0 ? -0.32 : 0.32) + (sceneIndex % 2 === 0 ? 0.64 : -0.64) * eased;
    elevationY = 2.06 + Math.sin(eased * Math.PI) * 0.2;
  } else if (angle === "pan-follow") {
    // Cinematic lateral tracking dolly shot
    dist = baseSafeDist * (1.04 - eased * 0.06) * cutZoom;
    targetX = spkX * 0.5 + focusX * 0.5;
    targetZ = spkZ * 0.4;
    azimuth = -0.4 + eased * 0.8;
    elevationY = 1.98;
  } else if (hasTwoChars && speaker) {
    // Bias medium framing cleanly onto whoever is speaking
    targetX = spkX * 0.72 + focusX * 0.28;
    targetZ = spkZ * 0.55;
    azimuth = (spkX < 0 ? 0.24 : -0.24) * (0.75 + 0.25 * eased);
  }

  // Subtle impact shake on high-energy shocked/arguing/speed-lines openings
  const spkEmotion: CharacterEmotion = speaker?.spec.emotion || "neutral";
  const fxKind: SceneEffect = spec.effect || "none";
  const impactShake =
    sceneTime < 0.28 && (spkEmotion === "shocked" || spkEmotion === "angry" || fxKind === "speed-lines")
      ? Math.exp(-sceneTime * 11) * 0.09
      : 0;
  const shakeX = impactShake ? Math.sin(sceneTime * 72) * impactShake : 0;
  const shakeY = impactShake ? Math.cos(sceneTime * 61) * impactShake : 0;

  const camX = targetX + Math.sin(azimuth) * dist + Math.sin(sceneTime * 1.15) * 0.04 + shakeX;
  const camZ = targetZ + Math.cos(azimuth) * dist;
  const camY = elevationY + Math.cos(sceneTime * 0.9) * 0.03 + shakeY;

  _tmpLook.set(targetX, targetY, targetZ);
  stage.camera.position.set(camX, camY, camZ);
  stage.camera.lookAt(_tmpLook);
  stage.camera.rotation.z += dutchRoll;

  eng.renderer.render(stage.scene, stage.camera);
  ctx.drawImage(eng.renderer.domElement, 0, 0, w, h);

  drawCinematicFramePolish(ctx, w, h, sceneTime, sceneIndex, fxKind, spkEmotion);
  return true;
}

export function renderThreeSnapshotDataUrl(
  spec: AnimatedSceneSpec,
  accentHex: string,
  aspectRatio: AspectRatio,
  sceneIndex: number
): string | null {
  if (typeof document === "undefined") return null;
  const dims = aspectRatio === "16:9" ? { w: 288, h: 162 } : aspectRatio === "1:1" ? { w: 216, h: 216 } : aspectRatio === "4:5" ? { w: 192, h: 240 } : { w: 180, h: 320 };
  const c = document.createElement("canvas");
  c.width = dims.w;
  c.height = dims.h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const ok = drawThreeShortsScene({
    ctx,
    w: dims.w,
    h: dims.h,
    spec,
    sceneTime: 1.2 + sceneIndex * 0.4,
    sceneProgress: 0.35,
    sceneIndex,
    accentHex,
    speechLevel: 0.65,
    isSpeaking: true,
  });
  if (!ok) return null;
  try {
    return c.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}
