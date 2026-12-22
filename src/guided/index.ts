/*
 * Studio guided experiences engine entry point.
 *
 *   const engine = StudioGuided.create(guidedConfig, sceneDuration);
 *
 * Exported as a module for bundlers and installed as window.StudioGuided in
 * the browser. Checkpoint status values in the snapshots returned by
 * `checkpoints`:
 *   pending   not opened yet (a previous response may still be present)
 *   open      panel open, not resolved
 *   resolved  panel open and resolved (expected choice, reveal or complete)
 *   complete  closed after resolution or acknowledgement
 *   skipped   closed unresolved (optional, or presenter-led continue)
 */
import { createExperience } from './engine';
import type { GuidedConfig, GuidedEngine, GuidedNamespace } from './types';

/** Create a guided engine for a config and a positive scene duration. */
export function create(config: GuidedConfig, duration: number): GuidedEngine {
  return createExperience(config, duration);
}

const namespace: GuidedNamespace = { create };

if (typeof window !== 'undefined' && typeof window.document === 'object') {
  window.StudioGuided = namespace;
}
