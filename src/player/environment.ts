import { addListener, removeListener, toggleFullscreen as toggleFullscreenPreference } from './dom';
import { scope } from './globals';

export interface StageEnvironmentHandlers {
  fullscreenChange(): void;
  motionPreferenceChange(): void;
  resize(width: number, height: number): void;
}

export interface StageEnvironment {
  readonly reducedMotion: boolean;
  measure(): void;
  toggleFullscreen(): void;
  destroy(): void;
}

export function resolveDocument(root: HTMLElement): Document {
  const doc = root.ownerDocument || scope.document;
  if (!doc || typeof doc.createElement !== 'function') {
    throw new TypeError('Studio.mount: root must belong to a document');
  }
  return doc;
}

/**
 * Document and stage listeners owned by one player instance: the reduced
 * motion preference, fullscreen changes and size changes. destroy() removes
 * everything it added and is safe to call twice.
 */
export function createStageEnvironment(
  root: HTMLElement,
  doc: Document,
  handlers: StageEnvironmentHandlers
): StageEnvironment {
  let media: MediaQueryList | null = null;
  try {
    if (typeof scope.matchMedia === 'function') {
      media = scope.matchMedia('(prefers-reduced-motion: reduce)');
    }
  } catch {
    media = null;
  }

  function onFullscreenChange(): void {
    handlers.fullscreenChange();
  }

  function onMediaChange(): void {
    handlers.motionPreferenceChange();
  }

  function measure(): void {
    let rect: DOMRect | null = null;
    try {
      rect = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null;
    } catch {
      rect = null;
    }
    handlers.resize(root.clientWidth || (rect && rect.width) || 0, root.clientHeight || (rect && rect.height) || 0);
  }

  function onWindowResize(): void {
    measure();
  }

  addListener(doc, 'fullscreenchange', onFullscreenChange);
  addListener(doc, 'webkitfullscreenchange', onFullscreenChange);
  if (media) {
    try {
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onMediaChange);
      else if (typeof media.addListener === 'function') media.addListener(onMediaChange);
    } catch {
      // A media query without listener support keeps its initial value.
    }
  }

  let resizeObserver: ResizeObserver | null = null;
  const Observer = scope.ResizeObserver;
  if (typeof Observer === 'function') {
    try {
      resizeObserver = new Observer((entries) => {
        const entry = entries[0];
        if (entry && entry.contentRect) handlers.resize(entry.contentRect.width, entry.contentRect.height);
        else measure();
      });
      resizeObserver.observe(root);
    } catch {
      resizeObserver = null;
    }
  }
  if (!resizeObserver && typeof scope.addEventListener === 'function') {
    scope.addEventListener('resize', onWindowResize);
  }

  let destroyed = false;

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    removeListener(doc, 'fullscreenchange', onFullscreenChange);
    removeListener(doc, 'webkitfullscreenchange', onFullscreenChange);
    if (media) {
      try {
        if (typeof media.removeEventListener === 'function') media.removeEventListener('change', onMediaChange);
        else if (typeof media.removeListener === 'function') media.removeListener(onMediaChange);
      } catch {
        // The media query may already be gone.
      }
    }
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {
        // The observer may already be disconnected.
      }
      resizeObserver = null;
    }
    if (typeof scope.removeEventListener === 'function') {
      scope.removeEventListener('resize', onWindowResize);
    }
  }

  return {
    get reducedMotion() {
      return Boolean(media && media.matches);
    },
    measure,
    toggleFullscreen(): void {
      toggleFullscreenPreference(doc, root);
    },
    destroy
  };
}
