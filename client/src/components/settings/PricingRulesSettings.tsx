import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Check, Loader2, Lock, RefreshCw, Save } from 'lucide-react';
import api from '../../lib/api';
import { usePricingLabel } from '../../lib/pricingI18n';

interface RuleDef {
  key: string;
  unit: 'eur' | 'eur_per_km' | 'percent' | 'kg' | 'days' | 'modes';
  section: 'commercial' | 'minimum' | 'surcharges' | 'volume' | 'quote';
  defaultValue: number | string | null;
  min?: number;
  max?: number;
  required?: boolean;
  labelKey: string;
}

interface ResolvedRule {
  key: string;
  unit: string;
  state: 'active' | 'disabled' | 'unconfigured';
  value: number | null;
  valueText: string | null;
  enabled: boolean;
  validFrom: string | null;
  validTo: string | null;
}

interface RulesPayload {
  success: boolean;
  date: string;
  version: string;
  source: 'database' | 'legacy_fallback';
  catalogue: RuleDef[];
  rules: ResolvedRule[];
  states: Record<string, string>;
  missingRequired: string[];
  unconfigured: string[];
  disabled: string[];
  quote: { validityDays: number | null; paymentTermsDays: number | null };
}

interface Draft {
  value: string;
  valueText: string;
  enabled: boolean;
  validFrom: string;
  validTo: string;
}

const SECTIONS: Array<{ id: RuleDef['section']; titleKey: string }> = [
  { id: 'commercial', titleKey: 'pricing_section_commercial' },
  { id: 'minimum', titleKey: 'pricing_section_minimum' },
  { id: 'surcharges', titleKey: 'pricing_section_surcharges' },
  { id: 'volume', titleKey: 'pricing_section_volume' },
  { id: 'quote', titleKey: 'pricing_section_quote' },
];

const UNIT_SUFFIX: Record<RuleDef['unit'], string> = {
  eur: '€',
  eur_per_km: '€/km',
  percent: '%',
  kg: 'kg',
  days: 'd',
  modes: '',
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Settings for the dated pricing rules. The catalogue (labels, units, bounds,
 * defaults) comes from the server, so no tariff value or default is duplicated
 * in the frontend. Saving always writes a dated rule; the previous period is
 * closed by the server and offers keep the version they were priced with.
 */
export default function PricingRulesSettings({ canEdit = true }: { canEdit?: boolean }) {
  const label = usePricingLabel();
  const [data, setData] = useState<RulesPayload | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<'saved' | 'error' | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get('/pricing/rules');
      const payload = res.data as RulesPayload;
      setData(payload);
      const nextDrafts: Record<string, Draft> = {};
      for (const rule of payload.rules) {
        nextDrafts[rule.key] = {
          value: rule.value === null || rule.value === undefined ? '' : String(rule.value),
          valueText: rule.valueText ?? '',
          enabled: rule.enabled,
          validFrom: rule.validFrom || today(),
          validTo: rule.validTo || '',
        };
      }
      setDrafts(nextDrafts);
      setErrors({});
    } catch {
      setLoadError(true);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const rulesByKey = useMemo(() => {
    const map: Record<string, ResolvedRule> = {};
    for (const rule of data?.rules || []) map[rule.key] = rule;
    return map;
  }, [data]);

  const dirtyKeys = useMemo(() => {
    if (!data) return [];
    return data.rules
      .filter((rule) => {
        const draft = drafts[rule.key];
        if (!draft) return false;
        const currentValue = rule.value === null || rule.value === undefined ? '' : String(rule.value);
        const currentText = rule.valueText ?? '';
        const base = rule.validFrom || today();
        return (
          draft.value !== currentValue ||
          draft.valueText !== currentText ||
          draft.enabled !== rule.enabled ||
          draft.validFrom !== base ||
          draft.validTo !== (rule.validTo || '')
        );
      })
      .map((rule) => rule.key);
  }, [data, drafts]);

  const validate = (def: RuleDef, draft: Draft): string[] => {
    const problems: string[] = [];
    if (def.unit === 'modes') {
      if (!draft.valueText.trim()) problems.push(label('validation_required'));
    } else {
      const value = Number(draft.value);
      if (draft.value === '' || !Number.isFinite(value)) problems.push(label('validation_number'));
      else if (def.min !== undefined && value < def.min) problems.push(label('validation_min', { min: def.min }));
      else if (def.max !== undefined && value > def.max) problems.push(label('validation_max', { max: def.max }));
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.validFrom)) problems.push(label('validation_date'));
    if (draft.validTo && draft.validTo < draft.validFrom) problems.push(label('validation_period'));
    return problems;
  };

  const save = async () => {
    if (!data || !dirtyKeys.length) return;
    const localErrors: Record<string, string[]> = {};
    for (const key of dirtyKeys) {
      const def = data.catalogue.find((d) => d.key === key);
      if (!def) continue;
      const problems = validate(def, drafts[key]);
      if (problems.length) localErrors[key] = problems;
    }
    if (Object.keys(localErrors).length) {
      setErrors(localErrors);
      setMessage('error');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const rules = dirtyKeys.map((key) => {
        const draft = drafts[key];
        const def = data.catalogue.find((d) => d.key === key)!;
        return {
          key,
          value: def.unit === 'modes' ? null : Number(draft.value),
          valueText: def.unit === 'modes' ? draft.valueText : null,
          enabled: draft.enabled,
          validFrom: draft.validFrom,
          validTo: draft.validTo || null,
        };
      });
      const res = await api.put('/pricing/rules', { rules });
      if (!res.data?.success) {
        const serverErrors: Record<string, string[]> = {};
        for (const err of res.data?.errors || []) {
          serverErrors[err.key] = [...(serverErrors[err.key] || []), String(err.message)];
        }
        setErrors(serverErrors);
        setMessage('error');
        return;
      }
      setMessage('saved');
      await load();
    } catch (err: any) {
      const serverErrors = err?.response?.data?.errors;
      if (Array.isArray(serverErrors)) {
        const mapped: Record<string, string[]> = {};
        for (const item of serverErrors) mapped[item.key] = [...(mapped[item.key] || []), String(item.message)];
        setErrors(mapped);
      }
      setMessage('error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-card border border-border rounded-2xl p-6 flex items-center gap-2 text-sm text-text-secondary">
        <Loader2 className="w-4 h-4 animate-spin" /> {label('rules_loading')}
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="bg-card border border-border rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm text-red-600 font-semibold">
          <AlertTriangle className="w-4 h-4" /> {label('rules_load_failed')}
        </div>
        <button className="btn btn-secondary text-sm inline-flex items-center gap-2" onClick={() => void load()}>
          <RefreshCw className="w-4 h-4" /> {label('retry')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="font-semibold text-[15px] text-primary">{label('rules_title')}</h3>
            <p className="text-xs text-text-secondary max-w-2xl">{label('rules_description')}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-1 rounded-md border bg-surface text-text-secondary border-border">
              <CalendarClock className="w-3 h-3" /> {label('rules_valid_on')} {data.date}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-1 rounded-md border bg-primary/10 text-primary border-primary/20">
              v{data.version}
            </span>
            {data.source === 'legacy_fallback' && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-1 rounded-md border bg-amber-500/10 text-amber-700 border-amber-500/20">
                <AlertTriangle className="w-3 h-3" /> {label('rules_source_legacy')}
              </span>
            )}
          </div>
        </div>

        {(data.missingRequired.length > 0 || data.unconfigured.length > 0) && (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 space-y-1">
            {data.missingRequired.length > 0 && (
              <div className="font-semibold">
                {label('rules_missing_required')}: {data.missingRequired.map((k) => label(`rule_${k}`)).join(', ')}
              </div>
            )}
            {data.unconfigured.length > 0 && (
              <div>
                {label('rules_unconfigured_not_zero')}: {data.unconfigured.map((k) => label(`rule_${k}`)).join(', ')}
              </div>
            )}
          </div>
        )}

        {message && (
          <div className={`mt-3 text-xs font-semibold inline-flex items-center gap-1.5 ${message === 'saved' ? 'text-emerald-600' : 'text-red-600'}`}>
            {message === 'saved' ? <Check className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {message === 'saved' ? label('rules_saved') : label('rules_save_failed')}
          </div>
        )}
      </div>

      {SECTIONS.map((section) => {
        const defs = data.catalogue.filter((def) => def.section === section.id);
        if (!defs.length) return null;
        return (
          <div key={section.id} className="bg-card border border-border rounded-2xl p-5 shadow-sm">
            <h4 className="font-semibold text-sm text-primary mb-1">{label(section.titleKey)}</h4>
            {section.id === 'commercial' && (
              <p className="text-[11px] text-text-secondary mb-3">{label('pricing_section_cost_model_hint')}</p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
              {defs.map((def) => {
                const rule = rulesByKey[def.key];
                const draft = drafts[def.key] || { value: '', valueText: '', enabled: true, validFrom: today(), validTo: '' };
                const state = rule?.state || 'unconfigured';
                const fieldErrors = errors[def.key] || [];
                return (
                  <div key={def.key} className={`rounded-xl border p-3 space-y-2 ${state === 'unconfigured' ? 'border-amber-500/40 bg-amber-500/5' : state === 'disabled' ? 'border-border bg-surface/60' : 'border-border'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <label className="text-xs font-bold text-text">{label(def.labelKey)}</label>
                        <p className="text-[11px] text-text-secondary">{label(`${def.labelKey}_hint`)}</p>
                      </div>
                      <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded border whitespace-nowrap ${state === 'active' ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20' : state === 'disabled' ? 'bg-slate-500/10 text-slate-600 border-slate-500/20' : 'bg-amber-500/10 text-amber-700 border-amber-500/20'}`}>
                        {label(`rule_state_${state}`)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {def.unit === 'modes' ? (
                        <select
                          aria-label={label(def.labelKey)}
                          className="input text-sm font-semibold"
                          value={draft.valueText || 'groupage'}
                          disabled={!canEdit}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [def.key]: { ...draft, valueText: e.target.value } }))}
                        >
                          <option value="groupage">Groupage</option>
                          <option value="ftl">FTL</option>
                          <option value="express">Express</option>
                          <option value="all">{label('rule_modes_all')}</option>
                        </select>
                      ) : (
                        <>
                          <input
                            aria-label={label(def.labelKey)}
                            type="number"
                            className="input text-sm font-bold"
                            value={draft.value}
                            min={def.min}
                            max={def.max}
                            step={def.unit === 'percent' || def.unit === 'eur_per_km' ? 0.01 : 1}
                            disabled={!canEdit}
                            onChange={(e) => setDrafts((prev) => ({ ...prev, [def.key]: { ...draft, value: e.target.value } }))}
                          />
                          <span className="text-[11px] font-bold text-text-secondary whitespace-nowrap">{UNIT_SUFFIX[def.unit]}</span>
                        </>
                      )}
                      <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-text-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.enabled}
                          disabled={!canEdit}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [def.key]: { ...draft, enabled: e.target.checked } }))}
                        />
                        {label('rule_enabled')}
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] font-semibold text-text-secondary">
                        {label('rule_valid_from')}
                        <input
                          type="date"
                          className="input text-xs mt-0.5"
                          value={draft.validFrom}
                          disabled={!canEdit}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [def.key]: { ...draft, validFrom: e.target.value } }))}
                        />
                      </label>
                      <label className="text-[10px] font-semibold text-text-secondary">
                        {label('rule_valid_to')}
                        <input
                          type="date"
                          className="input text-xs mt-0.5"
                          value={draft.validTo}
                          disabled={!canEdit}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [def.key]: { ...draft, validTo: e.target.value } }))}
                        />
                      </label>
                    </div>

                    {def.min !== undefined && def.max !== undefined && (
                      <p className="text-[10px] text-text-secondary">
                        {label('rule_bounds', { min: def.min, max: def.max })}
                      </p>
                    )}
                    {fieldErrors.map((text) => (
                      <p key={text} className="text-[11px] font-semibold text-red-600">{text}</p>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-2">
        <button
          className="btn btn-primary text-sm inline-flex items-center gap-2"
          onClick={() => void save()}
          disabled={!canEdit || saving || dirtyKeys.length === 0}
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {label('rules_save')}
        </button>
        <button
          className="btn btn-secondary text-sm inline-flex items-center gap-2"
          onClick={() => void load()}
          disabled={saving}
        >
          <RefreshCw className="w-4 h-4" /> {label('rules_reload')}
        </button>
        <span className="text-[11px] text-text-secondary inline-flex items-center gap-1">
          <Lock className="w-3 h-3" /> {label('rules_history_note')}
        </span>
      </div>
    </div>
  );
}
