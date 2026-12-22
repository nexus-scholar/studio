/**
 * The classic-script surface shared by the example pages.
 *
 * The player modules type their host object without augmenting Window, so the
 * examples declare the globals their HTML loads and narrow the mount entry
 * here instead of duplicating the player's types.
 */
import type {
  GuidedConfig,
  GuidedPlayer,
  Player,
  PlayerOptions,
  Scene,
  StudioNamespace,
} from '../player';

declare global {
  interface Window {
    Studio?: StudioNamespace;
    player?: Player;
  }
}

function studioMount(): NonNullable<StudioNamespace['mount']> {
  const mount = window.Studio?.mount;
  if (typeof mount !== 'function') {
    throw new Error('The Studio player script must load before this example');
  }
  return mount;
}

export function mountPlayer(
  root: HTMLElement,
  scene: Scene,
  options?: PlayerOptions | null,
): Player {
  return studioMount()(root, scene, options);
}

export function isGuidedPlayer(player: Player): player is GuidedPlayer {
  return typeof player.replay === 'function'
    && typeof player.retry === 'function'
    && typeof player.setPacing === 'function'
    && typeof player.submit === 'function'
    && typeof player.reveal === 'function'
    && typeof player.complete === 'function'
    && typeof player.continue === 'function'
    && typeof player.pacing === 'string';
}

export function mountGuided(
  root: HTMLElement,
  scene: Scene,
  options: PlayerOptions & { guided: GuidedConfig },
): GuidedPlayer {
  const player = mountPlayer(root, scene, options);
  if (!isGuidedPlayer(player)) {
    throw new Error('The guided player extension must load before this example');
  }
  return player;
}
