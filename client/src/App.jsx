import { useEffect, useRef } from "react";
import {
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import Footer from "./components/Footer.jsx";
import Home from "./pages/Home.jsx";
import SearchPage from "./pages/Search.jsx";
import Explore from "./pages/Explore.jsx";
import Title from "./pages/Title.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import Profile from "./pages/Profile.jsx";
import NotFound from "./pages/NotFound.jsx";

// Scroll offsets keyed by "pathname?search", kept for the life of the tab so
// going back to a long page (Explore after "Show more", the profile vault, …)
// lands exactly where you left it instead of snapping to the top.
const scrollPositions = new Map();

function ScrollToTop() {
  const location = useLocation();
  const navType = useNavigationType();
  const { pathname, search, hash } = location;
  const keyRef = useRef(`${pathname}${search}`);
  keyRef.current = `${pathname}${search}`;

  // Record where the user is, continuously, for the page they're on.
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        scrollPositions.set(keyRef.current, window.scrollY);
        raf = 0;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // The browser also tries to restore scroll on history navigation; ours would
  // fight it, so let the router decide.
  useEffect(() => {
    if ("scrollRestoration" in window.history)
      window.history.scrollRestoration = "manual";
  }, []);

  useEffect(() => {
    if (hash) {
      // Content may render a tick later (data is fetched) — retry briefly.
      let tries = 0;
      const target = () => document.getElementById(hash.slice(1));
      const attempt = () => {
        const el = target();
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        else if (tries++ < 20) setTimeout(attempt, 100);
      };
      attempt();
      return undefined;
    }

    // Back/forward → return to the offset you left; a fresh navigation → top.
    const saved =
      navType === "POP" ? scrollPositions.get(`${pathname}${search}`) || 0 : 0;
    if (!saved) {
      window.scrollTo(0, 0);
      return undefined;
    }

    // Pages are filled in asynchronously (catalogue + "Show more" pages, the
    // vault, …), so re-apply the offset while the page grows — capped at ~2.5s.
    const started = performance.now();
    let timer = 0;
    const attempt = () => {
      window.scrollTo(0, saved);
      if (
        Math.abs(window.scrollY - saved) < 4 ||
        performance.now() - started > 2500
      )
        return;
      timer = window.setTimeout(attempt, 80);
    };
    attempt();
    return () => window.clearTimeout(timer);
  }, [pathname, search, hash, navType]);

  return null;
}

export default function App() {
  return (
    <div className="app-shell">
      <ScrollToTop />
      <Navbar />
      <main className="page" style={{ paddingBottom: 0 }}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/title/:id" element={<Title />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
