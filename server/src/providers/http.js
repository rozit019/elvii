import { USER_AGENT } from '../config.js';

export class UpstreamError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
    this.name = 'UpstreamError';
  }
}

/** fetch JSON with a sane timeout and consistent headers. */
export async function fetchJSON(url, { timeout = 9000, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      // Preserve meaningful 4xx codes (404 missing, 429 rate limited) so callers can react.
      const status = res.status >= 500 ? 502 : res.status;
      throw new UpstreamError(`Upstream responded ${res.status} for ${url}`, status);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof UpstreamError) throw err;
    if (err.name === 'AbortError') throw new UpstreamError(`Upstream timed out: ${url}`, 504);
    throw new UpstreamError(`Upstream request failed: ${err.message}`, 502);
  } finally {
    clearTimeout(timer);
  }
}

/** Run async tasks with limited concurrency, preserving order. Failed tasks resolve to null. */
export async function mapLimit(items, limit, task) {
  const results = new Array(items.length).fill(null);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        results[index] = await task(items[index], index);
      } catch {
        results[index] = null;
      }
    }
  });
  await Promise.all(workers);
  return results;
}
