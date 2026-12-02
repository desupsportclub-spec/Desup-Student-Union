/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useEmblaCarousel from 'embla-carousel-react';
import Lightbox from 'yet-another-react-lightbox';
import 'yet-another-react-lightbox/styles.css';
import {
  InstagramLogo,
  FacebookLogo,
  ChatCircleDots,
  TiktokLogo,
  MagnifyingGlassPlus,
  ArrowSquareOut,
  ShieldCheck,
} from '@phosphor-icons/react';
import { Alumni, AlumniContactPlatform, Cohort } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { pick } from '../../lib/l10n';
import { formatAcademicYear } from '../../lib/format';
import { getSafePublicContacts } from '../../lib/socialSanitize';
import { getAlumniDisplayRooms } from '../../lib/alumniUtils';
import { OgeeFrame } from '../common/Ornament';
import { OptimizedImage } from '../common/OptimizedImage';
import { LocLink } from '../common/LocLink';
import { FallbackLangBadge } from '../common/FallbackLangBadge';

interface AlumniProfileContentProps {
  alumni: Alumni;
  cohort: Cohort | null;
  onNavigateAway?: () => void;
}

const PLATFORM_ICON_MAP: Record<AlumniContactPlatform, React.ReactNode> = {
  instagram: <InstagramLogo size={16} weight="light" />,
  facebook: <FacebookLogo size={16} weight="light" />,
  line: <ChatCircleDots size={16} weight="light" />,
  tiktok: <TiktokLogo size={16} weight="light" />,
};

export const AlumniProfileContent: React.FC<AlumniProfileContentProps> = ({
  alumni,
  cohort,
  onNavigateAway,
}) => {
  const { t } = useTranslation();
  const { lang } = useLanguage();

  const prefixRes = pick(alumni.prefix, lang);
  const firstRes = pick(alumni.firstName, lang);
  const lastRes = pick(alumni.lastName, lang);
  const nickRes = pick(alumni.nickname, lang);

  const fullName =
    lang === 'th'
      ? `${prefixRes.text}${firstRes.text} ${lastRes.text}`.trim()
      : `${prefixRes.text} ${firstRes.text} ${lastRes.text}`.trim();

  const cohortNameRes = cohort ? pick(cohort.name, lang) : { text: '', isFallback: false };
  const gradYearDisplay = cohort
    ? formatAcademicYear(cohort.graduationYearTH, lang)
    : '';

  const safeContacts = getSafePublicContacts(alumni);
  const isFallbackLang = prefixRes.isFallback || firstRes.isFallback || lastRes.isFallback;

  const photos = [
    ...(alumni.photoThen?.url
      ? [{ key: 'then' as const, label: t('alumni.thenLabel'), asset: alumni.photoThen }]
      : []),
    ...(alumni.photoNow?.url
      ? [{ key: 'now' as const, label: t('alumni.nowLabel'), asset: alumni.photoNow }]
      : []),
  ];

  // Ensure both Then and Now frames always appear on desktop for balanced archival layout
  const thenPhoto = alumni.photoThen?.url ? alumni.photoThen : undefined;
  const nowPhoto = alumni.photoNow?.url ? alumni.photoNow : undefined;

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  // Mobile Embla carousel
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: false, align: 'start' });
  const [selectedSlide, setSelectedSlide] = useState(0);

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelectedSlide(emblaApi.selectedScrollSnap());
    emblaApi.on('select', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
    };
  }, [emblaApi]);

  const openPhotoLightbox = (which: 'then' | 'now') => {
    const idx = photos.findIndex((p) => p.key === which);
    if (idx < 0) return;
    setLightboxIndex(idx);
    setLightboxOpen(true);
  };

  const slidesForLightbox = photos.map((p) => ({
    src: p.asset.url,
    alt: `${fullName} — ${p.label}`,
    title: `${fullName} (${p.label})`,
  }));

  const photoContainerRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={photoContainerRef} className="space-y-6 sm:space-y-8">
      {/* Side-by-side Desktop Photos (Then & Now) */}
      <div className="hidden md:grid grid-cols-2 gap-6 max-w-xl mx-auto">
        <div className="space-y-2 text-center">
          <div className="group relative">
            <OgeeFrame aspectClassName="aspect-[3/4]">
              {thenPhoto ? (
                <button
                  type="button"
                  onClick={() => openPhotoLightbox('then')}
                  aria-label={`${fullName} — ${t('alumni.thenLabel')}`}
                  className="w-full h-full block cursor-zoom-in relative"
                >
                  <OptimizedImage
                    asset={thenPhoto}
                    alt={`${fullName} — ${t('alumni.thenLabel')}`}
                    targetWidth={640}
                    priority
                    className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    fallback={<div className="w-full h-full bg-bg-alt" />}
                  />
                  <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-anchor-bg/75 text-anchor-gold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <MagnifyingGlassPlus size={15} weight="light" />
                  </span>
                </button>
              ) : (
                <div className="w-full h-full bg-bg-alt" />
              )}
            </OgeeFrame>
          </div>
          <p className="text-xs font-serif font-semibold tracking-wider text-gold-text uppercase">
            {t('alumni.thenLabel')}
          </p>
        </div>

        <div className="space-y-2 text-center">
          <div className="group relative">
            <OgeeFrame aspectClassName="aspect-[3/4]">
              {nowPhoto ? (
                <button
                  type="button"
                  onClick={() => openPhotoLightbox('now')}
                  aria-label={`${fullName} — ${t('alumni.nowLabel')}`}
                  className="w-full h-full block cursor-zoom-in relative"
                >
                  <OptimizedImage
                    asset={nowPhoto}
                    alt={`${fullName} — ${t('alumni.nowLabel')}`}
                    targetWidth={640}
                    priority
                    className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    fallback={<div className="w-full h-full bg-bg-alt" />}
                  />
                  <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-anchor-bg/75 text-anchor-gold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <MagnifyingGlassPlus size={15} weight="light" />
                  </span>
                </button>
              ) : (
                <div className="w-full h-full bg-bg-alt" />
              )}
            </OgeeFrame>
          </div>
          <p className="text-xs font-serif font-semibold tracking-wider text-gold-text uppercase">
            {t('alumni.nowLabel')}
          </p>
        </div>
      </div>

      {/* Mobile Embla Carousel */}
      <div className="md:hidden space-y-2.5 max-w-[232px] sm:max-w-[260px] mx-auto">
        <div ref={emblaRef} className="overflow-hidden">
          <div className="flex">
            {(
              [
                { key: 'then' as const, label: t('alumni.thenLabel'), asset: thenPhoto },
                { key: 'now' as const, label: t('alumni.nowLabel'), asset: nowPhoto },
              ] as const
            ).map((slot) => (
              <div key={slot.key} className="flex-[0_0_100%] min-w-0 space-y-2 text-center">
                <OgeeFrame aspectClassName="aspect-[3/4]">
                  {slot.asset ? (
                    <button
                      type="button"
                      onClick={() => openPhotoLightbox(slot.key)}
                      aria-label={`${fullName} — ${slot.label}`}
                      className="w-full h-full block relative"
                    >
                      <OptimizedImage
                        asset={slot.asset}
                        alt={`${fullName} — ${slot.label}`}
                        targetWidth={520}
                        priority
                        className="w-full h-full object-cover object-top"
                        fallback={<div className="w-full h-full bg-bg-alt" />}
                      />
                    </button>
                  ) : (
                    <div className="w-full h-full bg-bg-alt" />
                  )}
                </OgeeFrame>
                <p className="text-xs font-serif font-semibold tracking-wider text-gold-text uppercase">
                  {slot.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-center gap-2">
          {[t('alumni.thenLabel'), t('alumni.nowLabel')].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => emblaApi?.scrollTo(idx)}
              className={`px-3 py-1 text-[11px] font-medium border rounded-sm transition-colors ${
                selectedSlide === idx
                  ? 'bg-brand text-brand-contrast border-gold'
                  : 'bg-surface text-text-muted border-gold-border/30 hover:text-heading'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {slidesForLightbox.length > 0 && (
        <p className="text-center text-[11px] text-text-muted">
          {t('alumni.openLightboxHint')}
        </p>
      )}

      {/* Identity Info */}
      <div className="text-center space-y-2 border-t border-gold-border/20 pt-5">
        <div className="flex items-center justify-center flex-wrap gap-2">
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-heading">
            {fullName}
          </h2>
          {nickRes.text && (
            <span className="font-serif text-lg sm:text-xl text-gold-text font-medium">
              ({nickRes.text})
            </span>
          )}
          <FallbackLangBadge show={isFallbackLang} />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-text-muted">
          {cohort && (
            <>
              <LocLink
                to={`/alumni/${cohort.id}`}
                onClick={onNavigateAway}
                className="text-accent hover:underline font-medium"
              >
                {t('alumni.cohortWithNumber', { number: cohort.number })} · {cohortNameRes.text}
              </LocLink>
              <span aria-hidden="true" className="opacity-45">·</span>
            </>
          )}
          <span className="font-medium text-heading">
            {t('alumni.roomLabel')} {getAlumniDisplayRooms(alumni).join(' · ')}
          </span>
          {gradYearDisplay && (
            <>
              <span aria-hidden="true" className="opacity-45">·</span>
              <span>{t('alumni.graduatedYearPrefix', { year: gradYearDisplay })}</span>
            </>
          )}
        </div>
      </div>

      {/* Contacts Section (Strictly gated by consent.publishContacts === true + whitelist) */}
      <div className="border-t border-gold-border/20 pt-5 space-y-3">
        <h3 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text text-center">
          {t('alumni.contactsHeading')}
        </h3>

        {alumni.consent?.publishContacts && safeContacts.length > 0 ? (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {safeContacts.map((item) => (
              <a
                key={item.platform}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface-elevated border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors shadow-editorial-sm"
              >
                <span className="text-gold-text">{PLATFORM_ICON_MAP[item.platform]}</span>
                <span className="font-medium">{t(`alumni.platforms.${item.platform}`)}:</span>
                <span className="text-text-muted">{item.handle}</span>
                <ArrowSquareOut size={12} weight="light" className="text-gold-text/75" />
              </a>
            ))}
          </div>
        ) : (
          <div className="max-w-md mx-auto p-3 bg-bg-alt/60 border border-gold-border/20 rounded-sm text-center text-[11px] text-text-muted flex items-center justify-center gap-2">
            <ShieldCheck size={15} weight="light" className="text-gold-text shrink-0" />
            <span>{t('alumni.contactsWithheldNotice')}</span>
          </div>
        )}
      </div>

      {/* Request Edit / Delete Link */}
      <div className="border-t border-gold-border/15 pt-4 flex justify-center">
        <LocLink
          to={`/alumni/request?alumniId=${encodeURIComponent(alumni.id || '')}${
            cohort?.number ? `&cohort=${cohort.number}` : ''
          }`}
          onClick={onNavigateAway}
          className="btn-secondary-link text-xs text-text-muted hover:text-accent py-1"
        >
          {t('alumni.requestEditCta')}
        </LocLink>
      </div>

      {/* Lightbox */}
      {slidesForLightbox.length > 0 && (
        <Lightbox
          open={lightboxOpen}
          close={() => setLightboxOpen(false)}
          index={lightboxIndex}
          slides={slidesForLightbox}
        />
      )}
    </div>
  );
};
