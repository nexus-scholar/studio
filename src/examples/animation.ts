/**
 * Geometric animation example.
 *
 * The scene is a pure function of the requested time: the player owns the
 * clock, and every drawing helper below derives its values from the seconds
 * it is given. The canvas is sized in device pixels but drawn in CSS pixels,
 * so resize and draw share one viewport record.
 */
import type { AnimationScene, Player } from '../player';
import { queryRequired } from './dom';
import type { MotionHelpers } from './motion';
import { mountPlayer, publishPlayer } from './studio';

const DURATION_SECONDS = 12;
const PHASE_SECONDS = 3;
const SPOKE_COUNT = 12;
const PHASES = ['Origin', 'Rotation', 'Expansion', 'Return'] as const;

interface Viewport {
  readonly width: number;
  readonly height: number;
}

interface FrameGeometry {
  readonly centerX: number;
  readonly centerY: number;
  readonly unit: number;
  readonly expand: number;
  readonly angle: number;
  readonly progress: number;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('animation: a 2D canvas context is required');
  return context;
}

export function phaseLabel(seconds: number, motion: MotionHelpers): string {
  const index = motion.clamp(Math.floor(seconds / PHASE_SECONDS), 0, PHASES.length - 1);
  return PHASES[index] ?? PHASES[0];
}

/** Match the backing store to the CSS box, capped at 2x device pixels. */
export function sizeCanvas(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): Viewport {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { width, height };
}

export function tracePolygon(
  context: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  radius: number,
  sides: number,
  rotation: number,
): void {
  context.beginPath();
  for (let i = 0; i < sides; i++) {
    const angle = rotation + i * Math.PI * 2 / sides;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    if (i) context.lineTo(x, y);
    else context.moveTo(x, y);
  }
  context.closePath();
}

function frameGeometry(viewport: Viewport, seconds: number, motion: MotionHelpers): FrameGeometry {
  const progress = motion.progress(seconds, 0, DURATION_SECONDS);
  return {
    centerX: viewport.width / 2,
    centerY: viewport.height / 2,
    unit: Math.min(viewport.width, viewport.height),
    expand: motion.lerp(0.78, 1.12, (1 - Math.cos(progress * Math.PI * 2)) / 2),
    angle: seconds * 0.55,
    progress,
  };
}

function drawBackground(context: CanvasRenderingContext2D, viewport: Viewport, progress: number): void {
  context.fillStyle = `hsl(${228 + 14 * Math.sin(progress * Math.PI * 2)}, 48%, 10%)`;
  context.fillRect(0, 0, viewport.width, viewport.height);
  context.fillStyle = 'rgba(255,255,255,.09)';
  for (let x = 24; x < viewport.width; x += 44) {
    for (let y = 24; y < viewport.height; y += 44) context.fillRect(x, y, 2, 2);
  }
}

function drawSpokes(context: CanvasRenderingContext2D, geometry: FrameGeometry, seconds: number): void {
  context.strokeStyle = 'rgba(226,232,240,.45)';
  context.lineWidth = 2;
  for (let i = 0; i < SPOKE_COUNT; i++) {
    const angle = i * Math.PI / 6;
    const inner = geometry.unit * 0.40 * geometry.expand;
    const outer = inner + (i === Math.floor(seconds) % SPOKE_COUNT ? 14 : 7);
    context.beginPath();
    context.moveTo(
      geometry.centerX + Math.cos(angle) * inner,
      geometry.centerY + Math.sin(angle) * inner,
    );
    context.lineTo(
      geometry.centerX + Math.cos(angle) * outer,
      geometry.centerY + Math.sin(angle) * outer,
    );
    context.stroke();
  }
}

function drawOrbit(context: CanvasRenderingContext2D, geometry: FrameGeometry): void {
  context.strokeStyle = '#93c5fd';
  context.lineWidth = Math.max(2, geometry.unit * 0.012);
  context.beginPath();
  context.arc(
    geometry.centerX,
    geometry.centerY,
    geometry.unit * 0.34 * geometry.expand,
    geometry.angle,
    geometry.angle + Math.PI * 1.35,
  );
  context.stroke();
}

function drawShapes(context: CanvasRenderingContext2D, geometry: FrameGeometry): void {
  // Hexagon.
  tracePolygon(
    context,
    geometry.centerX,
    geometry.centerY,
    geometry.unit * 0.27 * geometry.expand,
    6,
    -geometry.angle * 0.7 - Math.PI / 2,
  );
  context.fillStyle = 'rgba(244,114,182,.20)';
  context.fill();
  context.strokeStyle = '#f472b6';
  context.lineWidth = Math.max(2, geometry.unit * 0.009);
  context.stroke();

  // Triangle; keeps the hexagon stroke width, like the original drawing.
  tracePolygon(
    context,
    geometry.centerX,
    geometry.centerY,
    geometry.unit * 0.17 * geometry.expand,
    3,
    geometry.angle * 1.3,
  );
  context.fillStyle = 'rgba(45,212,191,.28)';
  context.fill();
  context.strokeStyle = '#2dd4bf';
  context.stroke();

  // Center dot.
  context.beginPath();
  context.arc(
    geometry.centerX,
    geometry.centerY,
    geometry.unit * (0.035 + 0.03 * geometry.expand),
    0,
    Math.PI * 2,
  );
  context.fillStyle = '#fbbf24';
  context.fill();
  context.strokeStyle = '#fff';
  context.stroke();
}

function drawOrbitDots(context: CanvasRenderingContext2D, geometry: FrameGeometry): void {
  for (let i = 0; i < 6; i++) {
    const angle = geometry.angle * 1.8 + i * Math.PI / 3;
    const radius = geometry.unit * 0.34 * geometry.expand;
    context.beginPath();
    context.arc(
      geometry.centerX + Math.cos(angle) * radius,
      geometry.centerY + Math.sin(angle) * radius,
      geometry.unit * 0.012 + (i % 2) * geometry.unit * 0.008,
      0,
      Math.PI * 2,
    );
    context.fillStyle = i % 2 ? '#ffffff' : '#93c5fd';
    context.fill();
  }
}

function drawCaption(
  context: CanvasRenderingContext2D,
  unit: number,
  seconds: number,
  phase: string,
): void {
  context.textAlign = 'left';
  context.fillStyle = '#e5e7eb';
  context.font = `600 ${Math.max(14, unit * 0.028)}px system-ui, sans-serif`;
  context.fillText('GEOMETRY IN MOTION', 24, 38);
  context.fillStyle = 'rgba(229,231,235,.72)';
  context.font = `${Math.max(12, unit * 0.020)}px system-ui, sans-serif`;
  context.fillText(`${phase} · ${seconds.toFixed(1)}s / ${DURATION_SECONDS}s`, 24, 62);
}

export function drawAnimationFrame(
  context: CanvasRenderingContext2D,
  viewport: Viewport,
  seconds: number,
  motion: MotionHelpers,
): void {
  const geometry = frameGeometry(viewport, seconds, motion);
  drawBackground(context, viewport, geometry.progress);
  drawSpokes(context, geometry, seconds);
  drawOrbit(context, geometry);
  drawShapes(context, geometry);
  drawOrbitDots(context, geometry);
  drawCaption(context, geometry.unit, seconds, phaseLabel(seconds, motion));
}

export function createAnimationScene(stage: HTMLElement, canvas: HTMLCanvasElement): AnimationScene {
  const context = context2d(canvas);
  const motion: MotionHelpers = window.StudioMotion;
  let viewport: Viewport = { width: 0, height: 0 };

  function applySize(width: number, height: number): void {
    viewport = sizeCanvas(canvas, context, width, height);
  }

  function ensureSize(): void {
    if (viewport.width && viewport.height) return;
    applySize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
  }

  return {
    duration: DURATION_SECONDS,
    resize(width, height) {
      applySize(width, height);
    },
    draw(seconds, { reducedMotion }) {
      ensureSize();
      // Stepped poses in reduced motion; the same duration and layout.
      const t = reducedMotion
        ? motion.clamp(Math.floor(seconds / PHASE_SECONDS) * PHASE_SECONDS, 0, DURATION_SECONDS)
        : seconds;
      drawAnimationFrame(context, viewport, t, motion);
    },
  };
}

export function startAnimationExample(): Player {
  const stage = queryRequired<HTMLElement>(document, '#stage');
  const canvas = queryRequired<HTMLCanvasElement>(stage, 'canvas');
  const player = mountPlayer(stage, createAnimationScene(stage, canvas), { mode: 'animation' });
  publishPlayer(player);
  return player;
}

startAnimationExample();
