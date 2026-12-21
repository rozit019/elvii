import { Router } from 'express';
import User from '../models/User.js';
import Activity from '../models/Activity.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

// 23 default profile pictures shipped with the client (client/public/avatars).
// Stored as '/avatars/avatar-07.png' on the user document.
const AVATAR_COUNT = 23;
const AVATARS = Array.from({ length: AVATAR_COUNT }, (_, i) => `/avatars/avatar-${String(i + 1).padStart(2, '0')}.png`);

router.get('/avatars', (_req, res) => res.json({ avatars: AVATARS, count: AVATARS.length }));

router.post('/register', async (req, res, next) => {
  try {
    const { username, email, password, displayName } = req.body || {};
    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Username, email and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    const cleanUsername = String(username).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = await User.findOne({ $or: [{ username: cleanUsername }, { email: cleanEmail }] }).lean();
    if (existing) {
      return res.status(409).json({
        message: existing.email === cleanEmail ? 'That email is already registered' : 'That username is taken',
      });
    }
    const user = await User.create({
      username: cleanUsername,
      email: cleanEmail,
      password,
      displayName: (displayName || cleanUsername).slice(0, 40),
      avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
    });
    await Activity.create({
      user: user._id,
      type: 'profile_joined',
      title: `${user.displayName || user.username} joined Elvi`,
    });
    const token = signToken(user);
    return res.status(201).json({ token, user: user.toPrivateJSON() });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Username or email already in use' });
    if (err.name === 'ValidationError') {
      const first = Object.values(err.errors)[0];
      return res.status(400).json({ message: first?.message || 'Invalid signup details' });
    }
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) return res.status(400).json({ message: 'Email/username and password are required' });
    const id = String(identifier).trim();
    const user = await User.findOne({
      $or: [{ email: id.toLowerCase() }, { username: id }],
    }).select('+password');
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });
    const ok = await user.comparePassword(String(password));
    if (!ok) return res.status(401).json({ message: 'Invalid credentials' });
    const token = signToken(user);
    return res.json({ token, user: user.toPrivateJSON() });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: req.user.toPrivateJSON() });
});

router.patch('/me', requireAuth, async (req, res) => {
  const { displayName, bio, avatar, favoriteGenres, isPublic } = req.body || {};
  if (displayName !== undefined) req.user.displayName = String(displayName).slice(0, 40);
  if (bio !== undefined) req.user.bio = String(bio).slice(0, 280);
  if (avatar !== undefined) req.user.avatar = String(avatar).slice(0, 200);
  if (Array.isArray(favoriteGenres)) req.user.favoriteGenres = favoriteGenres.slice(0, 8).map(String);
  if (isPublic !== undefined) req.user.isPublic = Boolean(isPublic);
  await req.user.save();
  res.json({ user: req.user.toPrivateJSON() });
});

router.post('/me/password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) return res.status(400).json({ message: 'Both passwords are required' });
    if (String(newPassword).length < 6) return res.status(400).json({ message: 'New password must be at least 6 characters' });
    const user = await User.findById(req.user._id).select('+password');
    const ok = await user.comparePassword(String(currentPassword));
    if (!ok) return res.status(400).json({ message: 'Current password is incorrect' });
    user.password = String(newPassword);
    await user.save();
    res.json({ message: 'Password updated' });
  } catch (err) {
    return next(err);
  }
});

export default router;
