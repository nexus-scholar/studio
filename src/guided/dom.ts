/*
 * Small, defensive DOM helpers shared by the checkpoint panel.
 *
 * Every helper is best effort: a hostile or detached document must never turn
 * a focus or attribute operation into an exception.
 */

/** Show or hide an element with the hidden attribute. */
export function setHidden(element: Element | null | undefined, hidden: boolean): void {
  if (!element) return;
  if (hidden) element.setAttribute('hidden', '');
  else element.removeAttribute('hidden');
}

/** closest() that tolerates missing methods and bad selectors. */
export function closestSafe(
  element: Element | null | undefined,
  selector: string,
): Element | null {
  if (!element || typeof element.closest !== 'function') return null;
  try {
    return element.closest(selector);
  } catch {
    return null;
  }
}

type FocusableElement = HTMLElement | SVGElement;

function isFocusable(element: Element | null | undefined): element is FocusableElement {
  return element instanceof HTMLElement || element instanceof SVGElement;
}

/** Focus without scrolling, falling back when FocusOptions are unsupported. */
export function focusElement(element: Element | null | undefined): void {
  if (!isFocusable(element)) return;
  try {
    element.focus({ preventScroll: true });
  } catch {
    try {
      element.focus();
    } catch {
      // Focus is best effort.
    }
  }
}
