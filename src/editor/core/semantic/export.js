import { walkGroupAddresses } from '../../../shared/core/knxproj-read.js';
import { createGraph } from './graph.js';
import { addSite } from './places.js';
import { DPT_TERMS } from './terms.js';
import { addressText, boolText, byIdNumber, guidOf, prj, prjShort, shortId, wholeNumber, xsdTime } from './values.js';

const TIME = { type: 'xsd:dateTime' };
const BOOL = { type: 'xsd:boolean' };
const POSITIVE = { type: 'xsd:positiveInteger' };
const SECURITY = { on: 'On', off: 'Off' };
const filled = (s) => (s ? s : null);
const registered = (status) => !!status && status !== 'Unregistered';

export function createSemanticExport({ model, master, sha256, program }) {
  const { info } = model.project;
  const inst = model.installations[0];
  const graph = createGraph(info.guid);

  const addTypes = (node, text) => {
    for (const id of new Set(String(text ?? '').split(/\s+/).filter(Boolean))) {
      const name = Object.hasOwn(DPT_TERMS, id) ? DPT_TERMS[id] : null;
      if (!name) continue;
      node.link('knx:datapointType', `knx:${name}`);
      graph.node(`knx:${name}`, 'knx:DatapointType');
    }
  };
  const links = new Map();
  const trades = new Map();
  (function walk(list) {
    for (const t of list ?? []) {
      for (const d of t.devices) (trades.get(d) ?? trades.set(d, []).get(d)).push(t.name);
      walk(t.trades);
    }
  })(inst.trades?.trades);

  function addProduct(d, hw) {
    const id = prj(d.productRefId);
    if (graph.has(id)) return id;
    const p = hw?.products[d.productRefId];
    const h2p = hw?.programs[d.hardware2ProgramRefId];
    const node = graph.node(id, 'core:Product')
      .value('knx:certificationStatus', p?.status || 'Unregistered').value('dct:description', filled(p?.description)).value('core:manufacturer', master.manufacturers[d.manufacturer] ?? d.manufacturer)
      .value('core:orderNumber', p?.orderNumber).value('dct:title', filled(p?.text));
    if (registered(h2p?.status)) for (const m of h2p.media) node.value('core:mediaType', master.media[m] ?? m);
    return id;
  }

  function addPoint(deviceId, appId, app, p) {
    const id = prj(`${deviceId}_${appId}_${p.rel}`);
    const { com, inst: own } = p;
    const flag = (name, key) => own?.flags[name] ?? com?.flags[key] ?? false;
    const f = { c: flag('communication', 'c'), r: flag('read', 'r'), w: flag('write', 'w'), t: flag('transmit', 't'), u: flag('update', 'u'), i: flag('readOnInit', 'i') };
    const readable = f.c && f.r;
    const writable = f.c && f.w;
    const node = graph.node(id, 'core:Datapoint')
      .value('mac:configFlags', ['c', 'r', 'w', 't', 'u', 'i'].filter((k) => f[k]).join('').toUpperCase())
      .value('core:readable', boolText(readable), BOOL).value('core:writable', boolText(writable), BOOL)
      .value('dct:title', filled(com?.name)).value('dct:description', filled(own?.description ?? com?.desc));
    addTypes(node, own?.datapointType ?? (com?.dpt || app?.baseTypes[com?.tid ?? com?.id]));
    for (const ga of own?.links ?? []) {
      const l = links.get(ga) ?? links.set(ga, { points: [], readable: false, writable: false }).get(ga);
      l.points.push(id);
      l.readable ||= readable;
      l.writable ||= writable;
    }
    return id;
  }

  function addProgram(d, { hardware, appId, app, points }) {
    const deviceId = shortId(d.id);
    const id = prj(`${deviceId}_${appId}`);
    const node = graph.node(id, 'core:ApplicationProgram')
      .value('knx:certificationStatus', registered(hardware?.programs[d.hardware2ProgramRefId]?.status) ? 'Certified' : 'Not Certified')
      .value('dct:description', filled(app?.description)).value('core:manufacturer', master.manufacturers[d.manufacturer] ?? d.manufacturer)
      .value('core:model', app?.number, POSITIVE).value('core:version', app?.version, POSITIVE).value('dct:title', filled(app?.name));
    const channelIds = new Map();
    for (const c of points?.channels ?? []) {
      const cid = prj(c.prefix ? `${deviceId}_${appId}_${c.prefix}${c.id}` : `${deviceId}_${c.id}`);
      channelIds.set(c.rel, cid);
      graph.node(cid, 'knx:Channel').value('dct:title', filled(c.title)).value('dct:description', filled(c.description));
    }
    const all = [];
    for (const p of points?.points ?? []) {
      const pid = addPoint(deviceId, appId, app, p);
      all.push(pid);
      if (p.channel) graph.node(channelIds.get(p.channel), 'knx:Channel').link('core:hasPoint', pid);
    }
    if (app?.refIds.length && (!channelIds.size || points.points.some((p) => !p.channel))) {
      const fid = prj(`${deviceId}_${guidOf(sha256(app.refIds.join('')))}`);
      const f = graph.node(fid, 'core:Functionality')
        .value('dct:title', `Functionality of Application Program ${app.name} for device ${d.id}.`).value('dct:description', `Functionality containing ${app.refIds.length} points.`);
      for (const pid of all) f.link('core:hasPoint', pid);
      node.link('core:implements', fid);
    } else for (const cid of channelIds.values()) node.link('core:implements', cid);
    return { id, channels: [...channelIds.values()] };
  }

  function addDevice(d, facts = {}) {
    const p = facts.hardware?.products[d.productRefId];
    const node = graph.node(prjShort(d.id), 'core:Device')
      .value('mac:busCurrent', wholeNumber(p?.busCurrent), { type: 'xsd:unsignedShort' }).value('core:comment', d.attrs.Comment).value('dct:description', filled(d.description))
      .value('knx:individualAddress', addressText(d)).value('knx:installationHints', d.attrs.InstallationHints)
      .value('core:lastDownloaded', xsdTime(d.lastDownload), TIME).value('core:lastModified', xsdTime(d.lastModified), TIME)
      .value('core:serialNumber', d.serialHex ? `$${d.serialHex.toUpperCase()}` : null).value('core:state', d.completionStatus || 'Undefined').value('dct:title', filled(d.name || p?.text));
    for (const name of trades.get(d.id) ?? []) node.value('mac:assignedTrade', filled(name));
    if (d.productRefId) node.link('core:hasProduct', addProduct(d, facts.hardware));
    if (facts.appId) {
      const program = addProgram(d, facts);
      node.link('core:hosts', program.id);
      for (const c of program.channels) node.link('knx:hasChannel', c);
    }
  }

  function addGroupAddresses() {
    const list = [];
    walkGroupAddresses(inst.groupAddresses, (ga) => { list.push(ga); });
    for (const ga of list.sort(byIdNumber)) {
      const node = graph.node(prjShort(ga.id), 'knx:FunctionPoint')
        .value('core:comment', ga.attrs.Comment).value('dct:description', filled(ga.description)).value('knx:groupAddress', ga.address, POSITIVE)
        .value('knx:securityMode', SECURITY[ga.security] ?? 'Auto').value('dct:title', filled(ga.name));
      addTypes(node, ga.dpt);
      const l = links.get(ga.id);
      if (!l) continue;
      node.value('core:readable', boolText(l.readable), BOOL).value('core:writable', boolText(l.writable), BOOL);
      for (const p of l.points) node.link('core:groups', p);
    }
  }

  const devices = [...inst.devices].sort(byIdNumber);
  addSite(graph, inst);
  const installation = graph.node(prj(inst.prefix), 'core:Installation')
    .value('knx:contractNumber', info.contractNumber).value('core:lastModified', xsdTime(info.lastModified), TIME).value('knx:macVersion', program)
    .value('knx:projectInstallationNumber', info.projectNumber).value('core:state', inst.attrs.CompletionStatus || info.completionStatus || 'Undefined').value('dct:title', filled(inst.name || info.name));
  for (const d of devices) installation.link('core:containsAsset', prjShort(d.id));
  return { devices, addDevice, finish: () => { addGroupAddresses(); return graph; } };
}
