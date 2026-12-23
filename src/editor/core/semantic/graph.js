
export const PREFIXES = Object.freeze({
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  core: 'http://schema.knx.org/2023/en50090-6-2/core#',
  dct: 'http://purl.org/dc/terms/',
  http: 'http://www.w3.org/2011/http#',
  jsonschema: 'https://www.w3.org/2019/wot/json-schema#',
  knx: 'http://schema.knx.org/2020/ontology/knx#',
  loc: 'http://schema.knx.org/2023/en50090-6-2/loc#',
  mac: 'http://schema.knx.org/2020/ontology/mac#',
  owl: 'http://www.w3.org/2002/07/owl#',
  quantitykind: 'http://qudt.org/vocab/quantitykind/',
  qudt: 'http://qudt.org/schema/qudt/',
  tag: 'http://schema.knx.org/2023/en50090-6-2/tag#',
  unit: 'http://qudt.org/vocab/unit/',
  vcard: 'http://www.w3.org/2006/vcard/ns#',
});
export const projectPrefix = (guid) => `http://iot.knx.org/${guid}#`;

const CLASS_ORDER = ['loc:Building', 'loc:Floor', 'loc:Room', 'loc:Site', 'loc:Space', 'core:ApplicationFunction', 'knx:FunctionPoint', 'tag:PhenomenonQualityKind',
  'tag:EquipmentQualityKind', 'tag:Trade', 'core:Installation', 'core:Device', 'core:Product', 'knx:Channel', 'core:Datapoint',
  'core:ApplicationProgram', 'core:Functionality', 'knx:DatapointType', 'tag:LocationUsage'];

export const localName = (id) => id.slice(id.indexOf(':') + 1);
const byLocalName = ([a], [b]) => { const x = localName(a); const y = localName(b); return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0; };

function createNode(id, cls, keepOrder) {
  const values = new Map();
  const links = new Map();
  const at = (map, prop) => map.get(prop) ?? map.set(prop, new Map()).get(prop);
  return {
    id, cls, types: [cls, 'owl:NamedIndividual'],
    value(prop, value, { type = null, lang = null } = {}) {
      if (value === null || value === undefined) return this;
      const text = String(value);
      at(values, prop).set(JSON.stringify([text, type, lang]), { value: text, type, lang });
      return this;
    },
    link(prop, target) { if (target) at(links, prop).set(target, target); return this; },
    values: () => [...values].map(([p, m]) => [p, [...m.values()]]).sort(byLocalName),
    links: () => {
      const list = [...links].map(([p, m]) => [p, [...m.values()]]);
      return keepOrder ? list : list.sort(byLocalName);
    },
  };
}

export function createGraph(guid) {
  const nodes = new Map();
  return {
    prefixes: { ...PREFIXES, prj: projectPrefix(guid) },
    has: (id) => nodes.has(id),
    node(id, cls, { keepOrder = false } = {}) {
      let n = nodes.get(id);
      if (!n) nodes.set(id, n = createNode(id, cls, keepOrder));
      return n;
    },
    sorted() {
      const rank = new Map(CLASS_ORDER.map((c, i) => [c, i]));
      return [...nodes.values()].sort((a, b) => (rank.get(a.cls) ?? CLASS_ORDER.length) - (rank.get(b.cls) ?? CLASS_ORDER.length));
    },
    get size() { return nodes.size; },
  };
}
