import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage?: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-6 text-center"
        >
          <div className="max-w-md w-full rounded-2xl bg-[#121723] border border-amber-400/35 p-6 space-y-4">
            <h1 className="text-xl font-black text-amber-400">حدث خطأ غير متوقع في عرض اللعبة</h1>
            <p className="text-sm text-slate-300">
              اضغط على الزر بالأسفل لإعادة تحميل الواجهة فوراً.
            </p>
            {this.state.errorMessage && (
              <p className="text-[11px] text-red-300 font-stats break-words bg-black/40 p-2 rounded-lg">
                {this.state.errorMessage}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
              >
                إعادة تحميل اللعبة
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.removeItem('wwe_supercard_arena_v4');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-bold text-xs cursor-pointer"
              >
                إعادة ضبط البيانات المحفوظة
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then(async (registrations) => {
      if (registrations.length > 0) {
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    })
    .catch(() => {});
} else if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        window.addEventListener('focus', () => {
          registration.update().catch(() => {});
        });
      }
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
