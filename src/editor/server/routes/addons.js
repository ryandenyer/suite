import multer from 'multer';
import { N_ } from '../../../shared/core/i18n.js';
import { ADDON_FILE_MAX } from '../../../shared/core/addon-manifest.js';
import { StoreError } from '../store/projects.js';
import { handle, sendError, CONTENT_HEADERS } from './kit.js';

export function addonRoutes(app, { store }) {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: ADDON_FILE_MAX, files: 1, fields: 5 } });
  const off = () => new StoreError(403, N_('Add-ons sind auf diesem Server ausgeschaltet.'), { code: 'addonsOff' });
  const missing = () => new StoreError(404, N_('Das Add-on ist nicht installiert.'), { code: 'notFound' });
  const single = (req, res, next) => {
    if (!store.enabled) { sendError(req, res, off()); return; }
    upload.single('file')(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        sendError(req, res, err.code === 'LIMIT_FILE_SIZE'
          ? new StoreError(413, N_('Der Inhalt ist zu groß (höchstens {max} Byte)'), { code: 'tooLarge' }, { max: ADDON_FILE_MAX })
          : new StoreError(400, N_('Es wurde keine Datei hochgeladen.'), { code: 'noFile' }));
        return;
      }
      if (err) { next(err); return; }
      if (!req.file) { sendError(req, res, new StoreError(400, N_('Es wurde keine Datei hochgeladen.'), { code: 'noFile' })); return; }
      next();
    });
  };

  app.get('/api/addons', handle((req, res) => res.set('Cache-Control', 'no-store').json({ enabled: store.enabled, items: store.list() })));
  app.post('/api/addons/inspect', single, handle((req, res) => res.json(store.inspect(req.file.buffer))));
  app.post('/api/addons', single, handle((req, res) => res.json(store.install(req.file.buffer, String(req.body?.sha256 ?? '')))));
  app.get('/api/addons/:id/script', handle((req, res) => {
    const a = store.script(req.params.id);
    if (!a) throw missing();
    res.set({ ...CONTENT_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).send(a.script);
  }));
  app.delete('/api/addons/:id', handle((req, res) => {
    if (!store.remove(req.params.id)) throw missing();
    res.sendStatus(204);
  }));
}
