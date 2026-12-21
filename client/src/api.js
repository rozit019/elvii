const TOKEN_KEY = "mv_token";
const USER_KEY = "mv_user";

/**
 * Storage that also works when the app runs inside a sandboxed preview iframe.
 *
 * A sandboxed iframe without `allow-same-origin` gets an opaque origin, where
 * touching `localStorage` / `sessionStorage` / `document.cookie` throws
 * SecurityError. `window.name` does survive navigations in the same tab, so we
 * fall back to it and keep the session alive there too.
 */
const NS = "__mv__";
const createStore = () => {
  try {
    const ls = window.localStorage;
    const probe = `${NS}probe`;
    ls.setItem(probe, "1");
    ls.removeItem(probe);
    return {
      get: (k) => ls.getItem(k),
      set: (k, v) => (v == null ? ls.removeItem(k) : ls.setItem(k, v)),
      persistent: true,
    };
  } catch {
    /* opaque origin (sandboxed iframe) → use window.name */
    const readBag = () => {
      try {
        const parsed = JSON.parse(window.name || "{}");
        return parsed && typeof parsed === "object" && parsed[NS]
          ? parsed[NS]
          : {};
      } catch {
        return {};
      }
    };
    const writeBag = (bag) => {
      try {
        const parsed = JSON.parse(window.name || "{}");
        const base =
          parsed && typeof parsed === "object" && parsed[NS] ? parsed : {};
        base[NS] = bag;
        window.name = JSON.stringify(base);
      } catch {
        try {
          window.name = JSON.stringify({ [NS]: bag });
        } catch {
          /* nothing else we can do */
        }
      }
    };
    const mem = new Map();
    return {
      get: (k) => {
        const bag = readBag();
        if (k in bag) return bag[k];
        return mem.has(k) ? mem.get(k) : null;
      },
      set: (k, v) => {
        const bag = readBag();
        if (v == null) delete bag[k];
        else bag[k] = String(v);
        writeBag(bag);
        if (v == null) mem.delete(k);
        else mem.set(k, String(v));
      },
      persistent: false,
    };
  }
};

const store = createStore();

export const getToken = () => store.get(TOKEN_KEY) || "";

export const setToken = (token) => store.set(TOKEN_KEY, token || null);

/** Cached copy of the signed-in user, so the UI can restore instantly. */
export const getCachedUser = () => {
  try {
    const raw = store.get(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setCachedUser = (user) => {
  try {
    store.set(USER_KEY, user ? JSON.stringify(user) : null);
  } catch {
    /* storage unavailable */
  }
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Thin fetch wrapper: JSON in/out, attaches the JWT, normalises errors. */
export async function api(
  path,
  { method = "GET", body, signal, auth = true } = {},
) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiError("Network error — is the server running?", 0);
  }

  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401)
      window.dispatchEvent(new CustomEvent("mv:unauthorized"));
    throw new ApiError(
      data?.message || `Request failed (${res.status})`,
      res.status,
    );
  }
  return data;
}

/* ------------------------------------ endpoint helpers ------------------------------------ */

export const catalogApi = {
  search: (q, type = "all", signal) =>
    api(`/search?q=${encodeURIComponent(q)}&type=${type}`, {
      signal,
      auth: false,
    }),
  trending: (signal) => api("/trending", { signal, auth: false }),
  discover: ({ type = "all", genre = "", page = 1 } = {}, signal) =>
    api(
      `/discover?type=${type}${genre ? `&genre=${encodeURIComponent(genre)}` : ""}&page=${page}`,
      { signal, auth: false },
    ),
  genres: (signal) => api("/genres", { signal, auth: false }),
  detail: (id, signal) =>
    api(`/media/${encodeURIComponent(id)}`, { signal, auth: false }),
};

export const libraryApi = {
  list: (params = {}, signal) => {
    const qs = new URLSearchParams(params).toString();
    return api(`/library${qs ? `?${qs}` : ""}`, { signal });
  },
  stats: (signal) => api("/library/stats", { signal }),
  add: (payload) => api("/library", { method: "POST", body: payload }),
  update: (entryId, payload) =>
    api(`/library/${entryId}`, { method: "PATCH", body: payload }),
  remove: (entryId) => api(`/library/${entryId}`, { method: "DELETE" }),
  statusFor: (externalId, signal) =>
    api(`/library/status/${encodeURIComponent(externalId)}`, { signal }),
  publicProfile: (username, signal) =>
    api(`/library/public/${encodeURIComponent(username)}`, {
      signal,
      auth: false,
    }),
  feed: (signal) => api("/library/feed", { signal, auth: false }),
  recommendations: (signal) => api("/library/recommendations", { signal }),
  recsFor: (ids) =>
    api("/library/recommendations", { method: "POST", body: { ids } }),
};

export const authApi = {
  register: (payload) =>
    api("/auth/register", { method: "POST", body: payload, auth: false }),
  login: (payload) =>
    api("/auth/login", { method: "POST", body: payload, auth: false }),
  me: (signal) => api("/auth/me", { signal }),
  updateMe: (payload) => api("/auth/me", { method: "PATCH", body: payload }),
  avatars: (signal) => api("/auth/avatars", { signal, auth: false }),
};
