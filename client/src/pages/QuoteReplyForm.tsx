import React, { useState } from 'react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import DateField from '../components/dashboard/DateField';
import { useTranslation } from 'react-i18next';
import { getCompanySettings } from '../store/settingsStore';
import { useQuotesPageT } from '../lib/quoteRequestI18n';
import { MessageSquare, Plus, Send } from 'lucide-react';

/**
 * Replies sent to the customer from the quote detail. Kept as its own component
 * because the same thread is shown to the dispatcher and stored with the quote.
 */
export const QuoteReplyForm = ({
  quoteId,
  replies,
  tLocal,
  onReplyAdded,
}: any) => {
  const qp = useQuotesPageT();
  const [showForm, setShowForm] = useState(false);
  const { i18n, t } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2);
  const tr = (key: string) => qp(key, typeof tLocal === 'function' ? tLocal(key) : undefined);
  const [formData, setFormData] = useState({
    price: '',
    pickupDate: '',
    deliveryDate: '',
    validUntil: '',
    message: '',
  });
  const [sending, setSending] = useState(false);

  const isPastDate = (val: string) => {
    if (!val) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selected = new Date(val);
    selected.setHours(0, 0, 0, 0);
    return selected < today;
  };

  const getErrorMessage = () => {
    const lg = i18n?.language || 'en';
    if (lg === 'ro') return 'Data nu poate fi în trecut.';
    if (lg === 'nl') return 'Datum mag niet in het verleden liggen.';
    if (lg === 'de') return 'Datum darf nicht in der Vergangenheit liegen.';
    if (lg === 'fr') return 'La date ne peut pas être dans le passé.';
    if (lg === 'es') return 'La fecha no puede estar en el pasado.';
    if (lg === 'pl') return 'Data nie może być w przeszłości.';
    return 'Date cannot be in the past.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPastDate(formData.validUntil) || isPastDate(formData.pickupDate) || isPastDate(formData.deliveryDate)) {
      toast.error(getErrorMessage());
      return;
    }
    setSending(true);
    try {
      const res = await api.post(`/quotes/${quoteId}/reply`, {
        ...formData,
        company: getCompanySettings(),
      });
      toast.success(tr('reply_sent'));
      if (onReplyAdded) onReplyAdded(res.data);
      setFormData({ price: '', pickupDate: '', deliveryDate: '', validUntil: '', message: '' });
      setShowForm(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error sending reply');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pt-3" onClick={(e) => e.stopPropagation()}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-text-secondary">
          <MessageSquare className="h-3.5 w-3.5 text-primary" /> {tr('reply_history')}
        </h4>
        {!showForm && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="btn-secondary inline-flex h-8 items-center gap-1.5 px-2.5 text-[11px] font-bold"
          >
            <Plus className="h-3.5 w-3.5" /> {tr('reply')}
          </button>
        )}
      </div>

      {replies && replies.length > 0 && (
        <div className="mb-3 space-y-2">
          {replies.map((r: any) => (
            <div key={r.id} className="rounded-lg border border-border bg-surface/40 p-2.5">
              <div className="mb-1 flex items-center justify-between text-[10px] text-text-muted">
                <span>{new Date(r.sentAt).toLocaleString('en-GB')}</span>
              </div>
              <div className="mb-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                {r.price && <div><span className="text-text-secondary">{tr('price_eur')}:</span> <strong>{r.price}</strong></div>}
                {r.pickupDate && <div><span className="text-text-secondary">{t('jsx_pickup')}</span> <strong>{r.pickupDate}</strong></div>}
                {r.deliveryDate && <div><span className="text-text-secondary">{t('jsx_delivery')}</span> <strong>{r.deliveryDate}</strong></div>}
                {r.validUntil && <div><span className="text-text-secondary">{tr('valid_until')}:</span> <strong>{r.validUntil}</strong></div>}
              </div>
              {r.message && <p className="whitespace-pre-wrap text-[12px] text-text">{r.message}</p>}
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-lg border border-border bg-surface/40 p-3">
          <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-text-secondary">{tr('price_eur')}</span>
              <input
                type="number"
                className="input h-9 w-full text-sm"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                placeholder="1200"
              />
            </label>
            <div>
              <DateField
                value={formData.validUntil}
                onChange={(v) => setFormData({ ...formData, validUntil: v })}
                lang={lang}
                allowPast={false}
                invalid={isPastDate(formData.validUntil)}
                label={tr('valid_until')}
                title={tr('valid_until')}
              />
              {isPastDate(formData.validUntil) && <span className="mt-1 block text-[10px] font-semibold text-red-600">⚠️ {getErrorMessage()}</span>}
            </div>
            <div>
              <DateField
                value={formData.pickupDate}
                onChange={(v) => setFormData({ ...formData, pickupDate: v })}
                lang={lang}
                allowPast={false}
                invalid={isPastDate(formData.pickupDate)}
                label={t('jsx_pickupDate')}
                title={t('jsx_pickupDate')}
              />
              {isPastDate(formData.pickupDate) && <span className="mt-1 block text-[10px] font-semibold text-red-600">⚠️ {getErrorMessage()}</span>}
            </div>
            <div>
              <DateField
                value={formData.deliveryDate}
                onChange={(v) => setFormData({ ...formData, deliveryDate: v })}
                lang={lang}
                allowPast={false}
                invalid={isPastDate(formData.deliveryDate)}
                label={t('jsx_deliveryDate')}
                title={t('jsx_deliveryDate')}
              />
              {isPastDate(formData.deliveryDate) && <span className="mt-1 block text-[10px] font-semibold text-red-600">⚠️ {getErrorMessage()}</span>}
            </div>
          </div>
          <label className="mb-2 block">
            <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-text-secondary">{tr('reply_message')}</span>
            <textarea
              className="input min-h-[80px] w-full resize-none text-sm"
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              required
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary h-8 px-2.5 text-[11px] font-bold">
              {t('jsx_cancel')}
            </button>
            <button type="submit" disabled={sending} className="btn-primary inline-flex h-8 items-center gap-1.5 px-2.5 text-[11px] font-bold disabled:opacity-50">
              <Send className="h-3.5 w-3.5" /> {tr('send_reply')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
