import { Router, type RequestHandler } from 'express';
import { readAdminSession } from '../../services/adminAccess.service.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { shortsAdminService } from './shorts-admin.service.js';
import { reserveShortUpload, finishShortUpload, shortUploadStatus } from './shorts-upload.service.js';
export const requireShortsAdmin: RequestHandler = (req, res, next) => {
  const token = req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || !readAdminSession(token)) { res.status(401).json({ ok: false, error: 'Admin sessiyasi kerak. Qayta kiring.' }); return; }
  next();
};
const router = Router(); router.use(requireShortsAdmin);
router.post('/uploads', asyncHandler(async (req, res) => { res.status(201).json({ ok: true, data: await reserveShortUpload(req.body) }); }));
router.post('/uploads/:id/complete', asyncHandler(async (req, res) => { res.json({ ok: true, data: await finishShortUpload(req.params.id) }); }));
router.get('/uploads/:id', asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json({ ok: true, data: await shortUploadStatus(req.params.id) }); }));
router.get('/', asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json({ ok: true, data: await shortsAdminService.page(req.query) }); }));
router.patch('/:id', asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json({ ok: true, data: await shortsAdminService.update(req.params.id, req.body) }); }));
router.delete('/:id', asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store').json({ ok: true, data: await shortsAdminService.remove(req.params.id) }); }));
export default router;
