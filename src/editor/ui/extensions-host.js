import { EXTENSIONS } from '../extensions/index.js';
import { createExtensionsHost as createSharedHost } from '../../shared/ui/extensions-host.js';
import { createGroupValues } from './extensions-group-values.js';
import { createAddons } from './addons.js';

export { tabValue, disabledIds } from '../../shared/ui/extensions-host.js';
export const list = [...EXTENSIONS];
export const addons = createAddons(list);

export async function createExtensionsHost(ctx, opts = {}) {
  await addons.start(ctx.config?.api?.addons);
  return createSharedHost(ctx, { list, groupValues: createGroupValues, ...opts });
}
