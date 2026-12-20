import type { AnimatedSceneSpec, SceneKind } from "../types";
import { buildFallbackAnimationSpec, drawCartoonScene } from "./cartoonCharacterRenderer";
import { drawThreeShortsScene } from "./threeShortsRenderer";

export interface AnimatedRenderOptions {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  kind: SceneKind;
  topHex: string;
  bottomHex: string;
  accentHex: string;
  focalLabel?: string;
  sceneTime: number;
  sceneProgress: number;
  sceneIndex: number;
  animationSpec?: AnimatedSceneSpec;
  speechLevel?: number;
  isSpeaking?: boolean;
  label?: string;
}

/**
 * Renders a real-time 3D WebGL animated Shorts scene (Three.js) with talking,
 * gesturing characters, lip-sync faces, dynamic camera orbits, and rich 3D
 * environments. Falls back cleanly to the 2D cartoon renderer if WebGL fails.
 */
export function drawAnimatedScene(opts: AnimatedRenderOptions): void {
  const spec =
    opts.animationSpec ||
    buildFallbackAnimationSpec(opts.kind, opts.label || "", opts.focalLabel || "", "cartoon");

  const rendered3D = drawThreeShortsScene({
    ctx: opts.ctx,
    w: opts.w,
    h: opts.h,
    spec,
    sceneTime: opts.sceneTime,
    sceneProgress: opts.sceneProgress,
    sceneIndex: opts.sceneIndex,
    accentHex: opts.accentHex,
    speechLevel: opts.speechLevel,
    isSpeaking: opts.isSpeaking,
  });

  if (!rendered3D) {
    drawCartoonScene({
      ctx: opts.ctx,
      w: opts.w,
      h: opts.h,
      spec,
      sceneTime: opts.sceneTime,
      sceneProgress: opts.sceneProgress,
      sceneIndex: opts.sceneIndex,
      accentHex: opts.accentHex,
      speechLevel: opts.speechLevel,
      isSpeaking: opts.isSpeaking,
    });
  }
}
