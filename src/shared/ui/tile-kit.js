import { onDoubleClick } from './dom.js';
import { t } from './i18n.js';
import { isOpenKey, isDeleteKey, isRenameKey } from './keys.js';
import { createContextMenu } from './context-menu.js';

const TILE_CLASSES = { menu: 'home-menu tool-menu', item: 'home-menu-item tool-menu-item', icon: 'home-menu-icon tool-menu-icon', label: 'home-menu-label', key: 'home-menu-key', arrow: 'home-menu-arrow' };

export function openTileMenu({ x, y, fill, signal }) {
  const runs = new Map();
  const collect = (list) => (icon, label, fn, tone = '', shortcut = '', opts = {}) => {
    const action = opts.action ?? label;
    let items = null;
    if (opts.sub) { items = []; opts.sub(collect(items)); }
    else runs.set(action, fn);
    list.push({ action, icon, iconCls: tone && `is-${tone}`, label: opts.raw ? label : t(label), ...(shortcut && { shortcut }), ...(opts.title && { title: opts.title }), ...(opts.disabled && { disabled: true }), ...(items && { items }) });
  };
  const entries = [];
  fill(collect(entries));
  const ac = new AbortController();
  const menu = createContextMenu({ classes: TILE_CLASSES, subOffset: 1 });
  const element = menu.open(entries, x, y, (action) => runs.get(action)?.(), { extras: false, onClose: () => ac.abort() });
  signal?.addEventListener('abort', () => menu.close(), { signal: ac.signal });
  return { element, close: () => menu.close() };
}

export function wireTile(node, { select, open, menu, remove, rename, signal } = {}) {
  const opts = signal ? { signal } : undefined;
  node.addEventListener('click', () => select?.(), opts);
  if (open) onDoubleClick(node, () => open());
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); select?.(); menu?.(e.clientX, e.clientY); }, opts);
  node.addEventListener('keydown', (e) => {
    if (isOpenKey(e)) { if (open) { e.preventDefault(); open(); } }
    else if (isDeleteKey(e)) remove?.();
    else if (isRenameKey(e) && rename) { e.preventDefault(); rename(); }
  }, opts);
}
