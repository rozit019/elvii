import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import AuthArt from '../components/AuthArt.jsx';
import PageHero from '../components/PageHero.jsx';

export default function Login() {
  const { login, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || null;

  const [form, setForm] = useState({ identifier: '', password: '' });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate(from || `/u/${user.username}`, { replace: true });
  }, [user, from, navigate]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.identifier.trim() || !form.password) {
      setError('Please fill in both fields');
      return;
    }
    setBusy(true);
    try {
      const u = await login(form.identifier.trim(), form.password);
      toast.success(`Welcome back, ${u.displayName || u.username}!`);
      navigate(from || `/u/${u.username}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageHero className="auth-sky">
      <div className="auth-sky-wrap">
        <AuthArt
          title={<>Welcome back to your <span className="gradient-text">vault</span>.</>}
          text="Pick up where you left off — your watchlist, ratings and stats are exactly how you left them."
        />

        <div className="auth-card">
          <h1>Sign in</h1>
          <p className="auth-sub">Use your email or username to continue.</p>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div
            className="auth-form"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!busy) onSubmit({ preventDefault() {} });
              }
            }}
          >
            <div className="field">
              <label htmlFor="identifier">Email or username</label>
              <div className="input-icon-wrap">
                <span className="icon">
                  <Icon name="at" size={16}  />
                </span>
                <input
                  id="identifier"
                  className="input"
                  value={form.identifier}
                  onChange={(e) => setForm({ ...form, identifier: e.target.value })}
                  placeholder="you@example.com"
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="input-icon-wrap">
                <span className="icon">
                  <Icon name="lock" size={16}  />
                </span>
                <input
                  id="password"
                  className="input"
                  type={showPass ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Your password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="trail"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <Icon name="eye-crossed" size={16}  /> : <Icon name="eye" size={16}  />}
                </button>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={busy}
              onClick={() => onSubmit({ preventDefault() {} })}
            >
              {busy ? <span className="spinner" /> : <Icon name="enter" size={17}  />}
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </div>

          <p className="auth-switch">
            New to Elvi?{' '}
            <Link to="/register" state={location.state}>
              <Icon name="sparkles" size={12} style={{ verticalAlign: -1 }}  /> Create an account
            </Link>
          </p>
        </div>
      </div>
    </PageHero>
  );
}
