import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Evict any legacy Google Sheets Workbox cache and stale dev Service Workers
if (typeof window !== 'undefined') {
  if ('caches' in window) {
    caches.keys().then((keys) => {
      keys.forEach((key) => {
        if (key.includes('google-sheets') || (import.meta.env.DEV && key.includes('workbox'))) {
          caches.delete(key).catch(() => {});
        }
      });
    }).catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    if (import.meta.env.DEV) {
      navigator.serviceWorker.getRegistrations().then(async (regs) => {
        let hadDevSw = false;
        for (const reg of regs) {
          const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
          if (scriptUrl.includes('dev-sw')) {
            hadDevSw = true;
            await reg.unregister().catch(() => {});
          }
        }
        if (hadDevSw && !sessionStorage.getItem('felix_dev_sw_cleaned')) {
          sessionStorage.setItem('felix_dev_sw_cleaned', '1');
          window.location.reload();
        }
      }).catch(() => {});
    } else {
      let reloadedForSw = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadedForSw && !sessionStorage.getItem('felix_sw_reloaded_v10')) {
          reloadedForSw = true;
          sessionStorage.setItem('felix_sw_reloaded_v10', '1');
          window.location.reload();
        }
      });
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            registration.update().catch(() => {});
          }
        },
      });
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
