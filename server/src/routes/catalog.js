import { Router } from "express";
import {
  searchAll,
  trending,
  discover,
  detail,
  parseId,
} from "../services/catalog.js";

const router = Router();

const TYPES = ["all", "movie", "tv", "anime"];

/** GET /api/search?q=...&type=all|movie|tv|anime */
router.get("/search", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    const type = TYPES.includes(req.query.type) ? req.query.type : "all";
    if (!q) return res.json({ results: [], query: "", type });
    if (q.length > 80)
      return res.status(400).json({ message: "Search query too long" });
    const results = await searchAll(q, type);
    res.json({ results, query: q, type, count: results.length });
  } catch (err) {
    next(err);
  }
});

/** GET /api/trending — everything the home page needs in one round-trip. */
router.get("/trending", async (_req, res, next) => {
  try {
    res.json(await trending({ limit: 12 }));
  } catch (err) {
    next(err);
  }
});

/** GET /api/discover?type=&genre=&page= */
router.get("/discover", async (req, res, next) => {
  try {
    const type = TYPES.includes(req.query.type) ? req.query.type : "all";
    const genre = String(req.query.genre || "").slice(0, 30);
    const page = Math.min(20, Math.max(1, Number(req.query.page) || 1));
    res.json(await discover({ type, genre, page }));
  } catch (err) {
    next(err);
  }
});

/** GET /api/media/:id — details for a movie, show or anime (id like imdb:tt123 or anilist:16498). */
router.get("/media/:id", async (req, res, next) => {
  try {
    if (!parseId(req.params.id))
      return res.status(400).json({ message: "Invalid media id" });
    const data = await detail(req.params.id, String(req.query.type || ""));
    if (!data) return res.status(404).json({ message: "Title not found" });
    res.json(data);
  } catch (err) {
    if (err.status === 404)
      return res.status(404).json({ message: "Title not found" });
    return next(err);
  }
});

/** GET /api/genres — shared genre list for filter chips. */
router.get("/genres", (_req, res) => {
  res.json({
    genres: [
      "Action",
      "Adventure",
      "Animation",
      "Comedy",
      "Crime",
      "Documentary",
      "Drama",
      "Family",
      "Fantasy",
      "History",
      "Horror",
      "Mystery",
      "Romance",
      "Sci-Fi",
      "Sport",
      "Thriller",
      "War",
      "Western",
    ],
    animeGenres: [
      "Action",
      "Adventure",
      "Comedy",
      "Drama",
      "Fantasy",
      "Horror",
      "Mystery",
      "Romance",
      "Sci-Fi",
      "Slice of Life",
      "Sports",
      "Supernatural",
      "Thriller",
    ],
  });
});

export default router;
