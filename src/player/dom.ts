export interface ClosestLike {
  closest?: (selector: string) => Element | null;
}

export interface RejectionLike {
  catch(onRejected: () => void): unknown;
}

interface LegacyFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface LegacyFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/** `closest` without assuming the target belongs to this realm. */
export function closestSafe(target: EventTarget | null, selector: string): Element | null {
  const candidate = target as (EventTarget & ClosestLike) | null;
  if (!candidate || typeof candidate.closest !== 'function') return null;
  try {
    return candidate.closest(selector);
  } catch {
    return null;
  }
}

export function containsNode(parent: Node, child: EventTarget | null): boolean {
  if (!child) return false;
  try {
    return parent.contains(child as Node);
  } catch {
    return false;
  }
}

export function addListener(
  target: EventTarget,
  type: string,
  handler: EventListener,
  options?: AddEventListenerOptions | boolean
): void {
  try {
    target.addEventListener(type, handler, options);
  } catch {
    try {
      target.addEventListener(type, handler);
    } catch {
      // Listener support is best effort; the player stays usable.
    }
  }
}

export function removeListener(target: EventTarget, type: string, handler: EventListener): void {
  try {
    target.removeEventListener(type, handler);
  } catch {
    // Removing an already-missing listener is harmless.
  }
}

/** Swallow a rejected fullscreen promise without hiding synchronous errors. */
export function swallowRejection(result: unknown): void {
  if (!result || typeof result !== 'object') return;
  const candidate = result as Partial<RejectionLike>;
  if (typeof candidate.catch === 'function') candidate.catch(() => {});
}

export function isFullscreen(doc: Document): boolean {
  const legacy = doc as LegacyFullscreenDocument;
  return Boolean(doc.fullscreenElement || legacy.webkitFullscreenElement);
}

export function toggleFullscreen(doc: Document, element: HTMLElement): void {
  const legacyDoc = doc as LegacyFullscreenDocument;
  const legacyElement = element as LegacyFullscreenElement;
  try {
    if (isFullscreen(doc)) {
      if (typeof doc.exitFullscreen === 'function') swallowRejection(doc.exitFullscreen());
      else if (typeof legacyDoc.webkitExitFullscreen === 'function') {
        swallowRejection(legacyDoc.webkitExitFullscreen());
      }
    } else if (typeof element.requestFullscreen === 'function') {
      swallowRejection(element.requestFullscreen());
    } else if (typeof legacyElement.webkitRequestFullscreen === 'function') {
      swallowRejection(legacyElement.webkitRequestFullscreen());
    }
  } catch {
    // Fullscreen can be denied (permissions/iframe); controls stay usable.
  }
}

export function focusElement(element: HTMLElement | null): void {
  if (!element || typeof element.focus !== 'function') return;
  try {
    element.focus({ preventScroll: true });
  } catch {
    try {
      element.focus();
    } catch {
      // A detached or inert element cannot take focus.
    }
  }
}
