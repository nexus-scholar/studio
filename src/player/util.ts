import type { Scene } from './types';

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const paddedSecs = secs < 10 ? '0' + secs : String(secs);
  if (hours > 0) {
    const paddedMinutes = minutes < 10 ? '0' + minutes : String(minutes);
    return hours + ':' + paddedMinutes + ':' + paddedSecs;
  }
  return minutes + ':' + paddedSecs;
}

/** Positive finite duration in seconds, or 0 when the scene has none. */
export function sceneDuration(scene: Scene | null | undefined): number {
  const duration = Number(scene?.duration);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}
