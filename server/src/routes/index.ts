import { Router } from 'express';
import watchRoutes from './watch.routes.js';
import aiRoutes from '../ai/routes/ai.routes.js';
import aboutRoutes from './about.routes.js';
import actorRoutes from './actor.routes.js';
import adminAccessRoutes from './adminAccess.routes.js';
import bannerRoutes from './banner.routes.js';
import countryRoutes from './country.routes.js';
import authRoutes from './auth.routes.js';
import genreRoutes from './genre.routes.js';
import mediaRoutes from './media.routes.js';
import movieRoutes from './movie.routes.js';
import mediaSearchRoutes from '../media-search/media-search.routes.js';
import movieListingRoutes from '../movie-listing/routes/movie-listing.routes.js';
import privacyRoutes from './privacy.routes.js';
import wishlistRoutes from './wishlist.routes.js';
import catalogSearchRoutes from '../catalog-search/catalog-search.routes.js';
import shortsRoutes from '../shorts/shorts.routes.js';
import shortsAdminRoutes from '../shorts/admin/shorts-admin.routes.js';
import adminContentRoutes from '../admin-content/admin-content.routes.js';
import adminAIUsageRoutes from '../admin-ai-usage/admin-ai-usage.routes.js';

const router = Router();
router.use('/watch-embed', watchRoutes);

router.use('/ai', aiRoutes);

router.use('/auth', authRoutes);
router.use('/about', aboutRoutes);
router.use('/privacy', privacyRoutes);
router.use('/media', mediaRoutes);
router.use('/movies', movieRoutes);
router.use('/media-search', mediaSearchRoutes);
router.use('/movie-listing', movieListingRoutes);
router.use('/genres', genreRoutes);
router.use('/countries', countryRoutes);
router.use('/actors', actorRoutes);
router.use('/admin-access', adminAccessRoutes);
router.use('/banners', bannerRoutes);
router.use('/wishlist', wishlistRoutes);
router.use('/catalog-search', catalogSearchRoutes);
router.use('/shorts', shortsRoutes);
router.use('/admin/shorts', shortsAdminRoutes);
router.use('/admin/daily-content', adminContentRoutes);
router.use('/admin/ai-usage', adminAIUsageRoutes);

export default router;
