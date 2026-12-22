import { el } from '../../../src/shared/ui/dom.js';
import { heading, hint, table } from './parts.js';

// Group and ECG descriptions are ordinary ETS parameters of the project.
export function createNames(app) {
  const field = (label, entry) => {
    const i = el('input', '', { type: 'text', maxlength: '30', 'aria-label': label, style: 'width:22em' });
    i.value = entry?.name ?? '';
    i.disabled = app.locked() || app.readOnly || !entry?.ref;
    i.addEventListener('change', () => app.setParam(entry.ref, i.value.trim(), 'DALI description'));
    return i;
  };
  return {
    dirty: () => false,
    render() {
      const { groups, slots } = app.names();
      if (!groups.length) return [hint('Read the gateway first.')];
      return [hint('Names are saved in the project, at most 30 characters.'), el('div', '', { style: 'display:flex;flex-wrap:wrap;gap:24px' },
        el('section', '', {}, heading('Groups'), table(['Group', 'Name'], groups.map((g, i) => [String(i + 1), field(`Name of group ${i + 1}`, g)]))),
        el('section', '', {}, heading('ECGs'), table(['ECG', 'Name'], slots.map((s, i) => [String(i + 1), field(`Name of ECG ${i + 1}`, s)]))))];
    },
  };
}
