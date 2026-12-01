import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTranslation } from 'react-i18next';

declare const __HAPCARGO_BUILD__: string | undefined;

const RUNNING_BUILD = typeof __HAPCARGO_BUILD__ !== 'undefined' ? __HAPCARGO_BUILD__ : 'unknown';
const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const SW_UPDATE_INTERVAL_MS = 15 * 60 * 1000;
/** How long one click may wait for the new worker to finish installing. */
const INSTALL_TIMEOUT_MS = 15 * 1000;
/** How long one click may wait for the new worker to take control after SKIP_WAITING. */
const CLAIM_TIMEOUT_MS = 4 * 1000;

/**
 * Reads the build id of the HTML the host is currently serving. This is the
 * authoritative "what should be running" value: a new deployment always
 * carries a new id, whether or not the service worker noticed the change.
 */
async function fetchServedBuild(): Promise<string | null> {
  try {
    const res = await fetch(`/index.html?_hb=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/name="hapcargo-build"\s+content="([^"]+)"/);
    return match ? match[1] : null;
  } catch {
    // Offline or blocked: keep the current app, retry on the next tick.
    return null;
  }
}

/** Sends SKIP_WAITING to a worker and resolves once it is installed (or the wait ran out). */
function waitForInstalled(worker: ServiceWorker): Promise<boolean> {
  if (worker.state === 'installed' || worker.state === 'activated') return Promise.resolve(true);
  if (worker.state === 'redundant') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const finish = (value: boolean) => {
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', onChange);
      resolve(value);
    };
    const onChange = () => {
      if (worker.state === 'installed' || worker.state === 'activated') finish(true);
      else if (worker.state === 'redundant') finish(false);
    };
    const timer = window.setTimeout(() => finish(false), INSTALL_TIMEOUT_MS);
    worker.addEventListener('statechange', onChange);
    onChange();
  });
}

/**
 * Promotes the freshly installed worker so it replaces the stale one. Returns
 * true when a new worker is on its way to control the page.
 */
async function activateNewWorker(registration: ServiceWorkerRegistration | null): Promise<boolean> {
  if (!registration) return false;
  const candidate = registration.waiting || registration.installing;
  if (!candidate) return false;
  const installed = await waitForInstalled(candidate);
  if (!installed) return false;
  const worker = registration.waiting || candidate;
  worker.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

/**
 * Drops the offline copies. Used when no new worker exists yet: without this a
 * reload is answered from the old precache and the same stale page comes back,
 * which is what forced dispatchers to press the button again and again.
 */
async function clearOfflineCopies(): Promise<void> {
  if ('caches' in window) {
    const keys = await caches.keys().catch(() => [] as string[]);
    await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
  }
  const registrations = await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? [];
  await Promise.all(registrations.map((registration) => registration.unregister().catch(() => false)));
}

export default function PWAReloadPrompt() {
  const { t } = useTranslation();
  const [staleBuild, setStaleBuild] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;

      const poll = () => {
        if (!navigator.onLine) return;
        registration.update().catch(() => undefined);
      };
      // A long-lived dispatcher tab must still discover new releases.
      window.setInterval(poll, SW_UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') poll();
      });
      window.addEventListener('online', poll);
    },
    onRegisterError() {
      // Service-worker registration can be unavailable (private mode, an
      // unsupported browser) while the app keeps working; not a console error.
    },
  });

  const checkBuild = useCallback(async () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    const served = await fetchServedBuild();
    if (!served || RUNNING_BUILD === 'unknown') return;
    const changed = served !== RUNNING_BUILD;
    setStaleBuild(changed ? served : null);
    if (changed && navigator.serviceWorker) {
      const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
      registrations.forEach((registration) => registration.waiting?.postMessage({ type: 'SKIP_WAITING' }));
    }
  }, []);

  useEffect(() => {
    void checkBuild();
    const interval = window.setInterval(() => void checkBuild(), BUILD_CHECK_INTERVAL_MS);
    const onVisible = () => void checkBuild();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [checkBuild]);

  const applyUpdate = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      // The periodic poll can be minutes old by the time someone clicks, so the
      // click itself asks every registration to look for a new worker now.
      const registrations = await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? [];
      await Promise.all(registrations.map((registration) => registration.update().catch(() => undefined)));
      const registration = registrationRef.current || registrations[0] || null;
      if (registration && !registrationRef.current) registrationRef.current = registration;

      const takingOver = await activateNewWorker(registration);
      if (takingOver) {
        // Reload only once the new worker controls this page; reloading earlier
        // is served from the old precache and looks like the click did nothing.
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          navigator.serviceWorker?.addEventListener('controllerchange', finish, { once: true });
          window.setTimeout(finish, CLAIM_TIMEOUT_MS);
        });
      } else {
        // No new worker to promote: the stale shell lives in the caches, so clear
        // them before reloading instead of loading the same page again.
        await clearOfflineCopies();
      }
    } catch {
      await clearOfflineCopies().catch(() => undefined);
    }
    setStaleBuild(null);
    setNeedRefresh(false);
    window.location.reload();
  };

  const dismiss = () => {
    setNeedRefresh(false);
    setStaleBuild(null);
  };

  if (!needRefresh && !staleBuild) return null;

  const short = (value: string | null) => (value ? value.slice(0, 7) : '—');

  return (
    <div className="fixed bottom-4 right-4 z-[9999] bg-card border border-border shadow-2xl p-6 rounded-2xl flex flex-col gap-4 animate-fade-in max-w-sm">
      <div className="flex flex-col gap-1">
        <h3 className="font-bold text-text text-lg">
          {t('pwa_update_available', 'New version available')}
        </h3>
        <p className="text-text-secondary text-sm">
          {t('pwa_update_desc', 'A new version of HAP Cargo is available. Click to update and restart the app.')}
        </p>
        <p className="text-text-muted text-[11px] font-mono">
          {short(RUNNING_BUILD)} → {short(staleBuild)}
        </p>
      </div>
      <div className="flex items-center gap-3 w-full">
        <button
          onClick={applyUpdate}
          disabled={updating}
          className="flex-1 bg-primary text-white py-2 rounded-xl font-medium hover:bg-primary-hover transition-colors disabled:opacity-60"
        >
          {updating ? t('loading', 'Loading…') : t('pwa_update_btn', 'Update / Restart App')}
        </button>
        <button
          onClick={dismiss}
          className="px-4 py-2 bg-surface text-text-secondary border border-border rounded-xl font-medium hover:bg-surface-hover transition-colors"
        >
          {t('cancel', 'Cancel')}
        </button>
      </div>
    </div>
  );
}
