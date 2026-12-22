import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import Avatar from "./Avatar.jsx";
import SearchSuggest from "./SearchSuggest.jsx";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/explore", label: "Explore" },
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [q, setQ] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const menuRef = useRef(null);

  const onProfile =
    Boolean(user) && location.pathname === `/u/${user.username}`;
  // Every page now opens on a sky header (home hero, or PageHero on inner pages),
  // so the bar always floats as the glass pill — it only turns solid on scroll.
  const overSky = true;

  // The bar floats transparently over the home hero, then settles into a solid
  // pill with a shadow as soon as the page scrolls.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 1);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close everything on navigation.
  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  // Leaving a search page clears the box in the bar.
  useEffect(() => {
    if (!location.pathname.startsWith("/search")) setQ("");
  }, [location.pathname]);

  // Escape closes the mobile drawer, and the page behind it stays put while open.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  // Close the account menu on outside click / Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target))
        setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const submitTerm = (term) => {
    setQ("");
    setMobileOpen(false);
    navigate(`/search?q=${encodeURIComponent(term)}`);
  };

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const links = [
    ...LINKS,
    ...(user ? [{ to: `/u/${user.username}`, label: "My profile" }] : []),
  ];

  return (
    <>
      <header
        className={`navbar ${overSky ? "nav-over" : ""} ${scrolled ? "nav-solid" : ""}`}
      >
        <div className="navbar-inner">
          <Link to="/" className="logo" aria-label="Elvi home">
            <span className="logo-mark">
              <Icon name="play" size={15} solid />
            </span>
            <span className="logo-text">
              El<span>vi</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            {links.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `nav-link ${isActive || (to !== "/" && onProfile && label === "My profile") ? "active" : ""}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>

          <SearchSuggest
            variant="nav"
            value={q}
            onChange={setQ}
            onSubmit={submitTerm}
            user={user}
          />

          <div className="nav-actions">
            {user ? (
              <div className="nav-user-wrap" ref={menuRef}>
                <button
                  type="button"
                  className={`nav-user-btn ${menuOpen ? "open" : ""}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <Avatar avatar={user.avatar} size="sm" alt={user.username} />
                  <span className="nav-user-name">
                    {user.displayName || user.username}
                  </span>
                  <Icon
                    name="angle-small-down"
                    size={13}
                    className="nav-chev"
                  />
                </button>

                {menuOpen && (
                  <div className="nav-menu" role="menu">
                    <div className="nav-menu-head">
                      <Avatar
                        avatar={user.avatar}
                        size="md"
                        alt={user.username}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div className="nav-menu-name">
                          {user.displayName || user.username}
                        </div>
                        <div className="nav-menu-handle">@{user.username}</div>
                      </div>
                    </div>
                    <Link
                      to={`/u/${user.username}`}
                      className="nav-menu-item"
                      role="menuitem"
                    >
                      <Icon name="user" size={15} /> My profile
                    </Link>
                    <Link
                      to={`/u/${user.username}#vault`}
                      className="nav-menu-item"
                      role="menuitem"
                    >
                      <Icon name="bookmark" size={15} /> My vault
                    </Link>
                    <Link
                      to={`/u/${user.username}?edit=1`}
                      className="nav-menu-item"
                      role="menuitem"
                    >
                      <Icon name="settings" size={15} /> Edit profile
                    </Link>
                    <div className="nav-menu-sep" />
                    <button
                      type="button"
                      className="nav-menu-item danger"
                      role="menuitem"
                      onClick={handleLogout}
                    >
                      <Icon name="exit" size={15} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="nav-auth">
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Sign in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  <Icon name="sparkles" size={14} /> Join free
                </Link>
              </div>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              <Icon
                name={mobileOpen ? "cross-small" : "menu-burger"}
                size={18}
              />
            </button>
          </div>
        </div>
      </header>

      {/* inline display keeps the drawer working even if the stylesheet rule is stale */}
      <div
        className={`mobile-menu ${mobileOpen ? "open" : ""}`}
        style={mobileOpen ? { display: "flex" } : undefined}
      >
        <SearchSuggest
          variant="hero"
          value={q}
          onChange={setQ}
          onSubmit={submitTerm}
          placeholder="Search movies, shows, anime…"
        />
        {links.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
          >
            {label}
          </NavLink>
        ))}
        <div className="mobile-menu-sep" />
        {user ? (
          <>
            <Link to={`/u/${user.username}?edit=1`} className="btn btn-ghost">
              <Icon name="settings" size={15} /> Edit profile
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={handleLogout}
            >
              <Icon name="exit" size={15} /> Sign out
            </button>
          </>
        ) : (
          <>
            <Link to="/login" className="btn btn-ghost">
              <Icon name="enter" size={15} /> Sign in
            </Link>
            <Link to="/register" className="btn btn-primary">
              <Icon name="sparkles" size={15} /> Create free account
            </Link>
          </>
        )}
      </div>
    </>
  );
}
