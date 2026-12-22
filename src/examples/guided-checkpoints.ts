/** Authored checkpoint script for the guided triangle example. */
import type { GuidedCheckpoint } from './player-api';

export const GUIDED_CHECKPOINTS: readonly GuidedCheckpoint[] = [
  {
    at: 2,
    kind: 'pause',
    prompt: 'The base stays 4. Area = ½ × base × height.',
  },
  {
    at: 4,
    kind: 'response',
    prompt: 'The height doubles from 2 to 4. What happens to the area?',
    options: ['It stays 4', 'It doubles to 8', 'It quadruples to 16'],
    expectedIndex: 1,
    explain: 'With a fixed base of 4, the area is twice the height.',
  },
  {
    at: 6,
    kind: 'interaction',
    prompt: 'Drag the apex or use the arrow keys until the area is 6.',
  },
];
