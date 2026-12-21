import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['added', 'completed', 'rated', 'favorited', 'profile_joined'], required: true },
    mediaType: { type: String, default: null },
    externalId: { type: String, default: null },
    title: { type: String, default: '' },
    poster: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

activitySchema.index({ createdAt: -1 });

export default mongoose.model('Activity', activitySchema);
