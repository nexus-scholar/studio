import type {
  StudioGuidedNamespace,
  StudioGuidedPanelNamespace,
  StudioNamespace
} from './types';

/**
 * The host object the classic script used to receive as `global`.
 * Typed locally instead of augmenting `Window`, so the bundle never collides
 * with other scripts that declare their own globals.
 */
export interface StudioScope {
  document?: Document;
  matchMedia?(query: string): MediaQueryList;
  requestAnimationFrame?(callback: FrameRequestCallback): number;
  cancelAnimationFrame?(handle: number): void;
  setTimeout(handler: () => void, timeout?: number): number;
  clearTimeout(handle?: number): void;
  performance?: Performance;
  ResizeObserver?: typeof ResizeObserver;
  addEventListener?(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
  removeEventListener?(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
  Studio?: StudioNamespace;
  StudioGuided?: StudioGuidedNamespace;
  StudioGuidedPanel?: StudioGuidedPanelNamespace;
}

export const scope = globalThis as unknown as StudioScope;
