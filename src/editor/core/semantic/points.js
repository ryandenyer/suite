import { buildGroupObjectTree } from '../../../shared/core/group-object-tree.js';
import { unpadIds } from '../../../shared/core/id-zeros.js';
import { withModuleInstance } from '../../../shared/core/knxproj-write-helpers.js';
import { displayValue, renamedText, restoreValues } from '../../../shared/core/logic.js';

const relOf = (model) => (id) => withModuleInstance(unpadIds(id.slice(model.id.length + 1)));

export function channelTitle(model, values, node) {
  const text = renamedText(model, values, node) ?? '';
  const m = /\{\{\s*\d+\s*(?::([^}]*))?\}\}/.exec(text);
  if (!m) return text;
  const value = node.tpr ? String(displayValue(model, values, node.tpr) ?? '') : '';
  return value.trim() ? value : (m[1] ?? '');
}

function channelNodes(model, rel) {
  const out = new Map();
  (function walk(list) {
    for (const n of list ?? []) {
      if (n.t === 'ch' && n.id && !out.has(rel(n.id))) out.set(rel(n.id), n);
      if (n.whens) for (const w of n.whens) walk(w.children);
      walk(n.children);
    }
  })(model.dynamic);
  return out;
}

const modulePrefix = (rel) => /^(?:.*_MI-\d+_)?/.exec(rel)[0];

export function devicePoints({ model, saved, device }) {
  const rel = relOf(model);
  const values = restoreValues(model, saved);
  const tree = buildGroupObjectTree(model, values, rel);

  const instances = new Map((device.channelInstances ?? []).map((c) => [unpadIds(String(c.refId ?? '').replace(`${model.id}_`, '')), c]));
  const nodes = channelNodes(model, rel);
  const channels = new Map();
  const counters = new Map();
  const places = new Map();
  (function walk(node, channel) {
    for (const o of node.objs) (places.get(o) ?? places.set(o, new Set()).get(o)).add(channel);
    for (const n of node.nodes) {
      let at = channel;
      if (n.type === 'Channel') {
        at = n.refId;
        if (!channels.has(at)) {
          const prefix = modulePrefix(at);
          const inst = instances.get(at);
          const own = /(CI-\d+)$/.exec(inst?.id ?? '')?.[1];
          counters.set(prefix, (counters.get(prefix) ?? 0) + 1);
          const src = nodes.get(at);
          channels.set(at, { rel: at, prefix, id: own ?? `CI-${counters.get(prefix)}`, title: inst?.name || (src ? channelTitle(model, values, src) : ''), description: inst?.description ?? '' });
        }
      }
      walk(n, at);
    }
  })(tree, null);

  const coms = new Map(Object.values(model.coms).map((c) => [rel(c.id), c]));
  const insts = new Map(device.comObjects.map((c) => [withModuleInstance(unpadIds(c.refId.startsWith(`${model.id}_`) ? c.refId.slice(model.id.length + 1) : c.refId)), c]));
  const channelByInstance = new Map([...channels.values()].map((c) => [`${c.prefix}${c.id}`, c.rel]));
  const channelOf = (o, inst) => {
    const wanted = inst?.channelId ? String(inst.channelId).replace(/^P-[^_]*_/, '').replace(/^DI-\d+_/, '') : null;
    const own = wanted && (channels.has(wanted) ? wanted : channelByInstance.get(wanted));
    if (own) return own;
    const at = places.get(o);
    return !at || at.has(null) ? null : at.values().next().value;
  };
  const points = [];
  const add = (o) => {
    const com = coms.get(o) ?? null;
    const inst = insts.get(o) ?? null;
    if (com || inst) points.push({ rel: o, com, inst, channel: channelOf(o, inst) });
  };
  for (const o of places.keys()) add(o);
  for (const [o, c] of insts) if (c.links.length && !places.has(o)) add(o);
  const used = new Set(points.map((p) => p.channel));
  return { points, channels: [...channels.values()].filter((c) => used.has(c.rel)) };
}
