/**
 * Interactive coordinate grid.
 *
 * The scene owns the point: dragging and arrow keys update one position
 * record, and the player only supplies reset/fullscreen controls. Percentages
 * keep the point aligned with the grid at every viewport size.
 */
import type { InteractiveScene, Player } from '../player';
import { queryRequired } from './dom';
import { mountPlayer, publishPlayer } from './studio';

const HOME = { x: 50, y: 50 } as const;
const ARROW_STEP = 2;
const LARGE_STEP = 10;
const PERCENT_MAX = 100;

interface Point {
  x: number;
  y: number;
}

export interface InteractiveElements {
  readonly stage: HTMLElement;
  readonly point: HTMLElement;
  readonly coords: HTMLElement;
}

function clampPercent(value: number): number {
  return Math.min(PERCENT_MAX, Math.max(0, value));
}

function directionFor(key: string, step: number): readonly [number, number] | null {
  switch (key) {
    case 'ArrowRight': return [step, 0];
    case 'ArrowLeft': return [-step, 0];
    case 'ArrowUp': return [0, -step];
    case 'ArrowDown': return [0, step];
    default: return null;
  }
}

export function createInteractiveScene({ stage, point, coords }: InteractiveElements): InteractiveScene {
  let position: Point = { x: HOME.x, y: HOME.y };
  let dragId: number | null = null;

  function render(): void {
    point.style.left = `${position.x}%`;
    point.style.top = `${position.y}%`;
    coords.textContent = `(${Math.round(position.x - 50)}, ${Math.round(50 - position.y)})`;
  }

  function moveTo(clientX: number, clientY: number): void {
    const rect = stage.getBoundingClientRect();
    position = {
      x: clampPercent((clientX - rect.left) / rect.width * 100),
      y: clampPercent((clientY - rect.top) / rect.height * 100),
    };
    render();
  }

  point.addEventListener('keydown', (event) => {
    const direction = directionFor(event.key, event.shiftKey ? LARGE_STEP : ARROW_STEP);
    if (!direction) return;
    event.preventDefault();
    position = {
      x: clampPercent(position.x + direction[0]),
      y: clampPercent(position.y + direction[1]),
    };
    render();
  });

  point.addEventListener('pointerdown', (event) => {
    dragId = event.pointerId;
    try {
      point.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best effort; dragging still follows pointermove.
    }
    point.focus({ preventScroll: true });
    moveTo(event.clientX, event.clientY);
    event.preventDefault();
  });

  point.addEventListener('pointermove', (event) => {
    if (event.pointerId === dragId) moveTo(event.clientX, event.clientY);
  });

  function endDrag(event: PointerEvent): void {
    if (event.pointerId !== dragId) return;
    dragId = null;
    try {
      if (point.hasPointerCapture(event.pointerId)) point.releasePointerCapture(event.pointerId);
    } catch {
      // The browser may have released capture already.
    }
  }

  point.addEventListener('pointerup', endDrag);
  point.addEventListener('pointercancel', endDrag);

  render();
  return {
    reset() {
      position = { x: HOME.x, y: HOME.y };
      dragId = null;
      render();
    },
  };
}

export function startInteractiveExample(): Player {
  const stage = queryRequired<HTMLElement>(document, '#stage');
  const point = queryRequired<HTMLElement>(document, '#point');
  const coords = queryRequired<HTMLOutputElement>(document, '#coords');
  const player = mountPlayer(stage, createInteractiveScene({ stage, point, coords }), {
    mode: 'interactive',
    labels: {
      reset: 'إِعَادَةُ الضَّبْطِ',
      fullscreen: 'مِلْءُ الشَّاشَةِ',
      exitFullscreen: 'الْخُرُوجُ مِنْ مِلْءِ الشَّاشَةِ',
    },
  });
  publishPlayer(player);
  return player;
}

startInteractiveExample();
