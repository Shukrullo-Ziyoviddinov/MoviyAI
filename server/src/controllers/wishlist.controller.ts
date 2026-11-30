import type { Request, Response } from 'express';
import type { AuthRequest } from '../middleware/requireAuth.js';
import * as wishlistService from '../services/wishlist.service.js';
import { z } from 'zod';

function userIdOf(req: Request) {
  return (req as AuthRequest).userId;
}

export async function listWishlist(req: Request, res: Response) {
  const movies = await wishlistService.getWishlistMovies(userIdOf(req));
  res.json({ ok: true, data: movies });
}
export async function clearWishlist(req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').json({ ok: true, data: await wishlistService.clearWishlist(userIdOf(req)) });
}

export async function listWishlistIds(req: Request, res: Response) {
  const ids = await wishlistService.getWishlistMovieIds(userIdOf(req));
  res.json({ ok: true, data: ids });
}

export async function toggleWishlist(req: Request, res: Response) {
  const movieId = Number(req.body?.movieId);
  if (!Number.isFinite(movieId)) {
    res.status(400).json({ ok: false, error: 'Invalid movieId' });
    return;
  }

  const result = await wishlistService.toggleWishlist(userIdOf(req), movieId);
  res.json({ ok: true, data: result });
}

export async function removeWishlistItem(req: Request, res: Response) {
  const movieId = Number(req.params.movieId);
  if (!Number.isFinite(movieId)) {
    res.status(400).json({ ok: false, error: 'Invalid movieId' });
    return;
  }

  const removed = await wishlistService.removeFromWishlist(
    userIdOf(req),
    movieId
  );
  if (!removed) {
    res.status(404).json({ ok: false, error: 'Wishlist item not found' });
    return;
  }

  res.json({ ok: true, data: { saved: false, movieId } });
}
export async function setWishlistItem(req: Request, res: Response) {
  const movieId = Number(req.params.movieId);
  const body = z.object({ saved: z.boolean() }).strict().safeParse(req.body);
  if (!Number.isSafeInteger(movieId) || movieId <= 0 || !body.success) {
    res.status(400).json({ ok: false, error: 'Invalid wishlist request' }); return;
  }
  res.set('Cache-Control', 'no-store').json({ ok: true, data: await wishlistService.setWishlistMovie(userIdOf(req), movieId, body.data.saved) });
}
