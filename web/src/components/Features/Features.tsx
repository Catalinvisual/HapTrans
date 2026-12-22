'use client';
import React, { useEffect, useState } from 'react';
import styles from './Features.module.css';
import { useLanguage } from '@/context/LanguageContext';
import Reveal from '@/components/Reveal/Reveal';

const Features = () => {
  const { t } = useLanguage();
  const [fleetCount, setFleetCount] = useState<number | null>(null);

  // Show the real Euro-6 count from the TMS. Read the cached value first, then refresh.
  useEffect(() => {
    let disposed = false;
    try {
      const cached = localStorage.getItem('hapcargo_cached_tms_stats');
      if (cached) {
        const parsed = JSON.parse(cached) as { euro6Trucks?: number | null; trucks?: number | null };
        const value = parsed.euro6Trucks ?? parsed.trucks;
        if (typeof value === 'number' && value > 0) setFleetCount(value);
      }
    } catch {}
    const api = (process.env.NEXT_PUBLIC_API_URL || 'https://haptrans-production.up.railway.app/api').replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    fetch(`${api}/public/stats`, { signal: controller.signal, cache: 'no-store' })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (disposed || !data || data.error) return;
        const value = typeof data.euro6Trucks === 'number' && data.euro6Trucks > 0
          ? data.euro6Trucks
          : typeof data.trucks === 'number' && data.trucks > 0 ? data.trucks : null;
        if (value !== null) setFleetCount(value);
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));
    return () => { disposed = true; window.clearTimeout(timer); controller.abort(); };
  }, []);

  return (
    <section className={styles.section} id="despre">
      <div className={styles.topCurve} aria-hidden="true">
        <svg viewBox="0 0 1440 90" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0,90 L0,88 C 260,88 280,8 720,8 C 1160,8 1180,88 1440,88 L1440,90 Z" fill="#f7f6f2" />
          <path d="M0,88 C 260,88 280,8 720,8 C 1160,8 1180,88 1440,88" fill="none" stroke="#ff6a2b" strokeWidth="2.5" opacity="0.5" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className={styles.container}>
        <div className={styles.intro}>
          <Reveal variant="fade">
            <span className={styles.eyebrow}>
              <span className={styles.eyebrowLine} aria-hidden="true" />
              {t('featuresEyebrow') || 'HapCargo advantages'}
            </span>
            <h2 className={styles.title}>{t('featuresTitle') || 'Why choose HapCargo?'}</h2>
          </Reveal>
          <Reveal variant="fade" delay={90} className={styles.introSide}>
            <p className={styles.lead}>
              {t('featuresLead') || 'A modern fleet, live tracking and real safety standards from one transport partner.'}
            </p>
            <div className={styles.actions}>
              <a href="/cere-oferta" className={styles.ctaPrimary}>
                {t('ctaPrimary') || 'Request Quote'}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </a>
              <a href="/track" className={styles.ctaGhost}>{t('trackButton') || 'Track Order'}</a>
            </div>
          </Reveal>
        </div>

        <div className={styles.chapters}>
          {/* 01 — Fleet */}
          <Reveal variant="fade" delay={0} stretch>
            <article className={`${styles.chapter} ${styles.fleet}`}>
              <div className={styles.copy}>
                <span className={styles.index} aria-hidden="true">01</span>
                <span className={styles.chip}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" /></svg>
                  {t('feat1Chip') || 'Euro-6 Compliant'}
                </span>
                <h3 className={styles.chapterTitle}>{t('feat1Title') || 'Ecological & Modern Fleet'}</h3>
                <p className={styles.chapterDesc}>
                  {t('feat1Desc') || 'Newest Euro-6 standard trucks equipped with low-emission technology and automated route optimization for maximum efficiency.'}
                </p>
                <ul className={styles.tags}>
                  <li>Euro 6</li>
                  <li>ADR</li>
                  <li>{t('feat1TagFrigo') || 'Reefer'}</li>
                  <li>Mega 100 m³</li>
                </ul>
              </div>
              <div className={styles.fleetStage}>
                <div className={styles.fleetStat}>
                  <span className={styles.fleetNumber}>{fleetCount !== null ? fleetCount : 'Euro-6'}</span>
                  <span className={styles.fleetLabel}>{t('feat1FleetLabel') || 'Euro-6 trucks in the fleet'}</span>
                </div>
                <svg className={styles.truckArt} viewBox="0 0 460 130" fill="none" aria-hidden="true">
                  <path d="M10 104H450" stroke="currentColor" strokeOpacity=".18" strokeWidth="2" strokeDasharray="10 10" strokeLinecap="round" />
                  <path d="M4 74h22M14 88h26" stroke="currentColor" strokeOpacity=".35" strokeWidth="2.5" strokeLinecap="round" />
                  <rect x="48" y="24" width="294" height="64" rx="9" fill="#fff" stroke="currentColor" strokeWidth="3" />
                  <path d="M64 40h262M64 55h262M64 70h262" stroke="currentColor" strokeOpacity=".14" strokeWidth="2" />
                  <path d="M342 44h42l30 30v14h-72V44Z" fill="#fff" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
                  <path d="M356 53h22l15 15h-37V53Z" fill="currentColor" fillOpacity=".16" />
                  <circle cx="96" cy="92" r="14" fill="#fff" stroke="currentColor" strokeWidth="3" />
                  <circle cx="154" cy="92" r="14" fill="#fff" stroke="currentColor" strokeWidth="3" />
                  <circle cx="390" cy="92" r="14" fill="#fff" stroke="currentColor" strokeWidth="3" />
                  <circle cx="96" cy="92" r="4" fill="currentColor" />
                  <circle cx="154" cy="92" r="4" fill="currentColor" />
                  <circle cx="390" cy="92" r="4" fill="currentColor" />
                </svg>
              </div>
            </article>
          </Reveal>

          {/* 02 — Telematics */}
          <Reveal variant="fade" delay={60} stretch>
            <article className={`${styles.chapter} ${styles.telematics}`}>
              <div className={styles.copy}>
                <span className={`${styles.index} ${styles.indexDark}`} aria-hidden="true">02</span>
                <span className={styles.chipDark}>
                  <span className={styles.liveDot} />
                  {t('feat2Chip') || 'LIVE GPS TRACKING'}
                </span>
                <h3 className={styles.chapterTitleDark}>{t('feat2Title') || 'Real-Time Telematics'}</h3>
                <p className={styles.chapterDescDark}>
                  {t('feat2Desc') || "24/7 full visibility over your freight's location, route status, and estimated arrival time anywhere in Europe."}
                </p>
                <div className={styles.teleFoot}>
                  <span className={styles.onlineChip}>
                    <span className={styles.liveDot} />
                    {t('feat2Status') || 'Active trackers online'}
                  </span>
                  <a href="/track" className={styles.trackLink}>{t('trackButton') || 'Track Order'} →</a>
                </div>
              </div>
              <div className={styles.console}>
                <div className={styles.consoleHead}>
                  <span className={styles.consoleTitle}>{t('feat2TrackTitle') || 'Your order route'}</span>
                  <span className={styles.etaBadge}>{t('etaLive') || 'Live ETA'}</span>
                </div>
                <ol className={styles.route}>
                  <li className={styles.step}>
                    <span className={styles.nodeDone} aria-hidden="true" />
                    <span className={styles.stepLabel}>{t('feat2Step1') || 'Order confirmed'}</span>
                  </li>
                  <li className={`${styles.step} ${styles.stepActive}`}>
                    <span className={styles.nodeLive} aria-hidden="true" />
                    <span className={styles.stepLabel}>{t('feat2Step2') || 'In transit · live GPS'}</span>
                  </li>
                  <li className={styles.step}>
                    <span className={styles.node} aria-hidden="true" />
                    <span className={styles.stepLabel}>{t('feat2Step3') || 'Delivered · digital proof'}</span>
                  </li>
                </ol>
                <div className={styles.consoleRows}>
                  <div className={styles.consoleRow}>
                    <span className={styles.rowLabel}>{t('telStatus') || 'Vehicle status'}</span>
                    <span className={styles.rowValueLive}><span className={styles.liveDot} />{t('telActive') || 'On route'}</span>
                  </div>
                  <div className={styles.consoleRow}>
                    <span className={styles.rowLabel}>{t('telLocation') || 'Current location'}</span>
                    <span className={styles.rowValue}>{t('feat2LocValue') || 'GPS · Europe'}</span>
                  </div>
                </div>
              </div>
            </article>
          </Reveal>

          {/* 03 — Safety & compliance */}
          <Reveal variant="fade" delay={90} stretch>
            <article className={`${styles.chapter} ${styles.standards}`}>
              <div className={styles.copy}>
                <span className={styles.index} aria-hidden="true">03</span>
                <span className={styles.chip}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  {t('featCertChip') || 'Certified & compliant'}
                </span>
                <h3 className={styles.chapterTitle}>{t('feat4Title') || 'Safety & Compliance Standards'}</h3>
                <p className={styles.chapterDesc}>
                  {t('feat4Desc') || 'ADR dangerous goods, TMP refrigerated transport down to −25 °C, CMR documents and insured freight on every trip.'}
                </p>
                <span className={styles.adrBadge}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>
                  {t('feat4Adr') || 'ADR APPROVED'}
                </span>
              </div>
              <div className={styles.stdGrid}>
                <div className={styles.stdTile}>
                  <span className={styles.stdIcon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" /><path d="M12 8v5M12 16h.01" /></svg>
                  </span>
                  <span className={styles.stdTitle}>{t('feat4Adr') || 'ADR APPROVED'}</span>
                  <span className={styles.stdDesc}>{t('featCertAdrDesc') || 'Hazardous goods transport under ADR, with trained drivers and complete documentation.'}</span>
                </div>
                <div className={styles.stdTile}>
                  <span className={styles.stdIcon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5M12 5l-2-2M12 5l2-2M12 19l-2 2M12 19l2 2M6 9.5l-2.5.7M6 9.5 6.6 7M18 14.5l2.5-.7M18 14.5l-.6 2.5M9.5 6l-.7-2.5M14.5 18l.7 2.5M18 9.5l2.5.7M18 9.5l-.6-2.5M6 14.5l-2.5-.7M6 14.5l.6 2.5M14.5 6l.7-2.5M9.5 18l-.7 2.5" /></svg>
                  </span>
                  <span className={styles.stdTitle}>{t('featStdTmpTitle') || 'TMP −25 °C'}</span>
                  <span className={styles.stdDesc}>{t('featStdTmpDesc') || 'TMP-certified refrigerated trailers, from −25 °C to ambient temperature.'}</span>
                </div>
                <div className={styles.stdTile}>
                  <span className={styles.stdIcon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>
                  </span>
                  <span className={styles.stdTitle}>{t('featStdDocTitle') || 'CMR & insured freight'}</span>
                  <span className={styles.stdDesc}>{t('featStdDocDesc') || 'Complete CMR documents and insured freight on every trip.'}</span>
                </div>
                <div className={styles.stdTile}>
                  <span className={styles.stdIcon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" /></svg>
                  </span>
                  <span className={styles.stdTitle}>{t('featStdLangTitle') || '24/7 dispatch in 7 languages'}</span>
                  <span className={styles.stdDesc}>{t('featStdLangDesc') || 'Dedicated team in RO, EN, NL, DE, FR, ES and PL, available around the clock.'}</span>
                </div>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
};

export default Features;
