import { Router } from "express";
import Entry, { MEDIA_TYPES, STATUSES } from "../models/Entry.js";
import Activity from "../models/Activity.js";
import User from "../models/User.js";
import { requireAuth, optionalAuth } from "../middleware/auth.js";
import { detail } from "../services/catalog.js";
import { toEntryMedia } from "../providers/normalize.js";

const router = Router();

const STATUS_LABEL = {
  watching: "watching",
  completed: "completed",
  planned: "planning to watch",
  dropped: "dropped",
  on_hold: "put on hold",
};

/**
 * GET /api/library — the signed-in user's library.
 * Optional query: ?type=movie|tv|anime&status=...&favorite=true&q=...&sort=recent|rating|title|year
 */
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const { type, status, favorite, q, sort = "recent" } = req.query;
    const filter = { user: req.user._id };
    if (type && MEDIA_TYPES.includes(type)) filter.mediaType = type;
    if (status && STATUSES.includes(status)) filter.status = status;
    if (favorite === "true") filter.favorite = true;
    if (q)
      filter["media.title"] = {
        $regex: String(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };

    const sortMap = {
      recent: { updatedAt: -1 },
      added: { createdAt: -1 },
      rating: { rating: -1, updatedAt: -1 },
      title: { "media.title": 1 },
      year: { "media.year": -1 },
    };

    const entries = await Entry.find(filter)
      .sort(sortMap[sort] || sortMap.recent)
      .lean();
    res.json({ entries, count: entries.length });
  } catch (err) {
    next(err);
  }
});

/** GET /api/library/stats — numbers for the profile dashboard. */
router.get("/stats", requireAuth, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const [entries, activity] = await Promise.all([
      Entry.find({ user: userId }).lean(),
      Activity.find({ user: userId }).sort({ createdAt: -1 }).limit(8).lean(),
    ]);

    const byType = { movie: 0, tv: 0, anime: 0 };
    const byStatus = {
      watching: 0,
      completed: 0,
      planned: 0,
      dropped: 0,
      on_hold: 0,
    };
    let episodesWatched = 0;
    let ratingsSum = 0;
    let ratingsCount = 0;
    let favorites = 0;
    const genres = {};
    const months = {};

    for (const e of entries) {
      byType[e.mediaType] = (byType[e.mediaType] || 0) + 1;
      byStatus[e.status] = (byStatus[e.status] || 0) + 1;
      if (e.mediaType !== "movie") episodesWatched += e.progress || 0;
      if (e.rating) {
        ratingsSum += e.rating;
        ratingsCount += 1;
      }
      if (e.favorite) favorites += 1;
      for (const g of e.media?.genres || []) genres[g] = (genres[g] || 0) + 1;
      const month = new Date(e.createdAt).toISOString().slice(0, 7);
      months[month] = (months[month] || 0) + 1;
    }

    const topGenres = Object.entries(genres)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));

    // Last 6 months of activity, oldest first, for the little bar chart.
    const timeline = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1),
      );
      const key = d.toISOString().slice(0, 7);
      timeline.push({ month: key, count: months[key] || 0 });
    }

    res.json({
      total: entries.length,
      byType,
      byStatus,
      episodesWatched,
      averageRating: ratingsCount
        ? Number((ratingsSum / ratingsCount).toFixed(1))
        : null,
      favorites,
      topGenres,
      timeline,
      activity,
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/library — add a title to the profile. Body: { id, status?, rating?, favorite?, progress? } */
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const {
      id,
      status = "completed",
      rating = null,
      favorite = false,
      progress = 0,
      notes = "",
    } = req.body || {};
    if (!id) return res.status(400).json({ message: "A media id is required" });
    if (!STATUSES.includes(status))
      return res.status(400).json({ message: "Unknown status" });

    const existing = await Entry.findOne({
      user: req.user._id,
      externalId: String(id),
    }).lean();
    if (existing)
      return res
        .status(409)
        .json({ message: "Already in your library", entry: existing });

    const media = await detail(String(id));
    if (!media)
      return res.status(404).json({ message: "Could not find that title" });

    const canonical = `${media.provider === "anilist" ? "anilist" : "imdb"}:${media.sourceId}`;
    const duplicate = await Entry.findOne({
      user: req.user._id,
      externalId: canonical,
    }).lean();
    if (duplicate)
      return res
        .status(409)
        .json({ message: "Already in your library", entry: duplicate });

    const numericRating =
      rating === null || rating === ""
        ? null
        : Math.min(10, Math.max(1, Number(rating)));
    // "Completed" means the whole thing is watched: for a series or anime the
    // episode counter is set to the total, unless the client sent a real number.
    const totalEps =
      media.mediaType === "movie" ? 0 : Number(media.episodes) || 0;
    const wantedProgress = Math.max(0, Number(progress) || 0);
    const resolvedProgress =
      status === "completed" && media.mediaType !== "movie"
        ? Math.max(totalEps, wantedProgress)
        : wantedProgress;

    const entry = await Entry.create({
      user: req.user._id,
      mediaType: media.mediaType,
      externalId: canonical,
      status,
      rating: Number.isFinite(numericRating) ? numericRating : null,
      favorite: Boolean(favorite),
      progress: resolvedProgress,
      notes: String(notes).slice(0, 500),
      startedAt: new Date(),
      finishedAt: status === "completed" ? new Date() : null,
      media: toEntryMedia(media),
    });

    await Activity.create({
      user: req.user._id,
      type: status === "completed" ? "completed" : "added",
      mediaType: entry.mediaType,
      externalId: entry.externalId,
      title: entry.media.title,
      poster: entry.media.poster,
      meta: { status, rating: entry.rating },
    });

    return res.status(201).json({ entry });
  } catch (err) {
    if (err.code === 11000)
      return res.status(409).json({ message: "Already in your library" });
    return next(err);
  }
});

/** PATCH /api/library/:id — edit status, rating, progress, notes, favorite. */
router.patch("/:id", requireAuth, async (req, res, next) => {
  try {
    const entry = await Entry.findOne({
      _id: req.params.id,
      user: req.user._id,
    });
    if (!entry) return res.status(404).json({ message: "Entry not found" });

    const { status, rating, progress, notes, favorite } = req.body || {};
    const before = {
      status: entry.status,
      rating: entry.rating,
      favorite: entry.favorite,
    };

    if (status !== undefined) {
      if (!STATUSES.includes(status))
        return res.status(400).json({ message: "Unknown status" });
      entry.status = status;
      if (status === "completed")
        entry.finishedAt = entry.finishedAt || new Date();
      if (status === "watching")
        entry.startedAt = entry.startedAt || new Date();
    }
    if (rating !== undefined) {
      const n =
        rating === null || rating === ""
          ? null
          : Math.min(10, Math.max(1, Number(rating)));
      entry.rating = Number.isFinite(n) ? n : null;
    }
    if (progress !== undefined)
      entry.progress = Math.max(0, Number(progress) || 0);
    if (notes !== undefined) entry.notes = String(notes).slice(0, 500);
    if (favorite !== undefined) entry.favorite = Boolean(favorite);

    // Marking a series/anime "completed" fills the episode counter to the end.
    // (An explicit progress value in the same request still wins.)
    if (
      status === "completed" &&
      entry.mediaType !== "movie" &&
      progress === undefined
    ) {
      const totalEps = Number(entry.media?.episodes) || 0;
      if (totalEps > 0) entry.progress = totalEps;
    }

    await entry.save();

    const activities = [];
    if (entry.status === "completed" && before.status !== "completed") {
      activities.push({ type: "completed" });
    }
    if (entry.rating && entry.rating !== before.rating)
      activities.push({ type: "rated" });
    if (entry.favorite && !before.favorite)
      activities.push({ type: "favorited" });

    if (activities.length) {
      await Activity.insertMany(
        activities.map(({ type }) => ({
          user: req.user._id,
          type,
          mediaType: entry.mediaType,
          externalId: entry.externalId,
          title: entry.media.title,
          poster: entry.media.poster,
          meta: { rating: entry.rating, status: entry.status },
        })),
      );
    }

    res.json({ entry });
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/library/:id — remove from profile. */
router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    const deleted = await Entry.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });
    if (!deleted) return res.status(404).json({ message: "Entry not found" });
    res.json({ message: "Removed from library", id: req.params.id });
  } catch (err) {
    next(err);
  }
});

/** GET /api/library/status/:externalId — quick lookup so detail pages can show "in your library". */
router.get("/status/:externalId", optionalAuth, async (req, res, next) => {
  try {
    if (!req.user) return res.json({ entry: null });
    const entry = await Entry.findOne({
      user: req.user._id,
      externalId: req.params.externalId,
    }).lean();
    res.json({ entry: entry || null });
  } catch (err) {
    next(err);
  }
});

/** GET /api/library/public/:username — someone else's public profile summary. */
router.get("/public/:username", optionalAuth, async (req, res, next) => {
  try {
    const user = await User.findOne({ username: req.params.username }).lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    if (!user.isPublic && String(req.user?._id) !== String(user._id)) {
      return res.status(403).json({ message: "This profile is private" });
    }
    const entries = await Entry.find({ user: user._id })
      .sort({ updatedAt: -1 })
      .lean();
    const byType = { movie: 0, tv: 0, anime: 0 };
    const byStatus = {
      watching: 0,
      completed: 0,
      planned: 0,
      dropped: 0,
      on_hold: 0,
    };
    for (const e of entries) {
      byType[e.mediaType] = (byType[e.mediaType] || 0) + 1;
      byStatus[e.status] = (byStatus[e.status] || 0) + 1;
    }
    res.json({
      user: {
        id: user._id,
        username: user.username,
        displayName: user.displayName || user.username,
        bio: user.bio,
        avatar: user.avatar,
        favoriteGenres: user.favoriteGenres,
        createdAt: user.createdAt,
      },
      entries,
      stats: { total: entries.length, byType, byStatus },
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/library/feed — recent public activity site-wide. */
router.get("/feed", async (_req, res, next) => {
  try {
    const items = await Activity.find({
      type: {
        $in: ["added", "completed", "rated", "favorited", "profile_joined"],
      },
    })
      .sort({ createdAt: -1 })
      .limit(24)
      .populate("user", "username displayName avatar")
      .lean();
    res.json({
      items: items
        .filter((i) => i.user)
        .map((i) => ({
          id: i._id,
          type: i.type,
          title: i.title,
          poster: i.poster,
          mediaType: i.mediaType,
          externalId: i.externalId,
          meta: i.meta,
          createdAt: i.createdAt,
          user: {
            username: i.user.username,
            displayName: i.user.displayName || i.user.username,
            avatar: i.user.avatar,
          },
        })),
    });
  } catch (err) {
    next(err);
  }
});

export { STATUS_LABEL };
export default router;

/**
 * POST /api/library/recommendations — "Because you watched …" for the signed-in
 * user. Send `{ ids: [...] }` to preview picks for titles that are not saved yet
 * (used while building a vault); otherwise the whole library is used as the seed.
 */
router.post("/recommendations", requireAuth, async (req, res, next) => {
  try {
    const { recommendationsFor, recommendationsForUser } =
      await import("../services/recommend.js");
    const preview = Array.isArray(req.body?.ids)
      ? req.body.ids.slice(0, 6)
      : null;
    if (preview?.length) {
      // Translate loose ids into entry-like seeds using cached catalog detail.
      const seeds = [];
      for (const id of preview) {
        // eslint-disable-next-line no-await-in-loop
        const d = await detail(id).catch(() => null);
        if (d) {
          seeds.push({
            externalId: d.id,
            mediaType: d.mediaType,
            rating: 9,
            favorite: true,
            status: "completed",
            media: {
              title: d.title,
              poster: d.poster || "",
              year: d.year,
              genres: d.genres || [],
            },
          });
        }
      }
      const data = await recommendationsFor(seeds, { limit: 12 });
      return res.json(data);
    }
    const data = await recommendationsForUser(req.user._id, { limit: 12 });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** GET /api/library/recommendations — same as POST with no body. */
router.get("/recommendations", requireAuth, async (req, res, next) => {
  try {
    const { recommendationsForUser } = await import("../services/recommend.js");
    res.json(await recommendationsForUser(req.user._id, { limit: 12 }));
  } catch (err) {
    next(err);
  }
});
