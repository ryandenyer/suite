import { ETS_USAGE_TAG } from '../../../shared/core/knxproj-read.js';
import { prjShort, shortId } from './values.js';
import { TRADE_TERMS, USAGE_TERMS } from './terms.js';

const SITE = 'prj:Site';
const KIND = {
  Building: { cls: 'loc:Building' }, Floor: { cls: 'loc:Floor' }, Room: { cls: 'loc:Room' },
  Corridor: { cls: 'loc:Room', usage: 'hallway' }, Stairway: { cls: 'loc:Room', usage: 'staircase' },
};
const HAS = { 'loc:Building': 'loc:hasBuilding', 'loc:Floor': 'loc:hasFloor', 'loc:Room': 'loc:hasRoom', 'loc:Space': 'loc:hasSpace' };
const kindOf = (space) => KIND[space.etsType] ?? { cls: 'loc:Space' };

const LIGHT = 'qk_ph_light_illuminance';
const DIMMING = { qualities: [LIGHT, 'qk_eq_luminaire_dimmlevel'], trade: 'lighting' };
const FUNCTION_KINDS = {
  'FT-1': DIMMING, 'FT-6': DIMMING,
  'FT-7': { qualities: [LIGHT, 'qk_eq_blindsactuator_positionvector'], trade: 'shading' },
  'FT-9': { qualities: ['qk_ph_air_temperature'] },
};
const phenomenon = (quantity, type) => ({ cls: 'tag:PhenomenonQualityKind', quantity, prop: 'tag:hasPhenomenonType', type });
const equipment = (quantity, type) => ({ cls: 'tag:EquipmentQualityKind', quantity, prop: 'tag:hasEquipmentType', type });
const QUALITY_KINDS = {
  [LIGHT]: phenomenon('quantitykind:Illuminance', 'tag:light'),
  qk_ph_air_temperature: phenomenon('quantitykind:Temperature', 'tag:air'),
  qk_eq_luminaire_dimmlevel: equipment('tag:DimmLevel', 'tag:luminaire'),
  qk_eq_blindsactuator_positionvector: equipment('quantitykind:PositionVector', 'tag:blindsActuator'),
};
const filled = (s) => (s ? s : null);

function usagesOf(space) {
  const u = space.usage;
  const own = Object.hasOwn(ETS_USAGE_TAG, u) ? ETS_USAGE_TAG[u] : /^tag:([A-Za-z]\w*)$/.exec(u ?? '')?.[1];
  return [own, kindOf(space).usage].filter(Boolean);
}

export function addSite(graph, installation) {
  const site = graph.node(SITE, 'loc:Site')
    .value('core:comment', 'Comment of the Site.')
    .value('dct:description', 'Element containing the entire building structure. The "Site". This Site was created automatically by the app because it is not available in native ETS.')
    .value('core:number', '42').value('core:state', 'Unknown').value('dct:title', 'The Site of the project.');
  for (const s of installation.buildings.spaces) {
    if (kindOf(s).cls === 'loc:Building') site.link('loc:hasBuilding', prjShort(s.id));
    site.link('loc:hasLocation', prjShort(s.id));
    addSpace(graph, s);
  }
}

function addSpace(graph, space) {
  const { cls } = kindOf(space);
  const node = graph.node(prjShort(space.id), cls)
    .value('core:comment', space.attrs.Comment).value('dct:description', filled(space.description)).value('core:number', space.attrs.Number)
    .value('core:state', space.status || 'Undefined').value('dct:title', filled(space.name));
  for (const d of space.devices) node.link('loc:containsEquipment', prjShort(d));
  for (const f of space.functions) { node.link('loc:hasApplicationFunction', prjShort(f.id)); addFunction(graph, f); }
  for (const usage of cls === 'loc:Room' ? usagesOf(space) : []) { node.link('tag:hasLocationUsage', `tag:${usage}`); addUsage(graph, usage); }
  for (const s of space.spaces) {
    node.link('loc:hasLocation', prjShort(s.id)).link(HAS[kindOf(s).cls], prjShort(s.id));
    addSpace(graph, s);
  }
}

function addTerm(graph, name, cls, table) {
  const node = graph.node(`tag:${name}`, cls);
  const terms = Object.hasOwn(table, name) ? table[name] : null;
  for (const [lang, v] of Object.entries(terms?.description ?? {})) node.value('dct:description', v, { lang });
  for (const [lang, v] of Object.entries(terms?.title ?? {})) node.value('dct:title', v, { lang });
}
const addUsage = (graph, name) => addTerm(graph, name, 'tag:LocationUsage', USAGE_TERMS);

function addQualityKind(graph, name) {
  const q = QUALITY_KINDS[name];
  graph.node(`tag:${name}`, q.cls, { keepOrder: true }).link('tag:hasQuantityKind', q.quantity).link(q.prop, q.type);
}

function addFunction(graph, f) {
  const node = graph.node(prjShort(f.id), 'core:ApplicationFunction')
    .value('core:comment', f.attrs.Comment).value('dct:description', filled(f.description)).value('core:number', f.attrs.Number)
    .value('core:state', f.status || 'Undefined').value('dct:title', filled(f.name));
  for (const r of f.refs) if (shortId(r.refId)) node.link('knx:hasFunctionPoint', prjShort(r.refId));
  const kind = Object.hasOwn(FUNCTION_KINDS, f.type) ? FUNCTION_KINDS[f.type] : null;
  for (const q of kind?.qualities ?? []) { node.link('knx:hasQualityKind', `tag:${q}`); addQualityKind(graph, q); }
  if (kind?.trade) { node.link('tag:operatesForTrade', `tag:${kind.trade}`); addTerm(graph, kind.trade, 'tag:Trade', TRADE_TERMS); }
}
