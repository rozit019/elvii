import mongoose from 'mongoose';

export const MEDIA_TYPES = ['movie', 'tv', 'anime'];
export const STATUSES = ['watching', 'completed', 'planned', 'dropped', 'on_hold'];

/**
 * A library entry: one piece of media a user has added to their profile.
 * The `media` sub-document is a denormalised snapshot from the upstream
 * provider, so the profile renders instantly without re-hitting the APIs.
 */
const entrySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mediaType: { type: String, enum: MEDIA_TYPES, required: true },
    // Source-qualified id, e.g. "tmdb:tt1375666", "anilist:16498"
    externalId: { type: String, required: true },
    status: { type: String, enum: STATUSES, default: 'completed', index: true },
    rating: { type: Number, min: 1, max: 10, default: null },
    favorite: { type: Boolean, default: false },
    progress: { type: Number, default: 0 }, // episodes watched (tv / anime)
    notes: { type: String, maxlength: 500, default: '' },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    media: {
      title: { type: String, required: true },
      altTitle: { type: String, default: '' },
      year: { type: String, default: '' },
      poster: { type: String, default: '' },
      backdrop: { type: String, default: '' },
      genres: { type: [String], default: [] },
      synopsis: { type: String, default: '' },
      score: { type: Number, default: null }, // 0-10
      episodes: { type: Number, default: null }, // total episodes for series
      runtime: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

entrySchema.index({ user: 1, externalId: 1 }, { unique: true });
entrySchema.index({ user: 1, status: 1 });

export default mongoose.model('Entry', entrySchema);
