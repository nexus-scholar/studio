/**
 * Guided triangle-area example.
 *
 * This entry owns the document wiring: it reads the markup, builds the
 * triangle scene and mounts the player with the authored checkpoint script.
 * The geometry and interaction live in guided-triangle.ts.
 */
import type { GuidedPacing, GuidedPlayer } from '../player';
import { queryRequired } from './dom';
import { GUIDED_CHECKPOINTS } from './guided-checkpoints';
import { createTriangleScene, type TriangleElements } from './guided-triangle';
import { mountGuided, publishPlayer } from './studio';

function isPacing(value: string): value is GuidedPacing {
  return value === 'selfPaced' || value === 'presenterLed';
}

function readTriangleElements(): TriangleElements {
  return {
    svg: queryRequired<SVGSVGElement>(document, '#scene'),
    apex: queryRequired<SVGGElement>(document, '#apex'),
    triangle: queryRequired<SVGPolygonElement>(document, '#triangle'),
    heightLine: queryRequired<SVGLineElement>(document, '#height-line'),
    heightLabel: queryRequired<SVGTextElement>(document, '#height-label'),
    heightValue: queryRequired<SVGElement>(document, '#height-value'),
    areaValue: queryRequired<SVGElement>(document, '#area-value'),
    targetValue: queryRequired<SVGElement>(document, '#target-value'),
    targetGroup: queryRequired<SVGGElement>(document, '#target-group'),
    status: queryRequired<HTMLOutputElement>(document, '#status'),
  };
}

export function startGuidedExample(): GuidedPlayer {
  const stage = queryRequired<HTMLElement>(document, '#stage');
  const pacing = queryRequired<HTMLSelectElement>(document, '#pacing');
  const elements = readTriangleElements();
  let player: GuidedPlayer | null = null;

  const scene = createTriangleScene({
    elements,
    pausePlayer: () => {
      player?.pause();
    },
  });

  player = mountGuided(stage, scene, {
    mode: 'animation',
    motion: 'auto',
    guided: {
      pacing: 'selfPaced',
      checkpoints: GUIDED_CHECKPOINTS,
    },
  });
  publishPlayer(player);
  pacing.value = player.pacing;

  pacing.addEventListener('change', () => {
    if (isPacing(pacing.value)) player?.setPacing(pacing.value);
    if (player) pacing.value = player.pacing;
    elements.status.textContent =
      `Pacing: ${pacing.value === 'presenterLed' ? 'Presenter-led' : 'Self-paced'}.`;
  });

  return player;
}

startGuidedExample();
