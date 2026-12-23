const SAFE_LOCAL = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const ESCAPES = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f' };

export const turtleString = (s) => `"${s.replace(/[\\"\u0000-\u001f\u007f]/g, (c) => ESCAPES[c] ?? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)}"`;

export function writeTurtle(graph) {
  const { prefixes } = graph;
  const name = (id) => {
    const at = id.indexOf(':');
    const local = id.slice(at + 1);
    return SAFE_LOCAL.test(local) ? id : `<${prefixes[id.slice(0, at)]}${local}>`;
  };
  const valueOf = ({ value, type, lang }) => `${turtleString(value)}${lang ? `@${lang}` : type ? `^^${name(type)}` : ''}`;
  const out = Object.entries(prefixes).map(([p, iri]) => `@prefix ${p}: <${iri}> .`);
  for (const n of graph.sorted()) {
    const props = [`a ${n.types.map(name).join(', ')}`,
      ...n.values().map(([p, list]) => `${name(p)} ${list.map(valueOf).join(',\n        ')}`),
      ...n.links().map(([p, list]) => `${name(p)} ${list.map(name).join(',\n        ')}`)];
    out.push('', `${name(n.id)} ${props.join(' ;\n    ')} .`);
  }
  return `${out.join('\n')}\n`.replace(/\n/g, '\r\n');
}

export function turtleCrlf(text) {
  return text.split('"""').map((part, i) => (i % 2 ? part : part.replace(/\r?\n/g, '\r\n'))).join('"""');
}

export const withOntology = (projectTurtle, ontology) => `${projectTurtle}\r\n# KNX Information Ontology, Copyright KNX Association, MIT License (dct:license)\r\n${turtleCrlf(ontology)}`;
