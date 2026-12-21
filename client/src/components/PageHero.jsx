import { motion, useReducedMotion } from 'framer-motion';

/**
 * Shared sky page-header.
 * The home page opens with a full sky hero (.sky); every other page uses this
 * shorter version of the same element — same blue gradient, drifting clouds,
 * twinkling stars and the lime accent — so the whole site reads as one place.
 *
 * Renders <section className="sky phero …"> so the navbar's glass pill
 * behaviour (.nav-over) keeps working, and the page's own content follows
 * inside the children slot (eyebrow / h1 / p / search bar / chips).
 */
export default function PageHero({ children, className = '', compact = false }) {
  const reduce = useReducedMotion();
  const stars = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

  return (
    <section className={`sky phero ${compact ? 'phero-compact' : ''} ${className}`}>
      <div className="sky-canvas" aria-hidden="true">
        <div className="sky-stars">
          {stars.map((i) => (
            <span
              key={i}
              style={{
                left: `${(i * 23.7 + 6) % 100}%`,
                top: `${(i * 13.3 + 8) % 62}%`,
                width: i % 5 === 0 ? 2.4 : 1.5,
                height: i % 5 === 0 ? 2.4 : 1.5,
                animationDuration: `${2.8 + (i % 5) * 0.8}s`,
                animationDelay: `${(i % 7) * 0.43}s`,
              }}
            />
          ))}
        </div>
        <span className="cloud cloud-1" />
        <span className="cloud cloud-3" />
        <span className="cloud cloud-4" />
        <div className="sky-horizon" />
      </div>

      <motion.div
        className="container phero-inner"
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={reduce ? undefined : { opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>

      <div className="sky-mist" aria-hidden="true" />
      <span className="sky-noise" aria-hidden="true" />
      <span className="sky-beam" aria-hidden="true" />
    </section>
  );
}
