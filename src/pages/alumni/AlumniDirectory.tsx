/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FilmSlate, MagnifyingGlass, X } from '@phosphor-icons/react';
import { motion, useReducedMotion } from 'motion/react';
import { Cohort } from '../../types';
import { getCachedCohortsSync, loadPublishedCohorts } from '../../lib/publicDataService';
import { useLanguage } from '../../context/LanguageContext';
import { pick } from '../../lib/l10n';
import { formatAcademicYear } from '../../lib/format';
import {
  SectionEyebrow,
  LotusDivider,
  ManuscriptBorder,
  OgeeArchWatermark,
} from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import { LocLink } from '../../components/common/LocLink';
import { OptimizedImage } from '../../components/common/OptimizedImage';
import { FallbackLangBadge } from '../../components/common/FallbackLangBadge';
import { CountUpNumber } from '../../components/alumni/CountUpNumber';
import { isValidYouTubeId } from '../../lib/songUtils';

interface YearBucket {
  id: string;
  label: string;
  minTH: number;
  maxTH: number;
}

export const AlumniDirectory: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const prefersReduced = useReducedMotion();

  const initialCached = getCachedCohortsSync();
  const [cohorts, setCohorts] = useState<Cohort[]>(() => initialCached || []);
  const [loading, setLoading] = useState<boolean>(() => !initialCached);
  const [loadError, setLoadError] = useState<boolean>(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedBucket, setSelectedBucket] = useState<string>('all');

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchCohorts = useCallback((forceRefresh = false) => {
    setLoadError(false);
    if (!getCachedCohortsSync() || forceRefresh) {
      setLoading(true);
    }
    loadPublishedCohorts((items) => {
      if (!mountedRef.current) return;
      setCohorts(items);
      setLoading(false);
      setLoadError(false);
    }, forceRefresh)
      .catch((err) => {
        console.warn('Could not load published cohorts:', err);
        if (mountedRef.current && !getCachedCohortsSync()) {
          setLoadError(true);
        }
      })
      .finally(() => {
        if (mountedRef.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchCohorts(false);
  }, [fetchCohorts]);

  // Build dynamic 4-year range jump buttons from available graduation years
  const yearBuckets = useMemo<YearBucket[]>(() => {
    if (cohorts.length <= 1) return [];
    const years = cohorts
      .map((c) => parseInt(c.graduationYearTH, 10))
      .filter((y) => !isNaN(y));
    if (years.length === 0) return [];

    const maxYear = Math.max(...years);
    const minYear = Math.min(...years);
    if (maxYear - minYear < 2) return [];

    const buckets: YearBucket[] = [];
    for (let high = maxYear; high >= minYear; high -= 4) {
      const low = Math.max(minYear, high - 3);
      const countInBucket = cohorts.filter((c) => {
        const y = parseInt(c.graduationYearTH, 10);
        return !isNaN(y) && y >= low && y <= high;
      }).length;
      if (countInBucket > 0) {
        const lowLabel = formatAcademicYear(String(low), lang);
        const highLabel = formatAcademicYear(String(high), lang);
        buckets.push({
          id: `${low}-${high}`,
          label: low === high ? highLabel : `${lowLabel}–${highLabel}`,
          minTH: low,
          maxTH: high,
        });
      }
    }
    return buckets.length > 1 ? buckets : [];
  }, [cohorts, lang]);

  const filteredCohorts = useMemo(() => {
    return cohorts.filter((c) => {
      if (selectedBucket !== 'all') {
        const bucket = yearBuckets.find((b) => b.id === selectedBucket);
        const y = parseInt(c.graduationYearTH, 10);
        if (bucket && (isNaN(y) || y < bucket.minTH || y > bucket.maxTH)) {
          return false;
        }
      }

      if (!debouncedSearch) return true;
      const yearAD = formatAcademicYear(c.graduationYearTH, 'en');
      const haystack = [
        String(c.number),
        t('alumni.cohortWithNumber', { number: c.number, lng: 'th' }),
        t('alumni.cohortWithNumber', { number: c.number, lng: 'en' }),
        c.name.th,
        c.name.en || '',
        c.graduationYearTH,
        yearAD,
      ]
        .join(' ')
        .toLowerCase();

      return debouncedSearch.split(/\s+/).every((term) => haystack.includes(term));
    });
  }, [cohorts, debouncedSearch, selectedBucket, yearBuckets]);

  const hasActiveFilter = Boolean(debouncedSearch || selectedBucket !== 'all');
  const featuredCohort = !hasActiveFilter && filteredCohorts.length > 0 ? filteredCohorts[0] : null;
  const gridCohorts = featuredCohort ? filteredCohorts.slice(1) : filteredCohorts;

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 md:px-12 py-6 sm:py-10 space-y-8 sm:space-y-10">
      <SeoHead titleKey="seo.pages.alumni.title" descriptionKey="seo.pages.alumni.desc" />

      {/* Header */}
      <header className="border-b border-gold-border/30 pb-6 sm:pb-8 flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="max-w-2xl space-y-2">
          <SectionEyebrow enText={t('alumni.eyebrowEn')} thText={t('alumni.eyebrowTh')} />
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading mt-2">
            {t('alumni.title')}
          </h1>
          <LotusDivider className="my-4 !mx-0 max-w-xs" />
          <p className="text-xs sm:text-sm text-text-muted leading-relaxed line-clamp-2">
            {t('alumni.intro')}
          </p>
        </div>

        <LocLink
          to="/alumni/submit"
          className="self-start md:self-auto px-5 py-2.5 border border-gold text-xs font-medium text-heading hover:bg-brand hover:text-brand-contrast hover:border-brand transition-colors rounded-sm whitespace-nowrap shrink-0"
        >
          {t('alumni.submitCta')}
        </LocLink>
      </header>

      {/* Search & Year-Range Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Year-Range Jump Buttons (interactive controls, no static pills) */}
        <div className="flex flex-wrap items-center gap-2">
          {yearBuckets.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setSelectedBucket('all')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-sm border transition-colors cursor-pointer ${
                  selectedBucket === 'all'
                    ? 'bg-brand text-brand-contrast border-gold shadow-editorial-sm'
                    : 'bg-surface text-heading border-gold-border/35 hover:border-gold hover:bg-brand-soft/60'
                }`}
              >
                {t('alumni.allYears')}
              </button>
              {yearBuckets.map((bucket) => {
                const active = selectedBucket === bucket.id;
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    onClick={() => setSelectedBucket(bucket.id)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-sm border transition-colors cursor-pointer tabular-numbers ${
                      active
                        ? 'bg-brand text-brand-contrast border-gold shadow-editorial-sm'
                        : 'bg-surface text-heading border-gold-border/35 hover:border-gold hover:bg-brand-soft/60'
                    }`}
                  >
                    {bucket.label}
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* Live Search Box (300ms debounced) */}
        <div className="w-full md:w-80 h-10 px-3 rounded-sm border border-gold-border/40 bg-surface flex items-center gap-2 focus-within:border-gold transition-colors">
          <MagnifyingGlass className="w-4 h-4 text-gold-text shrink-0" weight="light" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('alumni.searchPlaceholder')}
            aria-label={t('alumni.searchAria')}
            className="flex-1 min-w-0 bg-transparent text-xs text-heading placeholder:text-text-muted/70 focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
              }}
              aria-label={t('search.clearAria')}
              className="text-text-muted hover:text-heading transition-colors cursor-pointer"
            >
              <X size={14} weight="light" />
            </button>
          )}
        </div>
      </div>

      {/* Content Grid / Skeleton / Empty */}
      {loading && cohorts.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
          <div className="lg:col-span-2 animate-pulse p-6 border border-gold-border/20 rounded-sm bg-surface h-64" />
          <div className="animate-pulse p-6 border border-gold-border/20 rounded-sm bg-surface h-64" />
          <div className="animate-pulse p-6 border border-gold-border/20 rounded-sm bg-surface h-56" />
          <div className="animate-pulse p-6 border border-gold-border/20 rounded-sm bg-surface h-56" />
          <div className="animate-pulse p-6 border border-gold-border/20 rounded-sm bg-surface h-56" />
        </div>
      ) : filteredCohorts.length > 0 ? (
        <div className="space-y-6 sm:space-y-8">
          {/* Asymmetric Editorial Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
            {/* Hero / Latest Cohort (2-column span on lg) */}
            {featuredCohort && (() => {
              const nameRes = pick(featuredCohort.name, lang);
              const mottoRes = pick(featuredCohort.motto, lang);
              const gradDisplay = formatAcademicYear(featuredCohort.graduationYearTH, lang);
              return (
                <motion.div
                  key={featuredCohort.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="md:col-span-2"
                >
                  <LocLink to={`/alumni/${featuredCohort.id}`} className="block h-full">
                    <ManuscriptBorder className="h-full overflow-hidden">
                      {/* Faint Cover Backdrop */}
                      {featuredCohort.cover?.url && (
                        <div className="absolute inset-0 pointer-events-none opacity-[0.09] group-hover:opacity-[0.16] transition-opacity duration-500">
                          <OptimizedImage
                            asset={featuredCohort.cover}
                            alt=""
                            targetWidth={1000}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      {/* Right Corner Ogee Arch Watermark */}
                      <OgeeArchWatermark className="absolute -right-3 -bottom-4 w-36 h-44 opacity-[0.14] group-hover:opacity-[0.22] transition-opacity duration-500" />

                      <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 h-full">
                        <div className="space-y-3 max-w-xl">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-gold-text font-semibold">
                            <span>{t('alumni.latestCohortBadge')}</span>
                            <span aria-hidden="true" className="opacity-45">·</span>
                            <span>{t('alumni.graduatedYearPrefix', { year: gradDisplay })}</span>
                            <FallbackLangBadge show={nameRes.isFallback} />
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="font-serif text-4xl sm:text-5xl font-bold gold-foil-text tabular-numbers">
                              {t('alumni.cohortWithNumber', { number: featuredCohort.number })}
                            </span>
                            <span aria-hidden="true" className="text-gold-text/50 font-serif text-2xl">
                              ·
                            </span>
                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-heading group-hover:text-accent transition-colors">
                              {nameRes.text}
                            </h2>
                          </div>

                          {mottoRes.text && (
                            <p className="text-xs sm:text-sm text-text-muted italic font-serif">
                              “{mottoRes.text}”
                            </p>
                          )}

                          <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                            {typeof featuredCohort.memberCount === 'number' && featuredCohort.memberCount > 0 ? (
                              <span>
                                <strong className="font-serif text-base text-heading">
                                  <CountUpNumber value={featuredCohort.memberCount} lang={lang} />
                                </strong>{' '}
                                {t('alumni.membersCountLabel', { count: featuredCohort.memberCount }).replace(/[\d,]+\s*/, '')}
                              </span>
                            ) : (
                              <span className="italic">{t('alumni.noMemberCountData')}</span>
                            )}
                            <span aria-hidden="true" className="opacity-40">·</span>
                            <span>{featuredCohort.classrooms.join(' · ')}</span>
                            {isValidYouTubeId(featuredCohort.youtubeId) && (
                              <>
                                <span aria-hidden="true" className="opacity-40">·</span>
                                <span className="inline-flex items-center gap-1 text-gold-text font-medium">
                                  <FilmSlate size={14} weight="light" />
                                  <span>{t('alumni.hasVideoBadge')}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {featuredCohort.cover?.url && (
                          <div className="w-full sm:w-48 md:w-56 aspect-[16/10] sm:aspect-[4/3] shrink-0 rounded-sm overflow-hidden border border-gold-border/30 bg-bg-alt">
                            <OptimizedImage
                              asset={featuredCohort.cover}
                              alt={`${t('alumni.cohortWithNumber', { number: featuredCohort.number })} ${nameRes.text}`}
                              targetWidth={640}
                              priority
                              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                              fallback={<div className="w-full h-full bg-bg-alt" />}
                            />
                          </div>
                        )}
                      </div>
                    </ManuscriptBorder>
                  </LocLink>
                </motion.div>
              );
            })()}

            {/* Remaining Cohort Cards */}
            {gridCohorts.map((cohort, idx) => {
              const nameRes = pick(cohort.name, lang);
              const mottoRes = pick(cohort.motto, lang);
              const gradDisplay = formatAcademicYear(cohort.graduationYearTH, lang);
              // Give alternating editorial vertical rhythm on desktop
              const isTall = idx % 3 === 0;

              return (
                <motion.div
                  key={cohort.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.4,
                    delay: prefersReduced ? 0 : Math.min(idx * 0.05, 0.25),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <LocLink to={`/alumni/${cohort.id}`} className="block h-full">
                    <ManuscriptBorder
                      className={`h-full overflow-hidden flex flex-col justify-between p-5 sm:p-6 ${
                        isTall ? 'min-h-[250px]' : 'min-h-[225px]'
                      }`}
                    >
                      {/* Faint Cover Backdrop */}
                      {cohort.cover?.url && (
                        <div className="absolute inset-0 pointer-events-none opacity-[0.07] group-hover:opacity-[0.14] transition-opacity duration-500">
                          <OptimizedImage
                            asset={cohort.cover}
                            alt=""
                            targetWidth={640}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      {/* Right Corner Ogee Arch Watermark */}
                      <OgeeArchWatermark className="absolute -right-4 -bottom-4 w-28 h-36 opacity-[0.13] group-hover:opacity-[0.22] transition-opacity duration-500" />

                      <div className="relative z-10 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif text-3xl sm:text-4xl font-bold gold-foil-text tabular-numbers">
                            {t('alumni.cohortWithNumber', { number: cohort.number })}
                          </span>
                          <FallbackLangBadge show={nameRes.isFallback} />
                        </div>

                        <h2 className="font-serif text-xl font-semibold text-heading group-hover:text-accent transition-colors leading-snug">
                          {nameRes.text}
                        </h2>

                        <p className="text-xs text-gold-text font-medium">
                          {t('alumni.graduatedYearPrefix', { year: gradDisplay })}
                        </p>

                        {mottoRes.text && (
                          <p className="text-xs text-text-muted italic line-clamp-2 pt-1">
                            “{mottoRes.text}”
                          </p>
                        )}
                      </div>

                      <div className="relative z-10 pt-4 mt-4 border-t border-gold-border/15 flex items-center justify-between gap-2 text-xs text-text-muted">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          {typeof cohort.memberCount === 'number' && cohort.memberCount > 0 ? (
                            <span>
                              <strong className="font-serif text-sm text-heading">
                                <CountUpNumber value={cohort.memberCount} lang={lang} />
                              </strong>{' '}
                              {t('alumni.membersCountLabel', { count: cohort.memberCount }).replace(/[\d,]+\s*/, '')}
                            </span>
                          ) : (
                            <span className="italic">{t('alumni.noMemberCountData')}</span>
                          )}
                          {isValidYouTubeId(cohort.youtubeId) && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-gold-text font-medium">
                              <FilmSlate size={13} weight="light" />
                              <span>{t('alumni.hasVideoBadge')}</span>
                            </span>
                          )}
                        </div>
                        <span className="text-gold-text group-hover:translate-x-1 transition-transform shrink-0">
                          {t('site.readMore')}
                        </span>
                      </div>
                    </ManuscriptBorder>
                  </LocLink>
                </motion.div>
              );
            })}
          </div>
        </div>
      ) : loadError && cohorts.length === 0 ? (
        <div className="p-12 text-center border border-gold-border/30 rounded-sm bg-surface space-y-3">
          <p className="font-serif text-lg text-heading">{t('site.loadErrorTitle')}</p>
          <p className="text-xs text-text-muted max-w-md mx-auto">{t('site.loadErrorDesc')}</p>
          <button
            type="button"
            onClick={() => fetchCohorts(true)}
            className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
          >
            {t('site.retryBtn')}
          </button>
        </div>
      ) : (
        <div className="p-12 sm:p-16 text-center border border-dashed border-gold-border/35 rounded-sm bg-surface/60 space-y-4">
          <p className="font-serif text-lg sm:text-xl text-heading">
            {t('alumni.emptyTitle')}
          </p>
          <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
            {t('alumni.emptyDesc')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setSelectedBucket('all');
                }}
                className="px-5 py-2 border border-gold text-xs font-medium text-heading hover:bg-brand hover:text-brand-contrast transition-colors rounded-sm"
              >
                {t('alumni.clearFilter')}
              </button>
            )}
            <LocLink
              to="/alumni/submit"
              className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
            >
              {t('alumni.submitSelfCta')}
            </LocLink>
          </div>
        </div>
      )}
    </div>
  );
};
