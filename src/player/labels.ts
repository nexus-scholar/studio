export const DEFAULT_LABELS = {
  play: 'Play',
  pause: 'Pause',
  reset: 'Reset',
  fullscreen: 'Fullscreen',
  exitFullscreen: 'Exit fullscreen',
  seek: 'Seek',
  motion: 'Motion',
  motionAuto: 'Auto',
  motionSmooth: 'Smooth',
  motionReduced: 'Reduced',
  controls: 'Player controls'
} as const;

export type LabelKey = keyof typeof DEFAULT_LABELS;

export interface LabelAliases {
  fullscreenExit?: string;
  auto?: string;
  smooth?: string;
  reduced?: string;
}

export type LabelOverrides = Partial<Record<LabelKey, string>> &
  LabelAliases &
  Record<string, string | undefined>;

/** Merge defaults, overrides and the short alias keys into one plain map. */
export function resolveLabels(overrides?: LabelOverrides): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(DEFAULT_LABELS)) labels[key] = value;

  if (overrides && typeof overrides === 'object') {
    for (const key of Object.keys(overrides)) {
      const value = overrides[key];
      if (value !== undefined) labels[key] = String(value);
    }
  }

  if (!overrides?.exitFullscreen && overrides?.fullscreenExit) {
    labels.exitFullscreen = String(overrides.fullscreenExit);
  }
  if (!overrides?.motionAuto && overrides?.auto) labels.motionAuto = String(overrides.auto);
  if (!overrides?.motionSmooth && overrides?.smooth) labels.motionSmooth = String(overrides.smooth);
  if (!overrides?.motionReduced && overrides?.reduced) labels.motionReduced = String(overrides.reduced);

  return labels;
}
