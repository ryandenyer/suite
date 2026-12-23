import { typing } from './keys.js';

const POPUP = '.ui-sel.is-open, .date-picker.is-open, .color-picker.is-open, .rich-color[aria-expanded="true"]';
export const hasOpenPopup = (area) => !!area.querySelector(POPUP);

export function isEditingField(area) {
  const a = document.activeElement;
  return hasOpenPopup(area) || (area.contains(a) && (a.matches('input, textarea, .ui-sel') || !!a.closest('[contenteditable="true"], .rich-text')));
}

export function isTyping(area) {
  const a = document.activeElement;
  return hasOpenPopup(area) || (area.contains(a) && (typing(a) || !!a.closest('.rich-text')));
}

function typingInProps(panel) {
  const own = panel.querySelector('#props-todos');
  return isTyping(panel) && !own?.contains(document.activeElement) && !(own && hasOpenPopup(own));
}

export function createSaveTracker() {
  const open = new Set();
  const idle = new Set();
  return {
    track(r) {
      if (typeof r?.then !== 'function') return r;
      const p = Promise.resolve(r);
      open.add(p);
      const done = () => { if (open.delete(p) && !open.size) for (const fn of [...idle]) fn(); };
      p.then(done, done);
      return r;
    },
    pending: () => open.size > 0,
    onIdle: (fn) => { idle.add(fn); return () => idle.delete(fn); },
    settled: () => Promise.allSettled([...open]),
  };
}
export const NO_SAVES = createSaveTracker();

export function watchRedraw(area, { busy, redraw, onStop = () => {}, saves = NO_SAVES, down: pressed = false }) {
  let down = pressed;
  let timer = 0;
  const check = () => {
    timer = 0;
    if (!area.isConnected) { stop(); return; }
    if (down || saves.pending() || busy(area)) return;
    redraw();
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(check, 0); };
  const on = { focusout: later, keyup: later, pointerdown: () => { down = true; }, pointerup: () => { down = false; later(); }, pointercancel: () => { down = false; later(); } };
  for (const [type, fn] of Object.entries(on)) document.addEventListener(type, fn, true);
  const off = saves.onIdle(check);
  function stop() {
    off();
    clearTimeout(timer);
    for (const [type, fn] of Object.entries(on)) document.removeEventListener(type, fn, true);
    onStop();
  }
  return stop;
}

export const redrawPropsAfterSave = (ctx) => (ctx.renderPropsAfterSave ?? ctx.renderProps)?.();

export function createRenderPropsAfterSave(ctx, saves = NO_SAVES) {
  let stop = null;
  let down = false;
  const press = (e) => { down = !!document.querySelector('#props')?.contains(e.target); };
  const release = () => { down = false; };
  const mouse = [['pointerdown', press], ['pointerup', release], ['pointercancel', release]];
  for (const [type, fn] of mouse) document.addEventListener(type, fn, true);
  const draw = (body, keepScroll = false) => {
    const a = document.activeElement;
    const inside = !!body?.contains(a);
    const action = inside ? a.getAttribute('data-action') : null;
    const id = inside ? a.id : '';
    if (inside || keepScroll) ctx.renderProps({ keepScroll: true });
    else ctx.renderProps();
    if (!inside || (document.activeElement && document.activeElement !== document.body)) return;
    const next = id ? document.getElementById(id) : action ? body.querySelector(`[data-action="${action}"]`) : null;
    next?.focus({ preventScroll: true });
  };
  const soft = () => {
    const panel = document.querySelector('#props');
    const body = document.querySelector('#props-body');
    if (!panel || !(down || saves.pending() || typingInProps(panel))) { stop?.(); draw(body); return; }
    if (stop) return;
    const replaced = new MutationObserver(() => stop?.());
    if (body) replaced.observe(body, { childList: true });
    stop = watchRedraw(panel, {
      busy: typingInProps,
      saves,
      down,
      redraw: () => { stop(); draw(body, true); },
      onStop: () => { replaced.disconnect(); stop = null; },
    });
  };
  soft.destroy = () => { stop?.(); for (const [type, fn] of mouse) document.removeEventListener(type, fn, true); };
  return soft;
}
