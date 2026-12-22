const LIST_WAIT_MS = 5000;

export function runAddonScript(script, id) {
  const module = { exports: {} };
  new Function('module', 'exports', `${script}\n//# sourceURL=suite-addon/${id}.js`)(module, module.exports);
  const mod = module.exports?.default ?? module.exports;
  if (typeof mod?.mount !== 'function') throw new Error(`Add-on ${id}: mount fehlt`);
  return mod;
}

export function addonExtension(api, item) {
  let loading = null;
  return {
    id: item.id, name: item.name, maker: item.maker, ...(item.makerName && { makerName: item.makerName }), devices: item.devices, tab: item.tab,
    addon: { version: item.version, sha256: item.sha256 },
    load() {
      loading ??= api.script(item.id).then((script) => runAddonScript(script, item.id));
      loading.catch(() => { loading = null; });
      return loading;
    },
  };
}

export function createAddons(list) {
  const builtIn = new Set(list.map((e) => e.id));
  const state = { enabled: false, blocked: [] };
  async function refresh(api) {
    if (!api) return [];
    const r = await api.list();
    state.enabled = r.enabled === true;
    const old = new Map(list.filter((e) => e.addon).map((e) => [e.id, e]));
    const items = r.items.filter((x) => !builtIn.has(x.id));
    state.blocked = r.items.filter((x) => builtIn.has(x.id)).map((x) => x.id);
    const next = items.map((x) => (old.get(x.id)?.addon.sha256 === x.sha256 ? old.get(x.id) : addonExtension(api, x)));
    const changed = [...old.values()].filter((e) => !next.includes(e)).map((e) => e.id);
    list.splice(0, list.length, ...list.filter((e) => !e.addon), ...next);
    return changed;
  }
  const start = (api) => Promise.race([refresh(api), new Promise((resolve) => { setTimeout(resolve, LIST_WAIT_MS); })])
    .catch((e) => console.warn('[Add-on] Liste:', e));
  return { state, refresh, start, builtIn: (id) => builtIn.has(id) };
}
