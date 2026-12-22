import { scope } from './globals';
import { mount } from './mount';
import type { StudioNamespace } from './types';

const previous: StudioNamespace =
  scope.Studio && typeof scope.Studio === 'object' ? scope.Studio : {};
const studio: StudioNamespace = {};
for (const key of Object.keys(previous)) studio[key] = previous[key];
studio.mount = mount;
scope.Studio = studio;

export { mount } from './mount';
export type * from './labels';
export type * from './types';
