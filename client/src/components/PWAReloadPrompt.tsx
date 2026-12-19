import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, RefreshCw, Sparkles, X } from 'lucide-react';

declare const __HAPCARGO_BUILD__: string | undefined;
declare const __HAPCARGO_BUILT_AT__: string | undefined;

const RUNNING_BUILD = typeof __HAPCARGO_BUILD__ !== 'undefined' ? __HAPCARGO_BUILD__ : 'unknown';
const RUNNING_BUILT_AT = typeof __HAPCARGO_BUILT_AT__ !== 'undefined' ? __HAPCARGO_BUILT_AT__ : null;
const BUILD_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const SW_UPDATE_INTERVAL_MS = 15 * 60 * 1000;
/** How long one click may wait for the new worker to finish installing. */
const INSTALL_TIMEOUT_MS = 15 * 1000;
/** How long one click may wait for the new worker to take control after SKIP_WAITING. */
const CLAIM_TIMEOUT_MS = 4 * 1000;

interface ServedBuild {
  id: string | null;
  builtAt: string | null;
}

/**
 * Reads the build id and build time of the HTML the host is currently serving.
 * This is the authoritative "what should be running" value: a new deployment
 * always carries a new id, whether or not the service worker noticed the change.
 */
async function fetchServedBuild(): Promise<ServedBuild | null> {
  try {
    const res = await fetch(`/index.html?_hb=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const id = html.match(/name="hapcargo-build"\s+content="([^"]+)"/);
    const built = html.match(/name="hapcargo-built-at"\s+content="([^"]+)"/);
    return { id: id ? id[1] : null, builtAt: built ? built[1] : null };
  } catch {
    // Offline or blocked: keep the current app, retry on the next tick.
    return null;
  }
}

/** Human-readable version label from the build time, in the current language. */
function formatVersion(value: string | null | undefined, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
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
  const { t, i18n } = useTranslation();
  const [staleBuild, setStaleBuild] = useState<ServedBuild | null>(null);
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
    if (!served || !served.id || RUNNING_BUILD === 'unknown') return;
    const changed = served.id !== RUNNING_BUILD;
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

  const locale = i18n?.language || 'en';
  const currentVersion = formatVersion(RUNNING_BUILT_AT, locale);
  const newVersion = formatVersion(staleBuild?.builtAt, locale);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9999] w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-16px_rgba(15,23,42,0.45)] animate-fade-in"
    >
      <div className="h-1 w-full bg-gradient-to-r from-primary via-orange-400 to-primary/40" />
      <div className="relative p-5">
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('cancel', 'Cancel')}
          className="absolute right-3 top-3 rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface hover:text-text"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0 pr-6">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-bold leading-tight text-text">
                {t('pwa_update_available', 'New version available')}
              </h3>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                {t('pwa_update_badge', 'New')}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] leading-relaxed text-text-secondary">
              {t('pwa_update_desc', 'A new version of HAP Cargo is ready. Update and restart the app to continue.')}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-surface/70 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              {t('pwa_update_current', 'Current version')}
            </div>
            <div className="truncate text-xs font-semibold text-text-secondary">{currentVersion}</div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-text-muted" />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-primary">
              {t('pwa_update_new', 'New version')}
            </div>
            <div className="truncate text-xs font-bold text-text">{newVersion}</div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={applyUpdate}
            disabled={updating}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary/30 transition-all hover:bg-primary-dark active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
          >
            <RefreshCw className={`h-4 w-4 ${updating ? 'animate-spin' : ''}`} />
            {updating ? t('pwa_update_loading', 'Updating…') : t('pwa_update_btn', 'Update now')}
          </button>
          <button
            type="button"
            onClick={dismiss}
            disabled={updating}
            className="rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface hover:text-text disabled:opacity-60"
          >
            {t('cancel', 'Cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
