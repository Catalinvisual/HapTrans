import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { useAuthStore } from '../../store/authStore';
import {
  passwordProblems,
  PASSWORD_MIN_LENGTH,
  PASSWORD_SYMBOL_HINT,
} from '../../lib/passwordPolicy';

interface PasswordStatus {
  daysLeft: number | null;
  mustChange: boolean;
  exempt: boolean;
}

/** The popup comes back once a day, not on every page refresh. */
const dismissKey = (userId: string) => {
  const today = new Date().toISOString().slice(0, 10);
  return `hapcargo_pwd_prompt_${userId}_${today}`;
};

/**
 * Renewal popup for the office accounts.
 *
 * It opens by itself inside the last seven days of the password's 90-day life,
 * right after sign-in, and every day until the password is replaced. When an
 * administrator issued a temporary password it cannot be dismissed: the account
 * must choose a new one first.
 */
export default function PasswordRenewalSheet() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const setAuth = useAuthStore((state) => state.setAuth);

  const [status, setStatus] = useState<PasswordStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const problems = useMemo(() => passwordProblems(newPassword), [newPassword]);
  const rules = [
    { code: 'min_length', text: t('pwd_rule_length', 'At least 9 characters') },
    { code: 'uppercase', text: t('pwd_rule_upper', 'At least one uppercase letter') },
    { code: 'digit', text: t('pwd_rule_digit', 'At least one digit') },
    { code: 'symbol', text: t('pwd_rule_symbol', `One special character ( ${PASSWORD_SYMBOL_HINT} )`) },
  ];
  const allRulesMet = problems.length === 0 && newPassword.length >= PASSWORD_MIN_LENGTH;
  // A second field catches a typo before the account is locked out.
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;
  const confirmOk = confirmPassword.length > 0 && confirmPassword === newPassword;

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    api
      .get('/auth/password-status')
      .then(({ data }) => {
        if (!alive || !data) return;
        setStatus(data);
        const withinWindow = typeof data.daysLeft === 'number' && data.daysLeft <= 7;
        const dismissed = localStorage.getItem(dismissKey(user.id)) === '1';
        if (data.mustChange || (!data.exempt && withinWindow && !dismissed)) setOpen(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user?.id]);

  // Escape closes the popup, except when a new password is mandatory.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !status?.mustChange) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, status?.mustChange]);

  if (!open || !user) return null;

  const daysLeft = status?.daysLeft ?? 0;
  const urgency = status?.mustChange || daysLeft <= 2 ? 'high' : 'near';

  const subtitle = status?.mustChange
    ? t('pwd_temp_notice', 'An administrator generated a new password for your account. Choose your own now.')
    : daysLeft <= 0
      ? t('pwd_expires_today', 'Your password expires today.')
      : daysLeft === 1
        ? t('pwd_expires_tomorrow', 'Your password expires tomorrow.')
        : t('pwd_expires_days', 'Your password expires in {{days}} days.', { days: daysLeft });

  const closeForToday = () => {
    if (user?.id) localStorage.setItem(dismissKey(user.id), '1');
    setOpen(false);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!allRulesMet) {
      setError(t('pwd_err_rules', 'The password does not meet the rules above.'));
      return;
    }
    if (!confirmOk) {
      setError(t('pwd_err_confirm', 'The passwords do not match.'));
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword });
      // Changing the password ends every session, so sign in again silently.
      const { data } = await api.post('/auth/login', { email: user.email, password: newPassword });
      setAuth(data.user, data.access_token, data.refresh_token, data.refresh_token_expires_at);
      localStorage.removeItem(dismissKey(user.id));
      toast.success(t('pwd_saved', 'Your password was changed.'));
      setOpen(false);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'PASSWORD_MISMATCH') setError(t('pwd_err_mismatch', 'The current password is wrong.'));
      else if (code === 'WEAK_PASSWORD') setError(t('pwd_err_rules', 'The password does not meet the rules above.'));
      else setError(err?.response?.data?.message || t('error', 'Error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[30000] flex items-center justify-center p-4"
      style={{ backdropFilter: 'blur(8px)', backgroundColor: 'rgba(0,0,0,0.55)' }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !status?.mustChange) closeForToday();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[520px] overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
        style={{ animation: 'wizardIn 0.22s cubic-bezier(0.34,1.56,0.64,1)' }}
      >
        <div className="relative overflow-hidden bg-gradient-to-br from-primary via-primary to-primary-dark px-6 pt-6 pb-5 text-white">
          {/* Warm glow so the header reads as one colour, not two. */}
          <div className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
          {!status?.mustChange && (
            <button
              type="button"
              onClick={closeForToday}
              aria-label={t('close', 'Close')}
              className="absolute right-3 top-3 rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <LockKeyhole className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-tight">
                {t('pwd_renew_title', 'Renew your password')}
              </h2>
              <p className="mt-1 text-[13px] leading-snug text-white/90">{subtitle}</p>
            </div>
          </div>
          {!status?.mustChange && (
            <span
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                urgency === 'high' ? 'bg-red-500/90 text-white' : 'bg-white/20 text-white'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {daysLeft <= 0
                ? t('pwd_expires_today', 'Your password expires today.')
                : t('pwd_expires_days_short', '{{days}} days left', { days: daysLeft })}
            </span>
          )}
        </div>

        <form onSubmit={submit} className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="pwd-old" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-text-secondary">
              {t('pwd_old_label', 'Current password')}
            </label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                id="pwd-old"
                type={showOld ? 'text' : 'password'}
                value={oldPassword}
                onChange={(event) => setOldPassword(event.target.value)}
                autoComplete="current-password"
                required
                className="input w-full pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowOld((value) => !value)}
                aria-label={showOld ? 'Hide' : 'Show'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary hover:text-text"
              >
                {showOld ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="pwd-new" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-text-secondary">
              {t('pwd_new_label', 'New password')}
            </label>
            <div className="relative">
              <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                id="pwd-new"
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                required
                className="input w-full pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNew((value) => !value)}
                aria-label={showNew ? 'Hide' : 'Show'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary hover:text-text"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <label htmlFor="pwd-confirm" className="mb-1 mt-3 block text-[11px] font-bold uppercase tracking-wide text-text-secondary">
              {t('pwd_confirm_label', 'Confirm new password')}
            </label>
            <div className="relative">
              <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                id="pwd-confirm"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
                aria-invalid={confirmMismatch}
                className={`input w-full pl-9 pr-10 ${confirmMismatch ? '!border-red-500' : ''}`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((value) => !value)}
                aria-label={showConfirm ? 'Hide' : 'Show'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-text-secondary hover:text-text"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {confirmMismatch && (
              <p className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400">
                {t('pwd_err_confirm', 'The passwords do not match.')}
              </p>
            )}
            <p className="mt-2 text-[11px] font-semibold text-text-secondary">
              {t('pwd_rules_title', 'The password must contain:')}
            </p>
            <ul className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
              {rules.map((rule) => {
                const met = !problems.includes(rule.code as any);
                return (
                  <li key={rule.code} className="flex items-start gap-1.5 text-[11px] leading-snug">
                    <span
                      className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full ${
                        met ? 'bg-emerald-500 text-white' : 'border border-border bg-surface text-transparent'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" />
                    </span>
                    <span className={met ? 'text-text-secondary line-through decoration-emerald-500/40' : 'text-text'}>
                      {rule.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>


          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {!status?.mustChange && (
              <button type="button" onClick={closeForToday} className="btn-secondary text-xs">
                {t('pwd_later', 'Later')}
              </button>
            )}
            <button
              type="submit"
              disabled={saving || !oldPassword || !newPassword || !allRulesMet || !confirmOk}
              className="btn-primary inline-flex items-center gap-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              {t('pwd_submit', 'Save password')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
