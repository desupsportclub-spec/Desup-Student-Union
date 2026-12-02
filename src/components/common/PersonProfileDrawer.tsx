/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  ChatCircleDots,
  Check,
  Copy,
  EnvelopeSimple,
  FacebookLogo,
  InstagramLogo,
  Medal,
  Printer,
  TiktokLogo,
  Trophy,
  UserCircle,
  X,
} from '@phosphor-icons/react';
import {
  AlumniContactPlatform,
  ImageAsset,
  PersonItem,
  PersonProfile,
  ProfileLevel,
} from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { pick, pickL10n } from '../../lib/l10n';
import { formatAcademicYear } from '../../lib/format';
import {
  buildSafePersonContactLinks,
  computeUniqueCareerYears,
  formatAcademicRange,
  sortCareerDescending,
} from '../../lib/personProfileUtils';
import { CountUpNumber } from '../alumni/CountUpNumber';
import {
  LotusDivider,
  ManuscriptBorder,
  SectionEyebrow,
  VineLine,
} from './Ornament';
import { OptimizedImage } from './OptimizedImage';
import { FallbackLangBadge } from './FallbackLangBadge';
import { LocLink } from './LocLink';

export interface PersonDrawerNeighbor {
  id: string;
  name: string;
}

export interface PersonProfileDrawerProps {
  person: PersonItem | null;
  profile: PersonProfile | null;
  loading?: boolean;
  mode: 'drawer' | 'page';
  isPreview?: boolean;
  groupLabel?: string;
  backToPath?: string;
  backLabel?: string;
  prevItem?: PersonDrawerNeighbor | null;
  nextItem?: PersonDrawerNeighbor | null;
  onSelectPerson?: (personId: string) => void;
  onClose?: () => void;
  loadError?: boolean;
  onRetry?: () => void;
  restoreFocusEl?: HTMLElement | null;
  zIndexClassName?: string;
}

const PLATFORM_ICONS: Record<AlumniContactPlatform, React.ReactNode> = {
  instagram: <InstagramLogo size={15} weight="light" />,
  facebook: <FacebookLogo size={15} weight="light" />,
  line: <ChatCircleDots size={15} weight="light" />,
  tiktok: <TiktokLogo size={15} weight="light" />,
};

const ELEVATED_LEVELS = new Set<ProfileLevel>(['province', 'region', 'national', 'international']);

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isMobile;
}

export const PersonProfileDrawer: React.FC<PersonProfileDrawerProps> = ({
  person,
  profile,
  loading = false,
  mode,
  isPreview = false,
  groupLabel,
  backToPath = '/about/advisors',
  backLabel,
  prevItem,
  nextItem,
  onSelectPerson,
  onClose,
  loadError = false,
  onRetry,
  restoreFocusEl,
  zIndexClassName = 'z-50',
}) => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const prefersReduced = useReducedMotion();
  const isMobile = useIsMobileViewport();
  const headingId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lightbox, setLightbox] = useState<{
    title: string;
    photos: ImageAsset[];
    index: number;
  } | null>(null);
  const lightboxOpenRef = useRef(false);
  lightboxOpenRef.current = Boolean(lightbox);

  // Scroll to top smoothly inside drawer when switching prev/next person
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    setCopiedLink(false);
    setLightbox(null);
  }, [person?.id]);

  // Keyboard navigation & Escape handling for achievement photo lightbox
  useEffect(() => {
    if (!lightbox) return;
    const prevBodyOverflow = mode === 'page' ? document.body.style.overflow : null;
    const prevHtmlOverflow = mode === 'page' ? document.documentElement.style.overflow : null;
    if (mode === 'page') {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    }

    const handleLightboxKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightbox(null);
      } else if (e.key === 'ArrowLeft' && lightbox.photos.length > 1) {
        e.preventDefault();
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.photos.length) % prev.photos.length }
            : null
        );
      } else if (e.key === 'ArrowRight' && lightbox.photos.length > 1) {
        e.preventDefault();
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null
        );
      }
    };

    window.addEventListener('keydown', handleLightboxKey, true);
    return () => {
      window.removeEventListener('keydown', handleLightboxKey, true);
      if (mode === 'page') {
        if (prevBodyOverflow !== null) document.body.style.overflow = prevBodyOverflow;
        if (prevHtmlOverflow !== null) document.documentElement.style.overflow = prevHtmlOverflow;
      }
    };
  }, [lightbox, mode]);

  // Focus trap, html+body scroll lock, Escape, and focus restoration in Drawer mode
  useEffect(() => {
    if (mode !== 'drawer') return;
    const prevActive = restoreFocusEl || (document.activeElement as HTMLElement | null);
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 40);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxOpenRef.current) return;
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && !lightboxOpenRef.current && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      if (prevActive && typeof prevActive.focus === 'function') {
        window.requestAnimationFrame(() => prevActive.focus());
      }
    };
  }, [mode, onClose, restoreFocusEl]);

  const nameRes = person ? pickL10n(person.name, person.nameEn, lang) : { text: '', isFallback: false };
  const posRes = person
    ? pickL10n(person.position, person.positionEn, lang)
    : { text: '', isFallback: false };
  const gradeRes = person
    ? pickL10n(person.grade, person.gradeEn, lang)
    : { text: '', isFallback: false };
  const headlineRes = person?.headline ? pick(person.headline, lang) : { text: '', isFallback: false };

  const bioRes = profile?.bio ? pick(profile.bio, lang) : { text: '', isFallback: false };
  const profileQuoteRes = profile?.quote ? pick(profile.quote, lang) : { text: '', isFallback: false };
  const personQuoteRes = person
    ? pickL10n(person.quote, person.quoteEn, lang)
    : { text: '', isFallback: false };
  const activeQuote = profileQuoteRes.text ? profileQuoteRes : personQuoteRes;

  const sortedCareer = useMemo(() => sortCareerDescending(profile?.career), [profile?.career]);
  const achievements = useMemo(() => {
    if (!profile?.achievements || profile.achievements.length === 0) return [];
    return [...profile.achievements].sort((a, b) => (b.yearTH || 0) - (a.yearTH || 0));
  }, [profile?.achievements]);

  const galleryPhotos = useMemo(() => {
    if (!profile?.galleryPhotos || profile.galleryPhotos.length === 0) return [];
    return profile.galleryPhotos.filter((p) => Boolean(p?.url)).slice(0, 8);
  }, [profile?.galleryPhotos]);

  const adviseOnItems = useMemo(() => {
    if (!profile?.adviseOn) return [];
    return profile.adviseOn
      .map((item) => ({ raw: item, resolved: pick(item, lang) }))
      .filter((item) => Boolean(item.resolved.text));
  }, [profile?.adviseOn, lang]);

  const skillItems = useMemo(() => {
    if (!profile?.skills) return [];
    return profile.skills
      .map((item) => ({ raw: item, resolved: pick(item, lang) }))
      .filter((item) => Boolean(item.resolved.text));
  }, [profile?.skills, lang]);

  const yearsWorked = useMemo(() => {
    const computed = computeUniqueCareerYears(profile?.career);
    if (computed > 0) return computed;
    return typeof person?.experienceYears === 'number' && person.experienceYears > 0
      ? person.experienceYears
      : 0;
  }, [profile?.career, person?.experienceYears]);

  const showStats = yearsWorked > 0 || sortedCareer.length > 0 || achievements.length > 0;

  const safeContacts = useMemo(
    () => buildSafePersonContactLinks(profile?.contacts, profile?.consent?.publishContacts),
    [profile?.contacts, profile?.consent?.publishContacts]
  );

  const hasFallbackLang =
    nameRes.isFallback ||
    posRes.isFallback ||
    gradeRes.isFallback ||
    headlineRes.isFallback ||
    bioRes.isFallback ||
    activeQuote.isFallback;

  const photoAsset = person?.photo?.url
    ? person.photo
    : person?.photoUrl
    ? { url: person.photoUrl, alt: nameRes.text }
    : null;

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const contactSubject = t('personProfile.contactSubjectTemplate', {
    name: nameRes.text || 'Advisor',
  });

  const renderBody = () => {
    if (loading) {
      return (
        <div className="space-y-6 animate-pulse py-4">
          <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
            <div className="w-36 aspect-[4/5] bg-bg-alt rounded-t-[44%] rounded-b-sm shrink-0" />
            <div className="flex-1 w-full space-y-3 pt-2">
              <div className="h-3 w-28 bg-bg-alt rounded" />
              <div className="h-7 w-3/4 bg-bg-alt rounded" />
              <div className="h-4 w-1/2 bg-bg-alt rounded" />
              <div className="h-3 w-40 bg-bg-alt rounded" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-20 bg-bg-alt rounded-sm" />
            ))}
          </div>
          <div className="space-y-2.5">
            <div className="h-3.5 w-full bg-bg-alt rounded" />
            <div className="h-3.5 w-11/12 bg-bg-alt rounded" />
            <div className="h-3.5 w-4/5 bg-bg-alt rounded" />
          </div>
        </div>
      );
    }

    if (!person) {
      if (loadError) {
        return (
          <div className="py-12 text-center space-y-4">
            <h2 className="font-[family-name:var(--font-sarabun)] text-xl font-bold text-heading">
              {t('site.loadErrorTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
              {t('site.loadErrorDesc')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
                >
                  {t('site.retryBtn')}
                </button>
              )}
              {mode === 'page' ? (
                <LocLink
                  to={backToPath}
                  className="inline-block px-5 py-2.5 border border-gold text-xs font-medium text-heading rounded-sm hover:bg-brand-soft transition-colors"
                >
                  {backLabel || t('personProfile.backToAdvisors')}
                </LocLink>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 border border-gold text-xs font-medium text-heading rounded-sm hover:bg-brand-soft transition-colors cursor-pointer"
                >
                  {t('site.close')}
                </button>
              )}
            </div>
          </div>
        );
      }

      return (
        <div className="py-12 text-center space-y-4">
          <h2 className="font-[family-name:var(--font-sarabun)] text-xl font-bold text-heading">
            {t('personProfile.notFoundTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
            {t('personProfile.notFoundDesc')}
          </p>
          {mode === 'page' ? (
            <LocLink
              to={backToPath}
              className="inline-block px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
            >
              {backLabel || t('personProfile.backToAdvisors')}
            </LocLink>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              {t('site.close')}
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="person-profile-print-root space-y-7 sm:space-y-8">
        {isPreview && (
          <div className="print-hide px-3.5 py-2 rounded-sm border border-warning/40 bg-warning-bg text-warning text-xs font-medium">
            {t('personProfile.previewModeBanner')}
          </div>
        )}

        {/* 1. Header */}
        <header className="person-profile-print-section flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-end border-b border-gold-border/25 pb-6">
          <div className="w-36 sm:w-40 shrink-0">
            <div className="aspect-[4/5] bg-bg-alt rounded-sm overflow-hidden border border-gold-border/25">
              <OptimizedImage
                asset={photoAsset}
                alt={nameRes.text}
                targetWidth={520}
                priority
                className="w-full h-full object-cover object-top"
                fallback={
                  <div className="w-full h-full bg-bg-alt flex items-center justify-center text-gold-text/45">
                    <UserCircle size={56} weight="thin" />
                  </div>
                }
              />
            </div>
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
            {groupLabel && (
              <p className="text-[11px] uppercase tracking-[0.18em] text-gold-text font-semibold">
                {groupLabel}
              </p>
            )}

            <h1
              id={headingId}
              className="font-[family-name:var(--font-sarabun)] text-2xl sm:text-3xl font-bold text-heading leading-snug tracking-tight"
            >
              {nameRes.text}
            </h1>

            {posRes.text && (
              <p className="text-sm sm:text-base text-accent font-medium">{posRes.text}</p>
            )}

            {gradeRes.text && <p className="text-xs text-text-muted">{gradeRes.text}</p>}

            {headlineRes.text && (
              <p className="text-xs text-text/85 pt-0.5 leading-relaxed">{headlineRes.text}</p>
            )}

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              {profile?.sinceYearTH && (
                <span className="text-xs text-text-muted font-medium">
                  {t('personProfile.sinceYear', {
                    year: formatAcademicYear(String(profile.sinceYearTH), lang),
                  })}
                </span>
              )}
              <FallbackLangBadge show={hasFallbackLang} />
            </div>
          </div>
        </header>

        {/* 2. Summary Stats */}
        {showStats && (
          <section
            aria-label="Profile statistics"
            className="person-profile-print-section grid grid-cols-3 divide-x divide-gold-border/25 border border-gold-border/25 rounded-sm bg-bg-alt/45"
          >
            <div className="p-3 sm:p-4 text-center space-y-0.5">
              <div className="font-[family-name:var(--font-sarabun)] text-2xl sm:text-3xl font-extrabold gold-foil-text tabular-numbers">
                <CountUpNumber value={yearsWorked} lang={lang} />
              </div>
              <p className="text-[11px] text-text-muted leading-snug">
                {t('personProfile.stats.yearsWorked')}
              </p>
            </div>
            <div className="p-3 sm:p-4 text-center space-y-0.5">
              <div className="font-[family-name:var(--font-sarabun)] text-2xl sm:text-3xl font-extrabold gold-foil-text tabular-numbers">
                <CountUpNumber value={sortedCareer.length} lang={lang} />
              </div>
              <p className="text-[11px] text-text-muted leading-snug">
                {t('personProfile.stats.careerEntries')}
              </p>
            </div>
            <div className="p-3 sm:p-4 text-center space-y-0.5">
              <div className="font-[family-name:var(--font-sarabun)] text-2xl sm:text-3xl font-extrabold gold-foil-text tabular-numbers">
                <CountUpNumber value={achievements.length} lang={lang} />
              </div>
              <p className="text-[11px] text-text-muted leading-snug">
                {t('personProfile.stats.achievements')}
              </p>
            </div>
          </section>
        )}

        {/* 3. About (Bio + Quote + Profile Gallery) */}
        {(bioRes.text || activeQuote.text || galleryPhotos.length > 0) && (
          <section className="person-profile-print-section space-y-3">
            <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
              {t('personProfile.sections.about')}
            </h2>

            {bioRes.text && (
              <p className="text-sm text-text/90 leading-relaxed whitespace-pre-line">
                {bioRes.text}
              </p>
            )}

            {activeQuote.text && (
              <blockquote className="border-l-2 border-gold pl-4 py-1 text-sm italic text-heading/90 font-serif leading-relaxed bg-brand-soft/25 pr-3 rounded-r-sm">
                “{activeQuote.text}”
              </blockquote>
            )}

            {galleryPhotos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 pt-1.5">
                {galleryPhotos.map((photoItem, pIdx) => {
                  const galleryTitle = nameRes.text || t('personProfile.sections.about');
                  return (
                    <button
                      key={`profile-gallery-${pIdx}`}
                      type="button"
                      onClick={() =>
                        setLightbox({
                          title: galleryTitle,
                          photos: galleryPhotos,
                          index: pIdx,
                        })
                      }
                      aria-label={t('personProfile.viewPhotoAria', {
                        title: galleryTitle,
                        index: pIdx + 1,
                      })}
                      className="group relative aspect-[4/3] rounded-sm overflow-hidden border border-gold-border/30 hover:border-gold bg-bg-alt transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                    >
                      <OptimizedImage
                        asset={photoItem}
                        alt={photoItem.alt || `${galleryTitle} (${pIdx + 1})`}
                        targetWidth={360}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4. Career Path Timeline */}
        {sortedCareer.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
              {t('personProfile.sections.career')}
            </h2>

            <div className="relative pl-7 sm:pl-8">
              <VineLine className="print-hide absolute left-0 top-1 bottom-1 w-5 h-full" />

              <ol className="space-y-5">
                {sortedCareer.map((entry, idx) => {
                  const roleRes = pick(entry.role, lang);
                  const orgRes = pick(entry.organization, lang);
                  const descRes = entry.description
                    ? pick(entry.description, lang)
                    : { text: '', isFallback: false };
                  const highlights = (entry.highlights || [])
                    .map((h) => pick(h, lang).text)
                    .filter(Boolean);
                  const rangeStr = formatAcademicRange(
                    entry.fromYearTH,
                    entry.toYearTH,
                    lang,
                    t('personProfile.present')
                  );

                  return (
                    <motion.li
                      key={entry.id || idx}
                      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: prefersReduced ? 0 : 0.32,
                        delay: prefersReduced ? 0 : Math.min(idx * 0.05, 0.35),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="person-profile-print-section relative border-b border-gold-border/15 pb-4 last:border-b-0 last:pb-0"
                    >
                      <span
                        aria-hidden="true"
                        className="print-hide absolute -left-[22px] sm:-left-[26px] top-1.5 w-2.5 h-2.5 rounded-full bg-surface border-2 border-gold"
                      />

                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="text-[11px] uppercase tracking-wider font-semibold text-gold-text tabular-numbers">
                            {rangeStr}
                          </span>
                          <h3 className="font-[family-name:var(--font-sarabun)] text-base font-bold text-heading">
                            {roleRes.text}
                          </h3>
                          {orgRes.text && (
                            <p className="text-xs text-accent font-medium">{orgRes.text}</p>
                          )}
                          {descRes.text && (
                            <p className="text-xs sm:text-sm text-text/85 leading-relaxed pt-1">
                              {descRes.text}
                            </p>
                          )}
                          {highlights.length > 0 && (
                            <ul className="pt-1.5 space-y-1 text-xs text-text-muted list-disc pl-4">
                              {highlights.map((hl, hIdx) => (
                                <li key={hIdx}>{hl}</li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {entry.photo?.url && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                title: roleRes.text || t('personProfile.sections.career'),
                                photos: [entry.photo!],
                                index: 0,
                              })
                            }
                            aria-label={t('personProfile.viewCareerPhotoAria', {
                              title: roleRes.text || t('personProfile.sections.career'),
                            })}
                            className="group relative w-28 h-20 sm:w-24 sm:h-[72px] shrink-0 rounded-sm overflow-hidden border border-gold-border/30 hover:border-gold bg-bg-alt transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                          >
                            <OptimizedImage
                              asset={entry.photo}
                              alt={entry.photo.alt || roleRes.text}
                              targetWidth={280}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </button>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
              </ol>
            </div>
          </section>
        )}

        {/* 5. Achievements & Awards */}
        {achievements.length > 0 && (
          <section className="space-y-3.5">
            <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
              {t('personProfile.sections.achievements')}
            </h2>

            <ul className="space-y-3">
              {achievements.map((ach, idx) => {
                const titleRes = pick(ach.title, lang);
                const noteRes = ach.note ? pick(ach.note, lang) : { text: '', isFallback: false };
                const isMajor = ach.level && ELEVATED_LEVELS.has(ach.level);
                const levelText = ach.level ? t(`personProfile.levels.${ach.level}`) : '';
                const yearStr = ach.yearTH
                  ? formatAcademicYear(String(ach.yearTH), lang)
                  : '';

                return (
                  <li
                    key={ach.id || idx}
                    className="person-profile-print-section flex items-start gap-3 p-3 sm:p-3.5 rounded-sm border border-gold-border/20 bg-surface-elevated/60"
                  >
                    <span
                      aria-hidden="true"
                      className="text-gold-text mt-0.5 shrink-0"
                    >
                      {isMajor ? (
                        <Trophy size={18} weight="light" />
                      ) : (
                        <Medal size={18} weight="light" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-[family-name:var(--font-sarabun)] text-sm font-bold text-heading">
                          {titleRes.text}
                        </h3>
                        {yearStr && (
                          <span className="text-[11px] font-medium text-gold-text tabular-numbers shrink-0">
                            {yearStr}
                          </span>
                        )}
                      </div>
                      {levelText && (
                        <p className="text-[11px] text-accent font-medium">{levelText}</p>
                      )}
                      {noteRes.text && (
                        <p className="text-xs text-text-muted leading-relaxed pt-0.5">
                          {noteRes.text}
                        </p>
                      )}
                    </div>

                    {ach.photo?.url && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            title: titleRes.text || t('personProfile.sections.achievements'),
                            photos: [ach.photo!],
                            index: 0,
                          })
                        }
                        aria-label={t('personProfile.viewAwardPhotoAria', {
                          title: titleRes.text || t('personProfile.sections.achievements'),
                        })}
                        className="group relative w-20 h-16 sm:w-24 sm:h-[72px] shrink-0 rounded-sm overflow-hidden border border-gold-border/30 hover:border-gold bg-bg-alt transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        <OptimizedImage
                          asset={ach.photo}
                          alt={ach.photo.alt || titleRes.text}
                          targetWidth={280}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* 6. Advises On */}
        {adviseOnItems.length > 0 && (
          <section className="person-profile-print-section space-y-2.5">
            <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
              {t('personProfile.sections.adviseOn')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {adviseOnItems.map((item, idx) => (
                <span
                  key={idx}
                  className="px-3 py-1.5 text-xs text-heading bg-bg-alt/70 border border-gold-border/30 rounded-sm"
                >
                  {item.resolved.text}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* 7. Skills */}
        {skillItems.length > 0 && (
          <section className="person-profile-print-section space-y-2.5">
            <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
              {t('personProfile.sections.skills')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {skillItems.map((item, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 text-xs text-text-muted border border-gold-border/25 rounded-sm bg-surface"
                >
                  {item.resolved.text}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* 8. Contact */}
        <section className="print-hide pt-2 border-t border-gold-border/25 space-y-4">
          <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-gold-text">
            {t('personProfile.sections.contact')}
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <LocLink
              to={`/contact?subject=${encodeURIComponent(contactSubject)}`}
              onClick={mode === 'drawer' ? onClose : undefined}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-brand text-brand-contrast hover:bg-brand-hover text-xs font-medium rounded-sm transition-colors shadow-editorial-sm"
            >
              <EnvelopeSimple size={15} weight="light" />
              <span>{t('personProfile.contactViaUnionCta')}</span>
            </LocLink>
          </div>

          {profile?.consent?.publishContacts && safeContacts.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-medium text-text-muted">
                {t('personProfile.privateContactsHeading')}
              </p>
              <div className="flex flex-wrap gap-2">
                {safeContacts.map((item) => (
                  <a
                    key={item.platform}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface-elevated border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors"
                  >
                    <span className="text-gold-text">{PLATFORM_ICONS[item.platform]}</span>
                    <span className="font-medium">{t(`alumni.platforms.${item.platform}`)}:</span>
                    <span className="text-text-muted">{item.handle}</span>
                    <ArrowSquareOut size={12} weight="light" className="text-gold-text/75" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Notice when no detailed profile data yet */}
        {!profile && !isPreview && (
          <p className="text-xs text-text-muted border-t border-gold-border/20 pt-4">
            {t('personProfile.notFoundDesc')}
          </p>
        )}

        {/* 9. Footer Actions & Same-group Navigation */}
        <LotusDivider className="print-hide my-4" />

        <footer className="print-hide flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            {prevItem && onSelectPerson && (
              <button
                type="button"
                onClick={() => onSelectPerson(prevItem.id)}
                title={prevItem.name}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors cursor-pointer"
              >
                <ArrowLeft size={13} weight="light" />
                <span>{t('personProfile.prevPerson')}</span>
              </button>
            )}
            {nextItem && onSelectPerson && (
              <button
                type="button"
                onClick={() => onSelectPerson(nextItem.id)}
                title={nextItem.name}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors cursor-pointer"
              >
                <span>{t('personProfile.nextPerson')}</span>
                <ArrowRight size={13} weight="light" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {!isPreview && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check size={13} weight="bold" className="text-success" />
                    <span className="text-success">{t('personProfile.linkCopied')}</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} weight="light" />
                    <span>{t('personProfile.copyLink')}</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/35 hover:border-gold rounded-sm text-xs text-heading hover:text-accent transition-colors cursor-pointer"
            >
              <Printer size={13} weight="light" />
              <span>{t('personProfile.printProfile')}</span>
            </button>
          </div>
        </footer>
      </div>
    );
  };

  const renderLightbox = () => {
    if (!lightbox || lightbox.photos.length === 0) return null;
    const activePhoto = lightbox.photos[lightbox.index] || lightbox.photos[0];
    const hasMultiple = lightbox.photos.length > 1;

    const lightboxContent = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lightbox.title}
        data-lenis-prevent
        onClick={() => setLightbox(null)}
        className="print-hide fixed inset-0 z-[80] bg-anchor-bg-deep/92 backdrop-blur-xs flex flex-col justify-between p-4 sm:p-6 overscroll-contain"
      >
        {/* Top bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 text-brand-contrast"
        >
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-sarabun)] text-sm sm:text-base font-semibold truncate">
              {lightbox.title}
            </p>
            <p className="text-xs text-brand-contrast/75 tabular-numbers">
              {t('personProfile.photoCounter', {
                current: lightbox.index + 1,
                total: lightbox.photos.length,
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label={t('personProfile.closeLightbox')}
            className="w-9 h-9 rounded-sm border border-gold-border/50 bg-surface/15 text-brand-contrast hover:border-gold hover:bg-surface/25 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Main image & prev/next arrows */}
        <div className="flex-1 min-h-0 max-w-5xl w-full mx-auto flex items-center justify-center gap-2 sm:gap-4 py-3">
          {hasMultiple && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox((prev) =>
                  prev
                    ? { ...prev, index: (prev.index - 1 + prev.photos.length) % prev.photos.length }
                    : null
                );
              }}
              aria-label={t('personProfile.prevPhoto')}
              className="w-10 h-10 rounded-sm border border-gold-border/45 bg-surface/20 text-brand-contrast hover:border-gold hover:bg-surface/35 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={18} weight="bold" />
            </button>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-full max-w-full flex items-center justify-center overflow-hidden rounded-sm border border-gold-border/45 bg-surface shadow-2xl"
          >
            <OptimizedImage
              asset={activePhoto}
              alt={activePhoto.alt || lightbox.title}
              targetWidth={1280}
              priority
              className="max-h-[74dvh] max-w-full w-auto h-auto object-contain"
            />
          </div>

          {hasMultiple && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox((prev) =>
                  prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null
                );
              }}
              aria-label={t('personProfile.nextPhoto')}
              className="w-10 h-10 rounded-sm border border-gold-border/45 bg-surface/20 text-brand-contrast hover:border-gold hover:bg-surface/35 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight size={18} weight="bold" />
            </button>
          )}
        </div>

        {/* Bottom thumbnail strip */}
        {hasMultiple && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xl mx-auto flex items-center justify-center gap-2 overflow-x-auto pb-1"
          >
            {lightbox.photos.map((thumb, idx) => (
              <button
                key={`lb-thumb-${idx}`}
                type="button"
                onClick={() =>
                  setLightbox((prev) => (prev ? { ...prev, index: idx } : null))
                }
                aria-label={t('personProfile.viewPhotoAria', {
                  title: lightbox.title,
                  index: idx + 1,
                })}
                className={`w-14 h-11 rounded-sm overflow-hidden border transition-all cursor-pointer shrink-0 ${
                  idx === lightbox.index
                    ? 'border-gold ring-2 ring-gold/60 opacity-100'
                    : 'border-gold-border/40 opacity-65 hover:opacity-100'
                }`}
              >
                <OptimizedImage
                  asset={thumb}
                  alt={thumb.alt || `${lightbox.title} (${idx + 1})`}
                  targetWidth={200}
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    );

    if (typeof document !== 'undefined') {
      return createPortal(lightboxContent, document.body);
    }
    return lightboxContent;
  };

  if (mode === 'page') {
    return (
      <>
        <div className="max-w-[880px] mx-auto px-4 sm:px-6 md:px-10 py-6 sm:py-10 space-y-6">
          <nav aria-label="Breadcrumb" className="print-hide text-xs text-text-muted flex flex-wrap items-center gap-2">
            <LocLink to={backToPath} className="hover:text-accent transition-colors">
              {backLabel || t('personProfile.breadcrumbAdvisors')}
            </LocLink>
            {nameRes.text && (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-heading font-medium">{nameRes.text}</span>
              </>
            )}
          </nav>

          <ManuscriptBorder className="p-5 sm:p-8 md:p-10">{renderBody()}</ManuscriptBorder>
        </div>
        {renderLightbox()}
      </>
    );
  }

  // Drawer Mode
  const initialAnim = prefersReduced
    ? { opacity: 0 }
    : isMobile
    ? { y: '100%' }
    : { x: '100%' };
  const activeAnim = prefersReduced ? { opacity: 1 } : { x: 0, y: 0 };
  const exitAnim = prefersReduced
    ? { opacity: 0 }
    : isMobile
    ? { y: '100%' }
    : { x: '100%' };

  const drawerContent = (
    <>
      <div
        data-lenis-prevent
        className={`person-profile-drawer-shell fixed inset-0 ${zIndexClassName} flex justify-end items-end sm:items-stretch overscroll-contain`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={person ? headingId : undefined}
        aria-label={person ? undefined : t('personProfile.drawerAria')}
      >
        {/* Backdrop */}
        <motion.div
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReduced ? 0.12 : 0.25 }}
          onClick={onClose}
          className="person-profile-drawer-backdrop fixed inset-0 bg-anchor-bg-deep/75 backdrop-blur-xs"
          aria-hidden="true"
        />

        {/* Drawer Sheet */}
        <motion.div
          ref={dialogRef}
          initial={initialAnim}
          animate={activeAnim}
          exit={exitAnim}
          transition={{
            duration: prefersReduced ? 0.15 : 0.45,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="person-profile-drawer-sheet relative z-10 w-full sm:max-w-[560px] h-[100dvh] max-h-[100dvh] bg-surface drawer-double-gold-edge flex flex-col overflow-hidden"
        >
          {/* Top bar */}
          <div className="print-hide flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-gold-border/25 bg-surface/95 shrink-0">
            <SectionEyebrow
              enText={t('personProfile.eyebrowEn')}
              thText={t('personProfile.eyebrowTh')}
            />
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label={t('personProfile.closeAria')}
              className="w-9 h-9 rounded-sm border border-gold-border/35 bg-surface-elevated text-heading hover:border-gold hover:text-accent flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X size={17} weight="light" />
            </button>
          </div>

          {/* Scrollable body */}
          <div
            ref={scrollBodyRef}
            data-lenis-prevent
            data-lenis-prevent-wheel
            data-lenis-prevent-touch
            tabIndex={-1}
            className="person-profile-drawer-body flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-7 py-6 focus:outline-none"
          >
            {renderBody()}
          </div>
        </motion.div>
      </div>
      {renderLightbox()}
    </>
  );

  if (typeof document !== 'undefined') {
    return createPortal(drawerContent, document.body);
  }
  return drawerContent;
};
