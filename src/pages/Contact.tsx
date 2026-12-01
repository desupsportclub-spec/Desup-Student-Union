/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EnvelopeSimple, X } from '@phosphor-icons/react';
import { SectionEyebrow, CornerBracket } from '../components/common/Ornament';
import { SeoHead } from '../components/common/SeoHead';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { useLanguage } from '../context/LanguageContext';
import { SITE_CONFIG } from '../config/site';
import { pickL10n } from '../lib/l10n';

export const Contact: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { contactInfo } = useSiteSettings();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSubject = searchParams.get('subject')?.trim() || '';
  const safeSubject = rawSubject.slice(0, 160);

  const addressText = pickL10n(contactInfo.address, contactInfo.addressEn, lang).text;
  const facebookText = pickL10n(contactInfo.facebook, contactInfo.facebookEn, lang).text;
  const emailAddr = contactInfo.email || SITE_CONFIG.contact.email;

  const handleClearSubject = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('subject');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 md:px-12 py-6 sm:py-10 space-y-8 sm:space-y-12">
      <SeoHead titleKey="seo.pages.contact.title" descriptionKey="seo.pages.contact.desc" />

      {/* ส่วนหัวหน้า */}
      <div className="border-b border-gold-border/30 pb-5 sm:pb-6 text-center max-w-xl mx-auto space-y-2">
        <SectionEyebrow enText={t('contact.eyebrowEn')} thText={t('contact.eyebrowTh')} />
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading">
          {t('contact.title')}
        </h1>
        <p className="text-xs md:text-sm text-text-muted">
          {t('contact.subtitle')}
        </p>
      </div>

      {safeSubject && (
        <div className="max-w-3xl mx-auto p-4 sm:p-5 bg-surface border border-gold-border/45 rounded-sm shadow-editorial-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="text-[11px] uppercase tracking-[0.16em] text-gold-text font-semibold block">
              {t('contact.prefillTitle')}
            </span>
            <p className="font-[family-name:var(--font-sarabun)] text-base font-bold text-heading break-words">
              {safeSubject}
            </p>
            <p className="text-xs text-text-muted">{t('contact.prefillDesc')}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`mailto:${encodeURIComponent(emailAddr)}?subject=${encodeURIComponent(safeSubject)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand text-brand-contrast hover:bg-brand-hover text-xs font-medium rounded-sm transition-colors"
            >
              <EnvelopeSimple size={14} weight="light" />
              <span>{t('contact.sendEmailAction')}</span>
            </a>
            <button
              type="button"
              onClick={handleClearSubject}
              aria-label={t('contact.clearPrefill')}
              className="p-2 border border-gold-border/35 rounded-sm text-text-muted hover:text-heading hover:border-gold transition-colors cursor-pointer"
            >
              <X size={14} weight="light" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* คอลัมน์ซ้าย: ข้อมูลการติดต่อ */}
        <div className="lg:col-span-5">
          <div className="bg-surface border border-gold-border/30 p-5 sm:p-6 rounded-sm shadow-editorial space-y-4">
            <h2 className="font-serif text-xl font-semibold text-heading">
              {t('contact.infoHeading')}
            </h2>

            <div className="space-y-3.5 text-xs md:text-sm text-text/85 leading-relaxed">
              <div>
                <span className="font-semibold text-accent block">{t('contact.addressLabel')}</span>
                <span>{addressText}</span>
              </div>

              <div>
                <span className="font-semibold text-accent block">{t('contact.emailLabel')}</span>
                <span>{contactInfo.email}</span>
              </div>

              <div>
                <span className="font-semibold text-accent block">{t('contact.facebookLabel')}</span>
                <a
                  href={contactInfo.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-gold-text hover:underline"
                >
                  {facebookText} ↗
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* คอลัมน์ขวา: แผนที่ Google Maps */}
        <div className="lg:col-span-7 flex">
          <div className="bg-surface border border-gold-border/20 p-5 sm:p-6 rounded-sm shadow-editorial relative w-full flex flex-col space-y-4">
            <CornerBracket position="top-left" />
            <CornerBracket position="top-right" />
            <CornerBracket position="bottom-left" />
            <CornerBracket position="bottom-right" />

            <h2 className="font-serif text-xl font-semibold text-heading">
              {t('contact.mapHeading')}
            </h2>

            <div className="w-full flex-1 min-h-[280px] sm:min-h-[340px] rounded-sm overflow-hidden border border-gold-border/30">
              <iframe
                src={SITE_CONFIG.contact.mapIframeUrl}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                title={t('contact.mapTitle')}
                className="w-full h-full min-h-[280px] sm:min-h-[340px]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
