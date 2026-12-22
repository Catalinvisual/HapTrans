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
      <div className={styles.container}>
        <Reveal variant="fade">
          <div className={styles.header}>
            <span className={styles.eyebrow}>{t('featuresEyebrow') || 'HapCargo advantages'}</span>
            <h2 className={styles.title}>{t('featuresTitle') || 'Why choose HapCargo?'}</h2>
            <p className={styles.lead}>{t('featuresLead') || 'A modern fleet, live tracking and real certifications from one transport partner.'}</p>
          </div>
        </Reveal>

        <div className={styles.bentoGrid}>
          {/* Card 1 — Fleet */}
          <Reveal variant="fade" className={`${styles.bentoItem} ${styles.itemFleet}`} delay={0} stretch>
            <div className={styles.card}>
              <div className={styles.cardTop}>
                <span className={styles.iconBadge}>⚡</span>
                <span className={styles.chip}>{t('feat1Chip') || 'Euro-6 Compliant'}</span>
              </div>
              <h3 className={styles.cardTitle}>{t('feat1Title') || 'Ecological & Modern Fleet'}</h3>
              <p className={styles.cardDesc}>{t('feat1Desc') || 'Newest Euro-6 standard trucks equipped with low-emission technology and automated route optimization for maximum efficiency.'}</p>

              <div className={styles.fleetStat}>
                <span className={styles.fleetNumber}>{fleetCount !== null ? fleetCount : 'Euro-6'}</span>
                <span className={styles.fleetLabel}>{t('feat1FleetLabel') || 'Euro-6 trucks in the fleet'}</span>
              </div>

              <div className={styles.fleetRow}>
                <div className={styles.fleetTrucks} aria-hidden="true">
                  <span className={styles.truckIcon}></span>
                  <span className={styles.truckIcon}></span>
                  <span className={styles.truckIcon}></span>
                </div>
                <div className={styles.tagRow}>
                  <span className={styles.tag}>Euro 6</span>
                  <span className={styles.tag}>ADR</span>
                  <span className={styles.tag}>Frigo</span>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Card 2 — Telematics */}
          <Reveal variant="fade" className={`${styles.bentoItem} ${styles.itemTelematics}`} delay={80} stretch>
            <div className={`${styles.card} ${styles.cardDark}`}>
              <div className={styles.cardTop}>
                <span className={styles.iconBadgeDark}>◎</span>
                <span className={styles.chipDark}><span className={styles.liveDot} /> {t('feat2Chip') || 'LIVE GPS TRACKING'}</span>
              </div>
              <h3 className={styles.cardTitleDark}>{t('feat2Title') || 'Real-Time Telematics'}</h3>
              <p className={styles.cardDescDark}>{t('feat2Desc') || "24/7 full visibility over your freight's location, route status, and estimated arrival time anywhere in Europe."}</p>

              <div className={styles.teleDash}>
                <div className={styles.teleHead}>
                  <span className={styles.teleTitle}>{t('feat2TrackTitle') || 'Your order route'}</span>
                  <span className={styles.teleLive}>{t('etaLive') || 'Live ETA'}</span>
                </div>
                <ol className={styles.track}>
                  <li className={styles.trackStep}>
                    <span className={styles.trackNodeDone} aria-hidden="true" />
                    <span className={styles.trackLabel}>{t('feat2Step1') || 'Order confirmed'}</span>
                  </li>
                  <li className={`${styles.trackStep} ${styles.trackStepActive}`}>
                    <span className={styles.trackNodeLive} aria-hidden="true" />
                    <span className={styles.trackLabel}>{t('feat2Step2') || 'In transit · live GPS'}</span>
                  </li>
                  <li className={styles.trackStep}>
                    <span className={styles.trackNode} aria-hidden="true" />
                    <span className={styles.trackLabel}>{t('feat2Step3') || 'Delivered · digital proof'}</span>
                  </li>
                </ol>
                <div className={styles.telRow}>
                  <span className={styles.telLabel}>{t('telStatus') || 'Vehicle Status'}</span>
                  <span className={styles.telValue}><span className={styles.liveDot} /> {t('telActive') || 'On Route'}</span>
                </div>
                <div className={styles.telRow}>
                  <span className={styles.telLabel}>{t('telLocation') || 'Current Location'}</span>
                  <span className={styles.telValueWhite}>{t('feat2LocValue') || 'GPS · Europe'}</span>
                </div>
              </div>

              <div className={styles.darkFooter}>
                <span className={styles.darkChip}><span className={styles.liveDot} />{t('feat2Status') || 'Active trackers online'}</span>
                <a href="/track" className={styles.trackLink}>{t('trackButton') || 'Track Order'} →</a>
              </div>
            </div>
          </Reveal>

          {/* Card 3 — Certified quality */}
          <Reveal variant="fade" className={`${styles.bentoItem} ${styles.itemCertified}`} delay={140} stretch>
            <div className={`${styles.card} ${styles.cardCertified}`}>
              <div className={styles.certHead}>
                <div>
                  <div className={styles.cardTop}>
                    <span className={styles.iconBadge}>✓</span>
                    <span className={styles.chip}>{t('featCertChip') || 'Certified & compliant'}</span>
                  </div>
                  <h3 className={styles.cardTitle}>{t('feat4Title') || 'Certified Quality & Safety Standards'}</h3>
                  <p className={styles.cardDesc}>{t('feat4Desc') || 'Fully licensed and compliant with international ADR hazard transport, GDP pharma, and temperature-controlled freight regulations.'}</p>
                </div>
                <span className={styles.adrCertBadge}>🛡️ {t('feat4Adr') || 'ADR APPROVED'}</span>
              </div>

              <div className={styles.certGrid}>
                <div className={styles.certTile}>
                  <span className={styles.certIcon}>🛡️</span>
                  <span className={styles.certTitle}>{t('feat4Adr') || 'ADR APPROVED'}</span>
                  <span className={styles.certDesc}>{t('featCertAdrDesc') || 'Hazardous goods transport under ADR, with trained drivers and complete documentation.'}</span>
                </div>
                <div className={styles.certTile}>
                  <span className={styles.certIcon}>💊</span>
                  <span className={styles.certTitle}>{t('featCertGdpTitle') || 'GDP Pharma'}</span>
                  <span className={styles.certDesc}>{t('featCertGdpDesc') || 'Validated temperature chain for pharmaceutical products under good distribution practice.'}</span>
                </div>
                <div className={styles.certTile}>
                  <span className={styles.certIcon}>📋</span>
                  <span className={styles.certTitle}>{t('featCertIsoTitle') || 'ISO 9001'}</span>
                  <span className={styles.certDesc}>{t('featCertIsoDesc') || 'Audited quality processes for every trip, from quote to proof of delivery.'}</span>
                </div>
                <div className={styles.certTile}>
                  <span className={styles.certIcon}>❄️</span>
                  <span className={styles.certTitle}>{t('featCertTmpTitle') || 'TMP -25°C'}</span>
                  <span className={styles.certDesc}>{t('featCertTmpDesc') || 'TMP-certified refrigerated trailers from -25°C to ambient temperature.'}</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
};

export default Features;
