const single = (list) => (list.length === 1 ? list[0] : list);
const valueOf = ({ value, type, lang }) => (lang ? { '@language': lang, '@value': value } : type ? { '@value': value, '@type': type } : value);

export function writeJsonLd(graph) {
  const nodes = graph.sorted().map((n) => ({
    '@id': n.id, '@type': n.types,
    ...Object.fromEntries(n.values().map(([p, list]) => [p, single(list.map(valueOf))])),
    ...Object.fromEntries(n.links().map(([p, list]) => [p, single(list.map((id) => ({ '@id': id })))])),
  }));
  return JSON.stringify({ '@context': graph.prefixes, '@graph': nodes }, null, 2).replace(/\n/g, '\r\n');
}
