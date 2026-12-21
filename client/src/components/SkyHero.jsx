import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import Icon from "./Icon.jsx";
import SearchSuggest from "./SearchSuggest.jsx";

/* Nine-cover fan, loosely themed around the medium it shows. */
const ROLES = [
  "movie",
  "tv",
  "anime",
  "movie",
  "tv",
  "anime",
  "movie",
  "tv",
  "anime",
];
const FALLBACK_POSTER =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300"><rect width="200" height="300" fill="#dfe9f7"/><g fill="none" stroke="#a9bdd8" stroke-width="5" stroke-linejoin="round"><rect x="62" y="118" width="76" height="52" rx="8"/><path d="M62 132h76M62 156h76M78 118v-8h44v8"/></g></svg>`,
  );

const pickCovers = (hero) => {
  const pool = (hero || []).filter((m) => m.poster);
  const used = new Set();
  const out = [];
  for (const role of ROLES) {
    const hit = pool.find((m) => m.mediaType === role && !used.has(m.id));
    const any = hit || pool.find((m) => !used.has(m.id));
    if (any) {
      used.add(any.id);
      out.push(any);
    }
  }
  return out;
};

/* Fisher–Yates — used to randomise the order cards pop in. */
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * Home hero: blue sky, drifting clouds and a curved fan of poster cards.
 * Cards pop in one by one in a random order, then keep floating — with
 * randomised rhythm so the row never looks like a loop.
 */
export default function SkyHero({ hero = [], onSearch, loading = false }) {
  const [q, setQ] = useState("");
  const reduce = useReducedMotion();
  const hostRef = useRef(null);
  // A fresh id per mount: forces every card to re-pop on each visit/reload.
  const runId = useRef(0);
  if (!runId.current) runId.current = Math.random().toString(36).slice(2, 8);

  const covers = useMemo(() => pickCovers(hero), [hero]);

  // Random pop order + per-card float rhythm, generated once per mount.
  const entries = useMemo(() => {
    const cards = covers.map((item, i) => ({
      item,
      i,
      delay: 0,
      dur: 5.6 + Math.random() * 3.6, // float cycle seconds
      offset: Math.random() * 6, // phase offset so nothing bobs in sync
    }));
    // The arc is fixed (index = position), but the order they pop in is shuffled.
    const order = shuffle(cards.map((_, idx) => idx));
    const delays = new Map();
    order.forEach((cardIdx, step) => {
      delays.set(cardIdx, 0.22 + step * 0.2 + Math.random() * 0.14);
    });
    return cards.map((c) => ({ ...c, delay: delays.get(c.i) }));
  }, [covers]);

  // Geometry: outer cards smaller / lower / tucked behind (recomputed per card).
  const layout = useMemo(() => {
    const n = Math.max(covers.length, 1);
    const center = (n - 1) / 2;
    const map = {};
    covers.forEach((item, i) => {
      const t = center === 0 ? 0 : (i - center) / center;
      const at = Math.abs(t);
      map[item.id] = {
        y: at * 34,
        rotate: t * 8,
        scale: 1 - at * 0.17,
        z: 20 - Math.round(at * 12),
        blur: at > 0.74 ? 1 : 0,
        opacity: at > 0.9 ? 0.88 : 1,
        t,
      };
    });
    return map;
  }, [covers]);

  // Ambience: parallax clouds/stars on scroll + a gentle pointer tilt.
  useEffect(() => {
    if (reduce) return undefined;
    let raf = 0;
    let lastY = -1;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        const top = hostRef.current?.getBoundingClientRect().top ?? 0;
        const y = Math.max(0, -top);
        if (Math.abs(y - lastY) < 0.5) {
          raf = 0;
          return;
        }
        lastY = y;
        hostRef.current?.style.setProperty("--sky-y", `${y}px`);
        raf = 0;
      });
    };
    // Pointer parallax: rAF-throttled, and skipped entirely on touch devices —
    // reading getBoundingClientRect() on every pointermove forced a layout on
    // each mouse move and made scrolling feel heavy.
    let moveRaf = 0;
    let px = 0;
    let py = 0;
    const applyMove = () => {
      moveRaf = 0;
      const el = hostRef.current;
      if (!el) return;
      el.style.setProperty("--px", px.toFixed(3));
      el.style.setProperty("--py", py.toFixed(3));
    };
    const onMove = (e) => {
      if (e.pointerType === "touch") return;
      const el = hostRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      px = (e.clientX - r.left) / r.width - 0.5;
      py = (e.clientY - r.top) / r.height - 0.5;
      if (!moveRaf) moveRaf = requestAnimationFrame(applyMove);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
      if (moveRaf) cancelAnimationFrame(moveRaf);
    };
  }, [reduce]);

  const stars = useMemo(
    () =>
      Array.from({ length: 34 }).map((_, i) => ({
        left: `${(i * 37.3) % 100}%`,
        top: `${(i * 17.9) % 52}%`,
        size: i % 7 === 0 ? 2.6 : 1.5,
        duration: `${2.6 + (i % 6) * 0.7}s`,
        delay: `${(i % 11) * 0.37}s`,
        dx: `${(Math.random() - 0.5) * 18}px`,
      })),
    [],
  );

  const floatStyle = (e) => ({
    animationDuration: `${e.dur}s`,
    animationDelay: `${-e.offset}s`,
  });

  return (
    <section className="sky" ref={hostRef} aria-label="Elvi hero">
      {/* ── sky, sun, clouds ── */}
      <div className="sky-canvas" aria-hidden="true">
        <div className="sky-stars">
          {stars.map((s, i) => (
            <span
              key={i}
              style={{
                left: s.left,
                top: s.top,
                width: s.size,
                height: s.size,
                animationDuration: s.duration,
                animationDelay: s.delay,
                "--dx": s.dx,
              }}
            />
          ))}
        </div>
        <span className="cloud cloud-1" />
        <span className="cloud cloud-2" />
        <span className="cloud cloud-3" />
        <span className="cloud cloud-4" />
        <div className="sky-horizon" />
      </div>

      {/* ── copy + search ── */}
      <div className="sky-content">
        <motion.div
          className="sky-eyebrow"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="sky-dot" /> Movies · Shows · Anime — one vault
        </motion.div>

        <motion.h1
          className="sky-title"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.62, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
        >
          Everything you watch,
          <br />
          <span className="sky-title-soft">one place in the sky.</span>
        </motion.h1>

        <motion.p
          className="sky-sub"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
        >
          Search movies, TV shows and anime, add what you&rsquo;ve watched, and
          let your profile show the story of your taste.
        </motion.p>

        <motion.div
          className="sky-search"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <SearchSuggest
            variant="hero"
            value={q}
            onChange={setQ}
            onSubmit={onSearch}
            placeholder="Search a movie, show or anime…"
          />
        </motion.div>

        <motion.div
          className="sky-cta"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.26, ease: [0.22, 1, 0.36, 1] }}
        >
          <Link to="/explore" className="btn btn-sky">
            <Icon name="telescope" size={16} /> Explore the catalog
          </Link>
          <Link to="/register" className="btn btn-sky-ghost">
            Create your profile <Icon name="arrow-small-right" size={15} />
          </Link>
        </motion.div>
      </div>

      {/* ── the fan of covers ── */}
      <div
        className="sky-fan"
        aria-hidden={loading}
        style={{ perspective: 1200 }}
      >
        {loading
          ? ROLES.map((_, i) => (
              <span className="sky-card sky-card-skeleton skeleton" key={i} />
            ))
          : entries.map((e, idx) => {
              const L = layout[e.item.id];
              return (
                <motion.div
                  key={`${runId.current}-${e.item.id}`}
                  className="sky-card"
                  style={{
                    zIndex: L.z,
                    filter: L.blur ? `blur(${L.blur}px)` : "none",
                    opacity: L.opacity,
                  }}
                  initial={{
                    opacity: 0,
                    y: L.y + 84,
                    scale: L.scale * 0.52,
                    rotate: L.rotate - 6,
                  }}
                  animate={{
                    opacity: L.opacity,
                    y: L.y,
                    scale: L.scale,
                    rotate: L.rotate,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 210,
                    damping: 15,
                    mass: 0.85,
                    delay: e.delay,
                    opacity: { duration: 0.22, delay: e.delay },
                  }}
                >
                  <div className="sky-card-float" style={floatStyle(e)}>
                    <Link
                      to={`/title/${encodeURIComponent(e.item.id)}?type=${e.item.mediaType}`}
                      tabIndex={-1}
                    >
                      <img
                        src={e.item.poster}
                        alt={e.item.title}
                        loading={Math.abs(L.t) < 0.4 ? "eager" : "lazy"}
                        onError={(ev) => {
                          ev.currentTarget.src = FALLBACK_POSTER;
                        }}
                      />
                      <span className="sky-card-gloss" />
                    </Link>
                    {Math.abs(L.t) < 0.2 && (
                      <span className="sky-card-tip">
                        <b>{e.item.title}</b>
                        <small>{e.item.year || "Featured"}</small>
                      </span>
                    )}
                  </div>
                </motion.div>
              );
            })}
      </div>
      <div className="sky-mist" aria-hidden="true" />
      <span className="sky-noise" aria-hidden="true" />
      <span className="sky-beam" aria-hidden="true" />
    </section>
  );
}

export function SkyHeroSkeleton() {
  return <SkyHero hero={[]} loading />;
}
