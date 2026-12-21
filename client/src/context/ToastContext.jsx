import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const remove = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, out: true } : t)));
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 260);
  }, []);

  const push = useCallback(
    (message, type = 'info', ms = 2800) => {
      const id = ++idRef.current;
      setToasts((list) => [...list.slice(-3), { id, message, type }]);
      setTimeout(() => remove(id), ms);
    },
    [remove]
  );

  const value = useMemo(
    () => ({
      toast: {
        success: (m) => push(m, 'success'),
        error: (m) => push(m, 'error', 3600),
        info: (m) => push(m, 'info'),
      },
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type} ${t.out ? 'out' : ''}`} role="status">
            <span className="toast-icon">
              {t.type === 'success' ? <Icon name="badge-check" size={16}  /> : t.type === 'error' ? <Icon name="cross-circle" size={16}  /> : <Icon name="info" size={16}  />}
            </span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx.toast;
};
