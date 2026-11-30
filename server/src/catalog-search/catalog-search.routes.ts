import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { searchCatalog } from './catalog-search.service.js';

const router = Router();
router.get('/', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true, data: await searchCatalog(req.query) });
}));
export default router;
