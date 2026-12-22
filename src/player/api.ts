import type { GuidedBridge } from './guided';
import type { Player } from './types';

/** The live mount state the transport surface reads. */
export interface PlayerApiHost {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  reset(): void;
  destroy(): void;
  time(): number;
  playing(): boolean;
  guided(): GuidedBridge | null;
}

/**
 * The transport object returned by mount. Guided members are defined only
 * when the mount created a guided bridge, so a plain player keeps the 0.2
 * shape. Properties read the live state rather than a snapshot.
 */
export function createPlayerApi(host: PlayerApiHost): Player {
  const api: Player = {
    play: host.play,
    pause: host.pause,
    seek: host.seek,
    reset: host.reset,
    destroy: host.destroy,
    time: 0,
    playing: false
  };

  const bridge = host.guided();
  if (bridge) {
    api.replay = () => bridge.replay();
    api.retry = () => bridge.retry();
    api.setPacing = (value) => bridge.setPacing(value);
    api.submit = (index) => bridge.submit(index);
    api.reveal = () => bridge.reveal();
    api.complete = () => bridge.complete();
    api.continue = () => bridge.continue();
  }

  const properties: PropertyDescriptorMap = {
    time: {
      enumerable: true,
      get: () => host.time()
    },
    playing: {
      enumerable: true,
      get: () => host.playing()
    }
  };
  if (bridge) {
    properties.pacing = {
      enumerable: true,
      get: () => host.guided()?.engine.pacing ?? null
    };
    properties.active = {
      enumerable: true,
      get: () => host.guided()?.activeIndex() ?? null
    };
    properties.checkpoints = {
      enumerable: true,
      get: () => host.guided()?.engine.checkpoints ?? []
    };
    properties.canContinue = {
      enumerable: true,
      get: () => Boolean(host.guided()?.engine.canContinue)
    };
  }
  Object.defineProperties(api, properties);

  return api;
}
