/*
 * Focus ownership for the guided checkpoint panel.
 *
 * The panel leads tab order, but focus belongs to the stage when a checkpoint
 * closes. This module tracks whether the panel had to make the stage focusable
 * so destroy can undo exactly that change and nothing else.
 */
import { closestSafe, focusElement } from './dom';

export interface PanelFocus {
  /** Whether the element is inside the panel and currently focusable. */
  isUsable(element: Element | null): boolean;
  /** Move focus to the stage, making it focusable when necessary. */
  focusStage(): void;
  /** Undo a tabindex this panel added, unless the stage keeps focus. */
  release(): void;
}

export function createPanelFocus(
  root: HTMLElement,
  panel: HTMLElement,
  doc: Document,
): PanelFocus {
  let addedRootTabIndex = false;

  function focusStage(): void {
    if (!root || typeof root.focus !== 'function') return;
    focusElement(root);
    if (doc.activeElement === root) return;
    // Standalone stages may not be focusable yet; the player normally
    // supplies a tabindex. Add one only when this panel had to.
    if (
      typeof root.setAttribute === 'function' &&
      typeof root.hasAttribute === 'function' &&
      !root.hasAttribute('tabindex')
    ) {
      try {
        root.setAttribute('tabindex', '-1');
        addedRootTabIndex = true;
        focusElement(root);
      } catch {
        // The stage stays as it was.
      }
    }
  }

  function isUsable(element: Element | null): boolean {
    if (!element || !panel.contains(element)) return false;
    if (element.hasAttribute('disabled')) return false;
    return !closestSafe(element, '[hidden]');
  }

  function release(): void {
    if (!addedRootTabIndex) return;
    if (doc.activeElement === root) return;
    if (typeof root.removeAttribute !== 'function') return;
    try {
      root.removeAttribute('tabindex');
      addedRootTabIndex = false;
    } catch {
      // The stage keeps its attribute.
    }
  }

  return { isUsable, focusStage, release };
}
