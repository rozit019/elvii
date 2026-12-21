/**
 * Seeds a demo account so there's something to explore immediately.
 *
 *   cd server && npm run seed
 *
 * Creates (or resets) the user  demo / demo@elvi.app / demopass123
 * and fills their vault with a handful of well-known movies, shows and anime.
 */
import { connectDB } from './db.js';
import User from './models/User.js';
import Entry from './models/Entry.js';
import Activity from './models/Activity.js';
import { detail } from './services/catalog.js';
import { toEntryMedia } from './providers/normalize.js';

const DEMO = { username: 'demo', email: 'demo@elvi.app', password: 'demopass123', displayName: 'Demo Viewer', avatar: '/avatars/avatar-01.png', bio: 'Just a demo account showcasing what an Elvi profile looks like. Feel free to poke around!' };

const PICKS = [
  { id: 'imdb:tt1375666', status: 'completed', rating: 10, favorite: true, notes: 'Still Nolan’s cleanest puzzle box.' }, // Inception
  { id: 'imdb:tt0903747', status: 'watching', progress: 34, rating: 10, favorite: true }, // Breaking Bad
  { id: 'imdb:tt1160419', status: 'completed', rating: 9 }, // Dune
  { id: 'imdb:tt15398776', status: 'completed', rating: 9 }, // Oppenheimer
  { id: 'imdb:tt0816692', status: 'completed', rating: 9 }, // Interstellar
  { id: 'imdb:tt0944947', status: 'completed', rating: 8 }, // Game of Thrones
  { id: 'imdb:tt4574334', status: 'watching', progress: 8, rating: 9 }, // Stranger Things
  { id: 'imdb:tt3581920', status: 'watching', progress: 3, rating: 9 }, // The Last of Us
  { id: 'imdb:tt0468569', status: 'completed', rating: 10 }, // The Dark Knight
  { id: 'imdb:tt0111161', status: 'completed', rating: 10 }, // Shawshank
  { id: 'imdb:tt6751668', status: 'planned' }, // Parasite
  { id: 'imdb:tt0110912', status: 'completed', rating: 9 }, // Pulp Fiction
  { id: 'anilist:154587', status: 'completed', rating: 10, favorite: true }, // Frieren
  { id: 'anilist:16498', status: 'completed', rating: 9, favorite: true }, // Attack on Titan
  { id: 'anilist:21', status: 'watching', progress: 420, rating: 9 }, // One Piece
  { id: 'anilist:1535', status: 'completed', rating: 10 }, // Death Note
  { id: 'anilist:5114', status: 'completed', rating: 10 }, // FMA Brotherhood
  { id: 'anilist:113415', status: 'completed', rating: 8 }, // Jujutsu Kaisen
  { id: 'anilist:21087', status: 'completed', rating: 9 }, // One Punch Man
  { id: 'anilist:13601', status: 'planned' }, // Psycho-Pass
];

async function run() {
  await connectDB();
  console.log('✓ connected to MongoDB');

  const existing = await User.findOne({ username: DEMO.username });
  if (existing) {
    await Entry.deleteMany({ user: existing._id });
    await Activity.deleteMany({ user: existing._id });
    await User.deleteOne({ _id: existing._id });
    console.log('↺ removed previous demo account');
  }

  const user = await User.create(DEMO);
  console.log(`✓ created demo user  (login: ${DEMO.username} / ${DEMO.password})`);

  await Activity.create({ user: user._id, type: 'profile_joined', title: `${DEMO.displayName} joined Elvi` });

  let added = 0;
  for (const pick of PICKS) {
    try {
      const media = await detail(pick.id);
      if (!media) {
        console.warn(`  ! skipped ${pick.id} (not found upstream)`);
        continue;
      }
      // The API is rate limited (AniList) and occasionally flaky — retry a couple of times.
      let entry = null;
      for (let attempt = 0; attempt < 3 && !entry; attempt += 1) {
        try {
          entry = await Entry.create({
            user: user._id,
            mediaType: media.mediaType,
            externalId: media.id,
            status: pick.status,
            rating: pick.rating ?? null,
            favorite: Boolean(pick.favorite),
            progress: pick.progress ?? 0,
            notes: pick.notes || '',
            startedAt: new Date(),
            finishedAt: pick.status === 'completed' ? new Date() : null,
            media: toEntryMedia(media),
          });
        } catch (err) {
          if (attempt === 2) throw err;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
      added += 1;

      if (pick.status === 'completed') {
        await Activity.create({ user: user._id, type: 'completed', mediaType: entry.mediaType, externalId: entry.externalId, title: entry.media.title, poster: entry.media.poster, meta: { rating: entry.rating } });
      } else {
        await Activity.create({ user: user._id, type: 'added', mediaType: entry.mediaType, externalId: entry.externalId, title: entry.media.title, poster: entry.media.poster, meta: { status: entry.status } });
      }
      if (pick.favorite) {
        await Activity.create({ user: user._id, type: 'favorited', mediaType: entry.mediaType, externalId: entry.externalId, title: entry.media.title, poster: entry.media.poster });
      }
      process.stdout.write(`  + ${entry.media.title}${pick.status === 'completed' ? ' ✓' : ''}\n`);
    } catch (err) {
      console.warn(`  ! skipped ${pick.id}: ${err.message}`);
    }
  }

  console.log(`\n✅ seeded ${added} entries into the demo vault`);
  process.exit(0);
}

run().catch((err) => {
  console.error('seed failed:', err);
  process.exit(1);
});
