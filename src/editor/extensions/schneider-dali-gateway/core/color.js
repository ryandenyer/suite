// Colour codes are shared by the scene table, the template table and the extended command.
export const COLOR = Object.freeze({ temperature: 4, xy: 5, rgbw: 6, rgb: 7, hsv: 8, hsvw: 9 });
export const COLOR_NAMES = Object.freeze({ 4: 'Colour temperature', 5: 'XY', 6: 'RGBW', 7: 'RGB', 8: 'HSV', 9: 'HSVW' });
export const COLOR_FADES = Object.freeze([[0, '1 s'], [7, '5 s'], [9, '10 s'], [11, '20 s'], [12, '30 s'], [14, '60 s'], [15, '90 s']]);
export const VALUE_FADES = Object.freeze([0, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200].map((s) => [s, `${s} s`]));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Number(v) : lo));
export const toByte = (percent) => Math.round(clamp(percent, 0, 100) * 255 / 100);
export const toPercent = (byte) => Math.round(byte * 100 / 255);

export function decodeColor(code, b) {
  const u16 = (i) => b[i] | (b[i + 1] << 8);
  if (code === COLOR.temperature) return { kelvin: u16(0) };
  if (code === COLOR.xy) return { x: Math.round(u16(0) / 65.535) / 1000, y: Math.round(u16(2) / 65.535) / 1000 };
  if (code === COLOR.rgb || code === COLOR.rgbw) return { r: b[0], g: b[1], b: b[2], ...(code === COLOR.rgbw && { w: b[3] }) };
  if (code === COLOR.hsv || code === COLOR.hsvw) return { h: Math.round(b[0] * 360 / 255), s: toPercent(b[1]), v: toPercent(b[2]), ...(code === COLOR.hsvw && { w: b[3] }) };
  return {};
}
export function encodeColor(code, c) {
  const le = (n) => [n & 255, n >> 8];
  if (code === COLOR.temperature) return [...le(Math.round(clamp(c.kelvin, 1000, 60000))), 0, 0];
  if (code === COLOR.xy) return [...le(Math.round(clamp(c.x, 0, 1) * 65535)), ...le(Math.round(clamp(c.y, 0, 1) * 65535))];
  const byte = (v) => Math.round(clamp(v, 0, 255));
  if (code === COLOR.rgb || code === COLOR.rgbw) return [byte(c.r), byte(c.g), byte(c.b), code === COLOR.rgbw ? byte(c.w) : 0];
  if (code === COLOR.hsv || code === COLOR.hsvw) return [Math.round(clamp(c.h, 0, 360) * 255 / 360), toByte(c.s), toByte(c.v), code === COLOR.hsvw ? byte(c.w) : 0];
  return [0, 0, 0, 0];
}
// ETS parameters of a group: ColourControlType plus the input types for RGB and RGBW.
export function groupColor(control, rgbInput, rgbwInput) {
  return ({ 1: COLOR.temperature, 2: Number(rgbInput) === 2 ? COLOR.hsv : COLOR.rgb, 3: Number(rgbwInput) === 2 ? COLOR.hsvw : COLOR.rgbw, 4: COLOR.xy })[Number(control)] ?? null;
}
