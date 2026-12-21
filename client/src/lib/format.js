export const TYPE_LABEL = { movie: 'Movie', tv: 'TV Show', anime: 'Anime' };

export const STATUS_META = {
  watching: { label: 'Watching', icon: '▶', color: '#0e7490', emoji: '📺' },
  completed: { label: 'Completed', icon: '✓', color: '#15803d', emoji: '✅' },
  planned: { label: 'Plan to watch', icon: '＋', color: '#4338ca', emoji: '🔖' },
  dropped: { label: 'Dropped', icon: '✕', color: '#be123c', emoji: '🚫' },
  on_hold: { label: 'On hold', icon: '⏸', color: '#b45309', emoji: '⏸️' },
};

export const STATUS_ORDER = ['watching', 'completed', 'planned', 'on_hold', 'dropped'];

export const SUGGESTIONS = [
  'One Piece', 'Breaking Bad', 'Dune', 'Frieren', 'Attack on Titan', 'Interstellar',
  'Stranger Things', 'Your Name', 'The Last of Us', 'Jujutsu Kaisen',
];

export const formatScore = (score) => (score === null || score === undefined ? '—' : Number(score).toFixed(1));

export const mediaHref = (item) => `/title/${encodeURIComponent(item.id)}?type=${item.mediaType}`;

export const typeBadge = (type) => ({ movie: 'Movie', tv: 'TV', anime: 'Anime' }[type] || type);

export const timeAgo = (date) => {
  if (!date) return '';
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
};

export const formatDate = (date) => {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

export const monthLabel = (ym) => {
  const [y, m] = String(ym).split('-');
  const d = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'short' });
};

export const runtimeLabel = (runtime) => {
  if (!runtime) return '';
  const n = Number.parseInt(runtime, 10);
  if (!Number.isFinite(n)) return runtime;
  if (n < 60) return `${n}m`;
  return `${Math.floor(n / 60)}h ${n % 60 ? `${n % 60}m` : ''}`.trim();
};

export const activityText = (item) => {
  const t = item?.type;
  const name = item?.user?.displayName || item?.user?.username || 'Someone';
  switch (t) {
    case 'completed':
      return `${name} finished ${item.title}`;
    case 'rated':
      return `${name} rated ${item.title} ${item.meta?.rating}/10`;
    case 'favorited':
      return `${name} favorited ${item.title}`;
    case 'profile_joined':
      return `${name} joined Elvi`;
    default:
      return `${name} added ${item.title} to their vault`;
  }
};
