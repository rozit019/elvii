import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { catalogApi } from '../api.js';
import Icon from './Icon.jsx';
import { formatScore, mediaHref, typeBadge } from '../lib/format.js';

const RECENT_KEY = 'mv_recent_searches';

const readRecent = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.slice(0, 5) : [];
  } catch {
    return [];
  }
};

const saveRecent = (term) => {
  const t = term.trim();
  if (!t) return;
  const next = [t, ...readRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
};

/**
 * Search box that shows results while you type.
 *
 *   • ≥2 characters → debounced instant results (movies, shows, anime)
 *   • ↑/↓ to move, Enter to open, Esc to dismiss
 *   • empty field → your recent searches
 *
 * `variant` = 'nav' (compact, in the top bar) | 'hero' (big, home page).
 */
export default function SearchSuggest({
  variant = 'nav',
  value,
  onChange,
  onSubmit,
  placeholder = 'Search movies, shows, anime…',
  autoFocus = false,
  inputRef: outerRef,
  user,
}) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const ownRef = useRef(null);
  const inputRef = outerRef || ownRef;
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState(readRecent);
  const [dismissed, setDismissed] = useState(false);
  const timer = useRef(null);
  const abortRef = useRef(null);

  const q = value.trim();

  // Fetch suggestions as the user types.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (abortRef.current) abortRef.current.abort();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      setActive(-1);
      return undefined;
    }
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    timer.current = setTimeout(() => {
      catalogApi
        .search(q, 'all', controller.signal)
        .then((res) => {
          setResults((res.results || []).slice(0, 8));
          setActive(-1);
          setLoading(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 260);
    return () => clearTimeout(timer.current);
  }, [q, user?.id]);

  // Close on outside click.
  useEffect(() => {
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const rows = useMemo(() => (q.length >= 2 ? results : []), [q, results]);
  const showRecent = q.length < 2 && recent.length > 0;

  const go = (term) => {
    const t = String(term).trim();
    if (!t) return;
    saveRecent(t);
    setRecent(readRecent());
    setOpen(false);
    setResults([]);
    onSubmit?.(t);
    onChange('');
    inputRef.current?.blur();
  };

  const pick = (item) => {
    saveRecent(q || item.title);
    setOpen(false);
    setResults([]);
    onChange('');
    navigate(mediaHref(item));
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setDismissed(true);
      return;
    }
    if (!rows.length) {
      if (e.key === 'Enter' && q) {
        e.preventDefault();
        go(q);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % rows.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? rows.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && rows[active]) pick(rows[active]);
      else if (q) go(q);
    }
  };

  const big = variant === 'hero';

  return (
    <div className={`suggest-wrap ${big ? 'suggest-hero' : 'suggest-nav'}`} ref={wrapRef}>
      <div className="suggest-form" role="search">
        <Icon name="search" size={big ? 20 : 15} color="var(--faint)" />
        <input
          ref={inputRef}
          type="search"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setDismissed(false);
            setOpen(true);
          }}
          onFocus={() => {
            setDismissed(false);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Search movies, shows and anime"
          aria-autocomplete="list"
          aria-expanded={open}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck="false"
          enterKeyHint="search"
        />
        {loading && <span className="suggest-spinner" aria-hidden="true" />}
        {value && !loading && (
          <button
            type="button"
            className="suggest-clear"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <Icon name="cross-small" size={13} />
          </button>
        )}
        {big && (
          <button type="button" className="btn btn-primary" style={{ borderRadius: 13, padding: '11px 20px' }} onClick={() => go(q)}>
            <Icon name="search" size={16} />
            <span className="hidden-mobile">Search</span>
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && !dismissed && (q.length >= 2 || showRecent) && (
          <motion.div
            className="suggest-panel"
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {showRecent && (
              <>
                <div className="suggest-head">
                  <span>Recent searches</span>
                  <button
                    type="button"
                    className="suggest-link"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      localStorage.removeItem(RECENT_KEY);
                      setRecent([]);
                    }}
                  >
                    Clear
                  </button>
                </div>
                {recent.map((r) => (
                  <button key={r} type="button" className="suggest-row suggest-recent" onMouseDown={(e) => e.preventDefault()} onClick={() => go(r)}>
                    <Icon name="clock" size={14} color="var(--faint)" />
                    <span className="suggest-text">{r}</span>
                    <Icon name="arrow-small-right" size={13} color="var(--faint)" />
                  </button>
                ))}
              </>
            )}

            {q.length >= 2 && rows.length > 0 && (
              <>
                <div className="suggest-head">
                  <span>Top matches</span>
                  <span className="suggest-hint">↑↓ to browse · Enter to open</span>
                </div>
                {rows.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active === i}
                    className={`suggest-row ${active === i ? 'active' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(item)}
                  >
                    <span className="suggest-poster">
                      {item.poster ? <img src={item.poster} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.opacity = '0')} /> : '🎬'}
                    </span>
                    <span className="suggest-text">
                      <b>{item.title}</b>
                      <small>
                        {item.year || '—'} · {typeBadge(item.mediaType)}
                        {item.genres?.length ? ` · ${item.genres.slice(0, 2).join(', ')}` : ''}
                      </small>
                    </span>
                    {item.score != null && (
                      <span className="suggest-score">
                        <Icon name="star" size={11} />
                        {formatScore(item.score)}
                      </span>
                    )}
                  </button>
                ))}
                <button type="button" className="suggest-all" onMouseDown={(e) => e.preventDefault()} onClick={() => go(q)}>
                  See all results for “{q}”
                  <Icon name="arrow-small-right" size={13} />
                </button>
              </>
            )}

            {q.length >= 2 && !rows.length && !loading && (
              <div className="suggest-empty">
                <Icon name="search" size={18} color="var(--faint)" />
                <div>
                  <b>No matches for “{q}”</b>
                  <p>Try a shorter title, or check the spelling.</p>
                </div>
              </div>
            )}
            {q.length >= 2 && loading && !rows.length && (
              <div className="suggest-skeleton">
                {[0, 1, 2].map((i) => (
                  <div className="suggest-row" key={i}>
                    <span className="skeleton" style={{ width: 34, height: 48, borderRadius: 6 }} />
                    <span className="suggest-text">
                      <span className="skeleton" style={{ width: '58%', height: 12, marginBottom: 7 }} />
                      <span className="skeleton" style={{ width: '34%', height: 10 }} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
