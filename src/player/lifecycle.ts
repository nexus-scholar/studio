import type { Player } from './types';

const instances = new WeakMap<HTMLElement, Player>();
// A tabindex the player added and kept (as -1) to hold focus after destroy,
// so the next mount can restore the stage's original tab position.
const autoTabIndex = new WeakMap<HTMLElement, string>();

export function destroyPreviousInstance(root: HTMLElement): void {
  const previous = instances.get(root);
  if (previous && typeof previous.destroy === 'function') previous.destroy();
}

export function registerInstance(root: HTMLElement, player: Player): void {
  instances.set(root, player);
}

export function unregisterInstance(root: HTMLElement, player: Player): void {
  if (instances.get(root) === player) instances.delete(root);
}

/**
 * Make the stage focusable and return whether the author already had a
 * tabindex. Reclaims the -1 marker a previous destroy left behind.
 */
export function acquireStageTabIndex(root: HTMLElement): boolean {
  let rootHadTabIndex = false;
  try {
    rootHadTabIndex = root.hasAttribute('tabindex');
  } catch {
    rootHadTabIndex = false;
  }

  let tabIndexRestored = false;
  const leftoverTabIndex = autoTabIndex.get(root);
  autoTabIndex.delete(root);
  if (leftoverTabIndex !== undefined) {
    let currentTabIndex: string | null = null;
    try {
      currentTabIndex = root.getAttribute('tabindex');
    } catch {
      currentTabIndex = null;
    }
    // Only reclaim the attribute if it is still the one destroy left behind.
    if (currentTabIndex === leftoverTabIndex) {
      rootHadTabIndex = false;
      // Set 0 in place: removing the attribute would blur the kept focus.
      try {
        root.setAttribute('tabindex', '0');
        tabIndexRestored = true;
      } catch {
        try {
          root.removeAttribute('tabindex');
        } catch {
          // A stage without attribute support simply stays unfocusable.
        }
      }
    }
  }

  if (!rootHadTabIndex && !tabIndexRestored) {
    try {
      root.setAttribute('tabindex', '0');
    } catch {
      // A stage without attribute support simply stays unfocusable.
    }
  }

  return rootHadTabIndex;
}

/**
 * Restore the stage's tab position. A focused stage keeps tabindex="-1" (out
 * of the tab order but focusable) and the next mount upgrades it back to 0.
 */
export function releaseStageTabIndex(
  root: HTMLElement,
  rootHadTabIndex: boolean,
  keepFocus: boolean
): void {
  if (rootHadTabIndex) return;
  try {
    if (keepFocus) {
      root.setAttribute('tabindex', '-1');
      autoTabIndex.set(root, '-1');
    } else {
      root.removeAttribute('tabindex');
    }
  } catch {
    // Attribute restoration is best effort.
  }
}
