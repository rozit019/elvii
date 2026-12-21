import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import AuthArt from '../components/AuthArt.jsx';
import PageHero from '../components/PageHero.jsx';

const USERNAME_RE = /^[a-zA-Z0-9_.]+$/;

export default function Register() {
  const { register, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || null;

  const [form, setForm] = useState({ username: '', email: '', password: '', displayName: '' });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (user) navigate(from || `/u/${user.username}`, { replace: true });
  }, [user, from, navigate]);

  const validate = () => {
    const u = form.username.trim();
    if (u.length < 3) return 'Username must be at least 3 characters';
    if (!USERNAME_RE.test(u)) return 'Username can only contain letters, numbers, underscores and dots';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return 'Please enter a valid email address';
    if (form.password.length < 6) return 'Password must be at least 6 characters';
    return '';
  };

  const strength = (() => {
    const p = form.password;
    let s = 0;
    if (p.length >= 6) s += 1;
    if (p.length >= 10) s += 1;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s += 1;
    if (/\d/.test(p) || /[^a-zA-Z0-9]/.test(p)) s += 1;
    return s; // 0-4
  })();
  const strengthLabel = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'][strength];
  const strengthColor = ['#be123c', '#be123c', '#b45309', '#0d9488', '#15803d'][strength];

  const onSubmit = async (e) => {
    e.preventDefault();
    setTouched(true);
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const u = await register({
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        displayName: form.displayName.trim() || form.username.trim(),
      });
      toast.success(`Welcome to Elvi, ${u.displayName || u.username}! 🎉`);
      navigate(from || `/u/${u.username}`, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create your account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageHero className="auth-sky">
      <div className="auth-sky-wrap">
        <AuthArt
          title={<>Start your <span className="gradient-text">watch journal</span> today.</>}
          text="Free forever. Track movies, shows and anime, rate them out of 10, and turn your viewing history into a profile worth sharing."
        />

        <div className="auth-card">
          <h1>Create your account</h1>
          <p className="auth-sub">It takes about twenty seconds.</p>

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
              <label htmlFor="username">Username</label>
              <div className="input-icon-wrap">
                <span className="icon">
                  <Icon name="at" size={16}  />
                </span>
                <input
                  id="username"
                  className="input"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  onBlur={() => setTouched(true)}
                  placeholder="cinephile_99"
                  autoComplete="username"
                  autoFocus
                  aria-invalid={touched && form.username.length > 0 && (form.username.trim().length < 3 || !USERNAME_RE.test(form.username.trim()))}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="displayName">
                Display name <span className="faint">(optional)</span>
              </label>
              <div className="input-icon-wrap">
                <span className="icon">
                  <Icon name="user" size={16}  />
                </span>
                <input
                  id="displayName"
                  className="input"
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="email">Email</label>
              <div className="input-icon-wrap">
                <span className="icon">
                  <Icon name="at" size={16}  />
                </span>
                <input
                  id="email"
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="you@example.com"
                  autoComplete="email"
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
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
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
              {form.password && (
                <div className="row gap-8" style={{ marginTop: 4 }}>
                  <div className="row gap-6 grow">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        style={{
                          height: 4,
                          flex: 1,
                          borderRadius: 99,
                          background: i < strength ? strengthColor : 'var(--surface-3)',
                          transition: 'background 0.25s',
                        }}
                      />
                    ))}
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: strengthColor, minWidth: 52, textAlign: 'right' }}>
                    {strengthLabel}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg btn-block"
              disabled={busy}
              onClick={() => onSubmit({ preventDefault() {} })}
            >
              {busy ? <span className="spinner" /> : <Icon name="user-add" size={17}  />}
              {busy ? 'Creating your vault…' : 'Create my account'}
            </button>
          </div>

          <p className="auth-switch">
            Already have an account?{' '}
            <Link to="/login" state={location.state}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </PageHero>
  );
}
