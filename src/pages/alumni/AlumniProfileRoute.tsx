/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from '@phosphor-icons/react';
import { Alumni, Cohort } from '../../types';
import {
  loadAlumniProfile,
  loadCohortById,
} from '../../lib/publicDataService';
import { useLanguage } from '../../context/LanguageContext';
import { pick } from '../../lib/l10n';
import { SeoHead } from '../../components/common/SeoHead';
import { LocLink } from '../../components/common/LocLink';
import { CornerBracket, SectionEyebrow } from '../../components/common/Ornament';
import { AlumniProfileContent } from '../../components/alumni/AlumniProfileContent';
import type { AlumniCohortOutletContext } from './AlumniCohort';

export const AlumniProfileRoute: React.FC = () => {
  const { cohortId = '', alumniId = '' } = useParams<{
    cohortId: string;
    alumniId: string;
  }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { lang, localize } = useLanguage();
  const prefersReduced = useReducedMotion();

  const outletCtx = useOutletContext<AlumniCohortOutletContext | undefined>();
  const isModalMode = Boolean((location.state as { fromCohortModal?: boolean } | null)?.fromCohortModal);

  const initialCohort = outletCtx?.cohort || null;
  const initialAlumni =
    outletCtx?.alumniList?.find((a) => a.id === alumniId) || null;

  const [cohort, setCohort] = useState<Cohort | null>(initialCohort);
  const [alumni, setAlumni] = useState<Alumni | null>(initialAlumni);
  const [loading, setLoading] = useState<boolean>(!initialAlumni);
  const [loadError, setLoadError] = useState<boolean>(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (outletCtx?.cohort) {
      setCohort(outletCtx.cohort);
      return;
    }
    if (!cohortId) return;
    let active = true;
    loadCohortById(cohortId, (c) => {
      if (active) setCohort(c);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [cohortId, outletCtx?.cohort]);

  const fetchProfile = useCallback(
    (forceRefresh = false) => {
      if (!alumniId) return;
      setLoadError(false);
      const hitInList = !forceRefresh ? outletCtx?.alumniList?.find((a) => a.id === alumniId) : undefined;
      if (hitInList) {
        setAlumni(hitInList);
        setLoading(false);
      } else {
        setLoading(true);
      }

      loadAlumniProfile(
        alumniId,
        (item) => {
          if (!mountedRef.current) return;
          if (item && (!cohortId || item.cohortId === cohortId)) {
            setAlumni(item);
          } else if (!item) {
            setAlumni(null);
          }
          setLoading(false);
          setLoadError(false);
        },
        forceRefresh
      )
        .catch((err) => {
          console.warn('Could not load alumni profile:', err);
          if (mountedRef.current && !hitInList) {
            setLoadError(true);
          }
        })
        .finally(() => {
          if (mountedRef.current) setLoading(false);
        });
    },
    [alumniId, cohortId, outletCtx?.alumniList]
  );

  useEffect(() => {
    fetchProfile(false);
  }, [fetchProfile]);

  const handleCloseModal = () => {
    navigate(localize(`/alumni/${cohortId}`), { state: { preserveScroll: true } });
  };

  // Focus management, Focus Trap, html+body scroll lock & Escape handler in Modal mode
  useEffect(() => {
    if (!isModalMode) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseModal();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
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
      previousFocusRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isModalMode, cohortId]);

  const fullName = alumni
    ? (lang === 'th'
        ? `${pick(alumni.prefix, lang).text}${pick(alumni.firstName, lang).text} ${pick(alumni.lastName, lang).text}`
        : `${pick(alumni.prefix, lang).text} ${pick(alumni.firstName, lang).text} ${pick(alumni.lastName, lang).text}`
      ).trim()
    : t('seo.pages.alumniProfile.title');

  if (isModalMode) {
    const modalContent = (
      <AnimatePresence>
        <div
          data-lenis-prevent
          className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label={`${t('alumni.profileModalAria')}: ${fullName}`}
        >
          <SeoHead
            title={fullName}
            descriptionKey="seo.pages.alumniProfile.desc"
            noIndex
          />

          {/* Backdrop */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.25 }}
            onClick={handleCloseModal}
            className="fixed inset-0 bg-anchor-bg-deep/75 backdrop-blur-xs"
            aria-hidden="true"
          />

          {/* Modal Card */}
          <motion.div
            ref={dialogRef}
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{
              duration: prefersReduced ? 0 : 0.35,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 w-full max-w-2xl bg-surface border border-gold-border/50 rounded-sm shadow-2xl flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] overflow-hidden"
          >
            <CornerBracket position="top-left" />
            <CornerBracket position="top-right" />
            <CornerBracket position="bottom-left" />
            <CornerBracket position="bottom-right" />

            {/* Sticky Modal Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3.5 sm:px-8 sm:pt-6 sm:pb-4 border-b border-gold-border/20 bg-surface">
              <SectionEyebrow
                enText={t('alumni.eyebrowEn')}
                thText={t('alumni.profileModalAria')}
              />
              <button
                ref={closeBtnRef}
                type="button"
                onClick={handleCloseModal}
                aria-label={t('site.close')}
                className="w-9 h-9 rounded-sm border border-gold-border/35 bg-surface-elevated text-heading hover:border-gold hover:text-accent flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X size={16} weight="light" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] px-4 py-5 sm:px-8 sm:py-6">
              {loading ? (
                <div className="py-12 text-center text-xs text-text-muted">
                  {t('site.loading')}
                </div>
              ) : alumni ? (
                <AlumniProfileContent alumni={alumni} cohort={cohort} />
              ) : loadError ? (
                <div className="py-10 text-center space-y-3">
                  <h2 className="font-serif text-xl font-semibold text-heading">
                    {t('site.loadErrorTitle')}
                  </h2>
                  <p className="text-xs text-text-muted max-w-md mx-auto">
                    {t('site.loadErrorDesc')}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => fetchProfile(true)}
                      className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
                    >
                      {t('site.retryBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-5 py-2 border border-gold text-heading text-xs font-medium rounded-sm hover:bg-brand-soft transition-colors cursor-pointer"
                    >
                      {t('alumni.backToCohort')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <h2 className="font-serif text-xl font-semibold text-heading">
                    {t('alumni.profileNotFoundTitle')}
                  </h2>
                  <p className="text-xs text-text-muted max-w-md mx-auto">
                    {t('alumni.profileNotFoundDesc')}
                  </p>
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
                  >
                    {t('alumni.backToCohort')}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </AnimatePresence>
    );

    if (typeof document !== 'undefined') {
      return createPortal(modalContent, document.body);
    }
    return modalContent;
  }

  // Direct URL visit: Full-page View
  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 md:px-10 py-6 sm:py-10 space-y-8">
      <SeoHead
        title={fullName}
        descriptionKey="seo.pages.alumniProfile.desc"
        noIndex
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-text-muted flex flex-wrap items-center gap-2">
        <LocLink to="/alumni" className="hover:text-accent transition-colors">
          {t('alumni.breadcrumbDirectory')}
        </LocLink>
        <span aria-hidden="true">/</span>
        {cohort ? (
          <LocLink to={`/alumni/${cohortId}`} className="hover:text-accent transition-colors">
            {t('alumni.cohortWithNumber', { number: cohort.number })} · {pick(cohort.name, lang).text}
          </LocLink>
        ) : (
          <LocLink to={`/alumni/${cohortId}`} className="hover:text-accent transition-colors">
            {t('alumni.backToCohort')}
          </LocLink>
        )}
        {alumni && (
          <>
            <span aria-hidden="true">/</span>
            <span className="text-heading font-medium">{fullName}</span>
          </>
        )}
      </nav>

      <div className="relative bg-surface border border-gold-border/35 rounded-sm shadow-editorial p-5 sm:p-10">
        <CornerBracket position="top-left" />
        <CornerBracket position="top-right" />
        <CornerBracket position="bottom-left" />
        <CornerBracket position="bottom-right" />

        {loading ? (
          <div className="py-16 text-center text-xs text-text-muted">
            {t('site.loading')}
          </div>
        ) : alumni ? (
          <AlumniProfileContent alumni={alumni} cohort={cohort} />
        ) : loadError ? (
          <div className="py-12 text-center space-y-3">
            <h1 className="font-serif text-2xl font-semibold text-heading">
              {t('site.loadErrorTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
              {t('site.loadErrorDesc')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => fetchProfile(true)}
                className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
              >
                {t('site.retryBtn')}
              </button>
              <LocLink
                to={cohortId ? `/alumni/${cohortId}` : '/alumni'}
                className="inline-block px-5 py-2.5 border border-gold text-heading text-xs font-medium rounded-sm hover:bg-brand-soft transition-colors"
              >
                {cohortId ? t('alumni.backToCohort') : t('alumni.backToDirectory')}
              </LocLink>
            </div>
          </div>
        ) : (
          <div className="py-12 text-center space-y-3">
            <h1 className="font-serif text-2xl font-semibold text-heading">
              {t('alumni.profileNotFoundTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
              {t('alumni.profileNotFoundDesc')}
            </p>
            <div className="pt-2">
              <LocLink
                to={cohortId ? `/alumni/${cohortId}` : '/alumni'}
                className="inline-block px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
              >
                {cohortId ? t('alumni.backToCohort') : t('alumni.backToDirectory')}
              </LocLink>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
