// Tiny in-memory TTL cache + request coalescing.
// Keeps us friendly to the free upstream APIs (AniList rate-limits at ~30 req/min).
const store = new Map();
const inflight = new Map();

export function cacheGet(key) {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value;
}

export function cacheSet(key, value, ttlMs) {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  // Opportunistic cleanup so the map cannot grow unbounded.
  if (store.size > 800) {
    const now = Date.now();
    for (const [k, v] of store) if (v.expiresAt < now) store.delete(k);
  }
  return value;
}

/** Returns cached value, or runs `fn` once even if called concurrently with the same key. */
export async function cached(key, ttlMs, fn) {
  const hit = cacheGet(key);
  if (hit !== undefined) return hit;
  if (inflight.has(key)) return inflight.get(key);
  const promise = (async () => {
    try {
      const value = await fn();
      cacheSet(key, value, ttlMs);
      return value;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, promise);
  return promise;
}

export const TTL = {
  SHORT: 5 * 60 * 1000, // search results
  MEDIUM: 30 * 60 * 1000, // trending / catalogs
  LONG: 6 * 60 * 60 * 1000, // details
};
