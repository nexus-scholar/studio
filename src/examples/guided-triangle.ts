/**
 * Triangle-area guided scene.
 *
 * One height value drives the picture, the readout and the checkpoint target.
 * While an interaction owns the picture, pointer and keyboard input change
 * that value; closing the interaction returns to the authored timeline pose.
 * The player owns time and progress, so this module never advances either.
 */
import type { GuidedCheckpointSnapshot, GuidedScene } from './player-api';

export const DURATION = 8;
const BASE = 4;
const UNIT = 64;
const CENTER_X = 240;
const BASE_Y = 400;
const BASE_LEFT = CENTER_X - (BASE * UNIT) / 2;
const BASE_RIGHT = CENTER_X + (BASE * UNIT) / 2;
const MIN_HEIGHT = 1;
const MAX_HEIGHT = 3.5;
const STEP = 0.1;
const BIG_STEP = 0.5;
const TARGET_AREA = 6;
const TOLERANCE = 0.05;
const SNAP_STEPS_PER_UNIT = 20;

export interface TriangleElements {
  readonly svg: SVGSVGElement;
  readonly apex: SVGGElement;
  readonly triangle: SVGPolygonElement;
  readonly heightLine: SVGLineElement;
  readonly heightLabel: SVGTextElement;
  readonly heightValue: SVGElement;
  readonly areaValue: SVGElement;
  readonly targetValue: SVGElement;
  readonly targetGroup: SVGGElement;
  readonly status: HTMLOutputElement;
}

export interface TriangleSceneDeps {
  readonly elements: TriangleElements;
  /** Pause the host player; the scene is created before the player exists. */
  readonly pausePlayer: () => void;
}

interface InteractionRecord {
  readonly token: number;
  readonly done: () => void;
  completed: boolean;
}

interface TriangleState {
  time: number;
  reducedMotion: boolean;
  simHeight: number | null;
  interaction: InteractionRecord | null;
  interactionToken: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function snap(value: number): number {
  return Math.round(value * SNAP_STEPS_PER_UNIT) / SNAP_STEPS_PER_UNIT;
}

export function areaOf(height: number): number {
  return 2 * height;
}

export function heightAt(seconds: number): number {
  return 1 + seconds / 4;
}

function apexY(height: number): number {
  return BASE_Y - height * UNIT;
}

export function createTriangleScene({ elements, pausePlayer }: TriangleSceneDeps): GuidedScene {
  const {
    svg,
    apex,
    triangle,
    heightLine,
    heightLabel,
    heightValue,
    areaValue,
    targetValue,
    targetGroup,
    status,
  } = elements;

  const state: TriangleState = {
    time: 0,
    reducedMotion: false,
    simHeight: null,
    interaction: null,
    interactionToken: 0,
  };
  let pointerId: number | null = null;

  function currentHeight(): number {
    return state.simHeight ?? heightAt(state.time);
  }

  function render(height: number, showTarget: boolean): void {
    const y = apexY(height);
    const area = areaOf(height);
    const matched = Math.abs(area - TARGET_AREA) <= TOLERANCE;
    const interaction = state.interaction;

    triangle.setAttribute(
      'points',
      `${BASE_LEFT},${BASE_Y} ${BASE_RIGHT},${BASE_Y} ${CENTER_X},${y.toFixed(2)}`,
    );
    heightLine.setAttribute('y2', y.toFixed(2));
    heightLabel.textContent = `h = ${height.toFixed(2)}`;
    apex.setAttribute('transform', `translate(${CENTER_X} ${y.toFixed(2)})`);
    heightValue.textContent = height.toFixed(2);
    areaValue.textContent = area.toFixed(2);

    targetGroup.setAttribute('data-visible', showTarget ? 'true' : 'false');
    apex.setAttribute('data-active', showTarget ? 'true' : 'false');

    let valueText = `Height ${height.toFixed(2)} units, area ${area.toFixed(2)} square units`;
    if (showTarget) {
      valueText += matched ? ', target reached' : ', target area 6';
      if (matched) targetValue.textContent = 'target reached ✓';
      else if (interaction?.completed) targetValue.textContent = 'continue available';
      else targetValue.textContent = 'target 6.00';
    } else {
      targetValue.textContent = '';
    }
    targetValue.classList.toggle('is-reached', matched || !!interaction?.completed);
    apex.setAttribute('aria-valuenow', height.toFixed(2));
    apex.setAttribute('aria-valuetext', valueText);
  }

  function renderAuthored(seconds: number, reducedMotion: boolean): void {
    const shown = reducedMotion ? Math.floor(seconds / 2) * 2 : seconds;
    render(heightAt(clamp(shown, 0, DURATION)), false);
  }

  function checkTarget(token: number): void {
    const interaction = state.interaction;
    if (!interaction || interaction.token !== token || interaction.completed) return;
    if (Math.abs(areaOf(currentHeight()) - TARGET_AREA) > TOLERANCE) return;
    interaction.completed = true;
    status.textContent = 'Target reached. Area 6.00. Continue is available.';
    render(currentHeight(), true);
    interaction.done();
  }

  function setHeight(next: number): void {
    if (state.simHeight === null) state.simHeight = heightAt(state.time);
    state.simHeight = snap(clamp(next, MIN_HEIGHT, MAX_HEIGHT));
    render(state.simHeight, state.interaction !== null);
    if (state.interaction) checkTarget(state.interaction.token);
  }

  function toSvgPoint(clientX: number, clientY: number): DOMPoint | null {
    const matrix = svg.getScreenCTM();
    if (!matrix || typeof svg.createSVGPoint !== 'function') return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    return point.matrixTransform(matrix.inverse());
  }

  function moveFromPointer(event: PointerEvent): void {
    const point = toSvgPoint(event.clientX, event.clientY);
    if (!point) return;
    setHeight((BASE_Y - point.y) / UNIT);
  }

  function endPointer(): void {
    if (pointerId === null) return;
    try {
      if (apex.hasPointerCapture(pointerId)) apex.releasePointerCapture(pointerId);
    } catch {
      // Pointer capture is best effort.
    }
    pointerId = null;
  }

  apex.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    apex.focus({ preventScroll: true });
    pausePlayer();
    pointerId = event.pointerId;
    try {
      apex.setPointerCapture(event.pointerId);
    } catch {
      // Optional: dragging still follows pointermove without capture.
    }
    moveFromPointer(event);
  });

  apex.addEventListener('pointermove', (event) => {
    if (pointerId === null || event.pointerId !== pointerId) return;
    event.preventDefault();
    moveFromPointer(event);
  });

  apex.addEventListener('pointerup', (event) => {
    if (event.pointerId === pointerId) endPointer();
  });
  apex.addEventListener('pointercancel', endPointer);
  apex.addEventListener('lostpointercapture', endPointer);

  apex.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const current = currentHeight();
    let next: number | null = null;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = current + STEP;
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = current - STEP;
    else if (event.key === 'PageUp') next = current + BIG_STEP;
    else if (event.key === 'PageDown') next = current - BIG_STEP;
    else if (event.key === 'Home') next = MIN_HEIGHT;
    else if (event.key === 'End') next = MAX_HEIGHT;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    pausePlayer();
    setHeight(next);
  });

  return {
    duration: DURATION,

    draw(seconds, settings) {
      state.time = clamp(seconds || 0, 0, DURATION);
      state.reducedMotion = settings.reducedMotion;
      if (state.interaction) return;
      renderAuthored(state.time, state.reducedMotion);
    },

    reset() {
      state.interaction = null;
      state.interactionToken += 1;
      state.simHeight = null;
      state.time = 0;
      endPointer();
      status.textContent = '';
      renderAuthored(0, state.reducedMotion);
    },

    beginInteraction(checkpoint: GuidedCheckpointSnapshot, done: () => void): (() => void) | undefined {
      if (checkpoint.kind !== 'interaction') return undefined;
      const height = state.simHeight ?? heightAt(state.time);
      state.simHeight = height;
      const token = ++state.interactionToken;
      state.interaction = { token, done, completed: false };
      render(height, true);
      const timer = window.setTimeout(() => {
        if (state.interaction?.token === token) checkTarget(token);
      }, 0);
      return () => {
        window.clearTimeout(timer);
        if (!state.interaction || state.interaction.token !== token) return;
        state.interaction = null;
        state.interactionToken += 1;
        endPointer();
        renderAuthored(state.time, state.reducedMotion);
      };
    },
  };
}
