/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FilmSlate, MagnifyingGlass, X } from '@phosphor-icons/react';
import { motion, useReducedMotion } from 'motion/react';
import { Alumni, Cohort } from '../../types';
import {
  getCachedAlumniByCohortSync,
  getCachedCohortsSync,
  loadCohortById,
  loadPublishedAlumniByCohort,
} from '../../lib/publicDataService';
import { useLanguage } from '../../context/LanguageContext';
import { pick } from '../../lib/l10n';
import { formatAcademicYear } from '../../lib/format';
import {
  getAlumniDisplayRooms,
  isM3Classroom,
  isM6Classroom,
  sortClassrooms,
} from '../../lib/alumniUtils';
import {
  SectionEyebrow,
  OgeeFrame,
  CornerBracket,
  LotusDivider,
  ManuscriptBorder,
} from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import { LocLink } from '../../components/common/LocLink';
import { OptimizedImage } from '../../components/common/OptimizedImage';
import { LiteYouTubePlayer } from '../../components/common/LiteYouTubePlayer';
import { FallbackLangBadge } from '../../components/common/FallbackLangBadge';
import { CountUpNumber } from '../../components/alumni/CountUpNumber';
import { isValidYouTubeId } from '../../lib/songUtils';

const ALUMNI_BATCH_SIZE = 60;
type CohortLevelFilter = 'all' | 'm3' | 'm6';

export interface AlumniCohortOutletContext {
  cohort: Cohort | null;
  alumniList: Alumni[];
  cohortLoading: boolean;
}

export const AlumniCohort: React.FC = () => {
  const { cohortId = '', alumniId } = useParams<{ cohortId: string; alumniId?: string }>();
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const location = useLocation();
  const prefersReduced = useReducedMotion();

  const cachedCohort = getCachedCohortsSync()?.find((c) => c.id === cohortId) || null;
  const cachedAlumni = getCachedAlumniByCohortSync(cohortId);

  const [cohort, setCohort] = useState<Cohort | null>(cachedCohort);
  const [alumniList, setAlumniList] = useState<Alumni[]>(cachedAlumni || []);
  const [loadingCohort, setLoadingCohort] = useState<boolean>(!cachedCohort);
  const [loadingAlumni, setLoadingAlumni] = useState<boolean>(!cachedAlumni);
  const [cohortLoadError, setCohortLoadError] = useState<boolean>(false);
  const [alumniLoadError, setAlumniLoadError] = useState<boolean>(false);

  const [selectedLevel, setSelectedLevel] = useState<CohortLevelFilter>('all');
  const [selectedRoom, setSelectedRoom] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleCount, setVisibleCount] = useState(ALUMNI_BATCH_SIZE);

  const rosterRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setSelectedLevel('all');
    setSelectedRoom('all');
    setSearchTerm('');
    setVisibleCount(ALUMNI_BATCH_SIZE);
  }, [cohortId]);

  const fetchCohortData = useCallback(
    (forceRefresh = false) => {
      if (!cohortId) return;
      setCohortLoadError(false);
      setAlumniLoadError(false);

      const hasCachedCohort = !forceRefresh && Boolean(getCachedCohortsSync()?.some((c) => c.id === cohortId));
      const hasCachedAlumni = !forceRefresh && Boolean(getCachedAlumniByCohortSync(cohortId));
      setLoadingCohort(!hasCachedCohort);
      setLoadingAlumni(!hasCachedAlumni);

      loadCohortById(
        cohortId,
        (data) => {
          if (!mountedRef.current) return;
          setCohort(data);
          setLoadingCohort(false);
          setCohortLoadError(false);
        },
        forceRefresh
      )
        .catch((err) => {
          console.warn('Could not load cohort:', err);
          if (mountedRef.current && !hasCachedCohort) {
            setCohortLoadError(true);
          }
        })
        .finally(() => {
          if (mountedRef.current) setLoadingCohort(false);
        });

      loadPublishedAlumniByCohort(
        cohortId,
        (list) => {
          if (!mountedRef.current) return;
          setAlumniList(list);
          setLoadingAlumni(false);
          setAlumniLoadError(false);
        },
        forceRefresh
      )
        .catch((err) => {
          console.warn('Could not load alumni list:', err);
          if (mountedRef.current && !hasCachedAlumni) {
            setAlumniLoadError(true);
          }
        })
        .finally(() => {
          if (mountedRef.current) setLoadingAlumni(false);
        });
    },
    [cohortId]
  );

  useEffect(() => {
    fetchCohortData(false);
  }, [fetchCohortData]);

  const rooms = useMemo(() => {
    const base = cohort?.classrooms || [];
    const extras = new Set<string>(base);
    alumniList.forEach((a) => {
      if (a.classroom) extras.add(a.classroom);
      if (a.classroomM3) extras.add(a.classroomM3);
    });
    return sortClassrooms(Array.from(extras));
  }, [cohort, alumniList]);

  const m3Rooms = useMemo(() => rooms.filter(isM3Classroom), [rooms]);
  const m6Rooms = useMemo(() => rooms.filter(isM6Classroom), [rooms]);
  const otherRooms = useMemo(
    () => rooms.filter((r) => !isM3Classroom(r) && !isM6Classroom(r)),
    [rooms]
  );
  const hasBothLevels = m3Rooms.length > 0 && m6Rooms.length > 0;

  const activeLevelRooms = useMemo(() => {
    if (selectedLevel === 'm3') return m3Rooms;
    if (selectedLevel === 'm6') return [...m6Rooms, ...otherRooms];
    return rooms;
  }, [selectedLevel, rooms, m3Rooms, m6Rooms, otherRooms]);

  const roomCounts = useMemo(() => {
    const counts = new Map<string, number>();
    alumniList.forEach((a) => {
      if (a.classroom) {
        counts.set(a.classroom, (counts.get(a.classroom) || 0) + 1);
      }
      if (a.classroomM3 && a.classroomM3 !== a.classroom) {
        counts.set(a.classroomM3, (counts.get(a.classroomM3) || 0) + 1);
      }
    });
    return counts;
  }, [alumniList]);

  const filteredAlumni = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return alumniList.filter((a) => {
      if (selectedLevel === 'm3') {
        const inM3 = isM3Classroom(a.classroomM3 || '') || isM3Classroom(a.classroom);
        if (!inM3) return false;
      } else if (selectedLevel === 'm6') {
        const inM6 = isM6Classroom(a.classroom) || !isM3Classroom(a.classroom);
        if (!inM6) return false;
      }

      if (selectedRoom !== 'all') {
        const matchesRoom = a.classroom === selectedRoom || a.classroomM3 === selectedRoom;
        if (!matchesRoom) return false;
      }

      if (!term) return true;
      const nickStr =
        typeof a.nickname === 'string'
          ? a.nickname
          : `${a.nickname?.th || ''} ${a.nickname?.en || ''}`;
      const haystack = [
        a.prefix?.th || '',
        a.prefix?.en || '',
        a.firstName?.th || '',
        a.firstName?.en || '',
        a.lastName?.th || '',
        a.lastName?.en || '',
        nickStr,
        a.classroom,
        a.classroomM3 || '',
      ]
        .join(' ')
        .toLowerCase();
      return term.split(/\s+/).every((part) => haystack.includes(part));
    });
  }, [alumniList, selectedLevel, selectedRoom, searchTerm]);

  const visibleAlumni = useMemo(
    () => filteredAlumni.slice(0, visibleCount),
    [filteredAlumni, visibleCount]
  );

  const tabOptions = useMemo(
    () => [
      { id: 'all', label: t('alumni.allRoomsTab') },
      ...activeLevelRooms.map((r) => ({ id: r, label: r })),
    ],
    [activeLevelRooms, t]
  );

  const handleRoomTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabOptions.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabOptions.length) % tabOptions.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabOptions.length - 1;
    else return;

    e.preventDefault();
    const target = tabOptions[nextIdx];
    if (target) {
      setSelectedRoom(target.id);
      setVisibleCount(ALUMNI_BATCH_SIZE);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  // Detect if an alumni profile is opened via direct URL (render full page directly via Outlet)
  const routeState = location.state as { fromCohortModal?: boolean } | null;
  const isDirectProfilePage = Boolean(alumniId && !routeState?.fromCohortModal);

  if (isDirectProfilePage) {
    return (
      <Outlet
        context={{ cohort, alumniList, cohortLoading: loadingCohort } satisfies AlumniCohortOutletContext}
      />
    );
  }

  if (!loadingCohort && !cohort) {
    if (cohortLoadError) {
      return (
        <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
          <SeoHead
            titleKey="site.loadErrorTitle"
            descriptionKey="site.loadErrorDesc"
            noIndex
          />
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-heading">
            {t('site.loadErrorTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
            {t('site.loadErrorDesc')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fetchCohortData(true)}
              className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              {t('site.retryBtn')}
            </button>
            <LocLink
              to="/alumni"
              className="inline-block px-5 py-2.5 border border-gold text-heading text-xs font-medium rounded-sm hover:bg-brand-soft transition-colors"
            >
              {t('alumni.backToDirectory')}
            </LocLink>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-[900px] mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
        <SeoHead
          titleKey="seo.pages.alumniCohort.title"
          descriptionKey="seo.pages.alumniCohort.desc"
          noIndex
        />
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-heading">
          {t('alumni.cohortNotFoundTitle')}
        </h1>
        <p className="text-xs sm:text-sm text-text-muted">{t('alumni.cohortNotFoundDesc')}</p>
        <div className="pt-2">
          <LocLink
            to="/alumni"
            className="inline-block px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
          >
            {t('alumni.backToDirectory')}
          </LocLink>
        </div>
      </div>
    );
  }

  const cohortName = cohort ? pick(cohort.name, lang) : { text: '', isFallback: false };
  const cohortMotto = cohort ? pick(cohort.motto, lang) : { text: '', isFallback: false };
  const cohortVideoTitle = cohort?.videoTitle
    ? pick(cohort.videoTitle, lang)
    : { text: '', isFallback: false };
  const cohortYoutubeId =
    cohort && isValidYouTubeId(cohort.youtubeId) ? cohort.youtubeId.trim() : null;
  const gradYearDisplay = cohort ? formatAcademicYear(cohort.graduationYearTH, lang) : '';
  const adminMemberCount =
    typeof cohort?.memberCount === 'number' && cohort.memberCount > 0
      ? cohort.memberCount
      : null;

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 md:px-12 py-6 sm:py-10 space-y-8 sm:space-y-10">
      <SeoHead
        title={
          cohort
            ? `${t('alumni.cohortWithNumber', { number: cohort.number })} · ${cohortName.text}`
            : t('seo.pages.alumniCohort.title')
        }
        descriptionKey="seo.pages.alumniCohort.desc"
        noIndex
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-text-muted flex items-center gap-2">
        <LocLink to="/alumni" className="hover:text-accent transition-colors">
          {t('alumni.breadcrumbDirectory')}
        </LocLink>
        <span aria-hidden="true">/</span>
        <span className="text-heading font-medium">
          {cohort ? t('alumni.cohortWithNumber', { number: cohort.number }) : '...'}
        </span>
      </nav>

      {/* Cohort Header */}
      {loadingCohort && !cohort ? (
        <div className="animate-pulse space-y-3 border-b border-gold-border/30 pb-6">
          <div className="h-5 w-40 bg-bg-alt rounded" />
          <div className="h-10 w-80 bg-bg-alt rounded" />
        </div>
      ) : (
        cohort && (
          <header className="border-b border-gold-border/30 pb-6 sm:pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <SectionEyebrow
                enText={t('alumni.cohortLabel')}
                thText={t('alumni.graduatedYearPrefix', { year: gradYearDisplay })}
              />
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-serif text-4xl sm:text-5xl font-bold gold-foil-text tabular-numbers">
                  {t('alumni.cohortWithNumber', { number: cohort.number })}
                </span>
                <span aria-hidden="true" className="text-gold-text/50 font-serif text-2xl">
                  ·
                </span>
                <h1 className="font-serif text-2xl sm:text-4xl font-semibold text-heading">
                  {cohortName.text}
                </h1>
              </div>

              {cohortMotto.text && (
                <p className="text-xs sm:text-sm text-text-muted italic font-serif">
                  “{cohortMotto.text}”
                </p>
              )}

              <LotusDivider className="my-4 !mx-0 max-w-xs" />

              <p className="text-xs text-text-muted">
                {adminMemberCount !== null ? (
                  <>
                    <strong className="font-serif text-base text-heading">
                      <CountUpNumber value={adminMemberCount} lang={lang} />
                    </strong>{' '}
                    {t('alumni.membersCountLabel', { count: adminMemberCount }).replace(/[\d,]+\s*/, '')}
                  </>
                ) : (
                  <span className="italic">{t('alumni.noMemberCountData')}</span>
                )}
              </p>
            </div>

            {cohort.cover?.url && (
              <div className="w-full lg:w-80 aspect-[16/9] rounded-sm overflow-hidden border border-gold-border/30 bg-bg-alt shrink-0 shadow-editorial-sm">
                <OptimizedImage
                  asset={cohort.cover}
                  alt={cohortName.text}
                  targetWidth={720}
                  priority
                  className="w-full h-full object-cover"
                  fallback={<div className="w-full h-full bg-bg-alt" />}
                />
              </div>
            )}
          </header>
        )
      )}

      {/* Cohort Video Section (YouTube) */}
      {cohort && cohortYoutubeId && (
        <section aria-labelledby="cohort-video-heading" className="space-y-3">
          <ManuscriptBorder className="p-4 sm:p-6 md:p-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-gold-border/20 pb-3.5">
              <div className="space-y-1.5">
                <SectionEyebrow
                  enText={t('alumni.videoSectionEyebrow')}
                  thText={t('alumni.videoSectionEyebrowTh')}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <FilmSlate size={20} weight="light" className="text-gold-text shrink-0" />
                  <h2
                    id="cohort-video-heading"
                    className="font-serif text-lg sm:text-xl font-semibold text-heading"
                  >
                    {cohortVideoTitle.text ||
                      t('alumni.videoSectionTitleDefault', { number: cohort.number })}
                  </h2>
                  <FallbackLangBadge
                    show={Boolean(cohortVideoTitle.text && cohortVideoTitle.isFallback)}
                  />
                </div>
              </div>
              <p className="text-xs text-text-muted">
                {t('alumni.videoSectionSubtitle', { number: cohort.number })}
              </p>
            </div>

            <div className="max-w-4xl mx-auto">
              <LiteYouTubePlayer
                youtubeId={cohortYoutubeId}
                title={
                  cohortVideoTitle.text ||
                  t('alumni.videoSectionTitleDefault', { number: cohort.number })
                }
                playAriaLabel={t('alumni.playVideoAria', { number: cohort.number })}
                openOnYoutubeLabel={t('alumni.openOnYoutube')}
              />
            </div>
          </ManuscriptBorder>
        </section>
      )}

      {/* Classroom Summary Blocks */}
      {rooms.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading">
            {t('alumni.roomsHeading')}
          </h2>

          {hasBothLevels ? (
            <div className="space-y-4">
              {m3Rooms.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gold-text">
                    {t('alumni.roomsM3Label')}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {m3Rooms.map((room) => {
                      const count = roomCounts.get(room) || 0;
                      const isSelected = selectedRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => {
                            setSelectedLevel('all');
                            setSelectedRoom(room);
                            setVisibleCount(ALUMNI_BATCH_SIZE);
                            rosterRef.current?.scrollIntoView({
                              behavior: prefersReduced ? 'auto' : 'smooth',
                            });
                          }}
                          className={`p-3.5 text-left rounded-sm border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-brand-soft/60 border-gold shadow-editorial-sm'
                              : 'bg-surface border-gold-border/25 hover:border-gold'
                          }`}
                        >
                          <div className="font-serif text-base font-semibold text-heading">
                            {room}
                          </div>
                          <div className="text-xs text-text-muted mt-0.5 tabular-numbers">
                            {t('alumni.membersCountLabel', { count })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {m6Rooms.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gold-text">
                    {t('alumni.roomsM6Label')}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {m6Rooms.map((room) => {
                      const count = roomCounts.get(room) || 0;
                      const isSelected = selectedRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => {
                            setSelectedLevel('all');
                            setSelectedRoom(room);
                            setVisibleCount(ALUMNI_BATCH_SIZE);
                            rosterRef.current?.scrollIntoView({
                              behavior: prefersReduced ? 'auto' : 'smooth',
                            });
                          }}
                          className={`p-3.5 text-left rounded-sm border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-brand-soft/60 border-gold shadow-editorial-sm'
                              : 'bg-surface border-gold-border/25 hover:border-gold'
                          }`}
                        >
                          <div className="font-serif text-base font-semibold text-heading">
                            {room}
                          </div>
                          <div className="text-xs text-text-muted mt-0.5 tabular-numbers">
                            {t('alumni.membersCountLabel', { count })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {otherRooms.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gold-text">
                    {t('alumni.roomsOtherLabel')}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {otherRooms.map((room) => {
                      const count = roomCounts.get(room) || 0;
                      const isSelected = selectedRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => {
                            setSelectedLevel('all');
                            setSelectedRoom(room);
                            setVisibleCount(ALUMNI_BATCH_SIZE);
                            rosterRef.current?.scrollIntoView({
                              behavior: prefersReduced ? 'auto' : 'smooth',
                            });
                          }}
                          className={`p-3.5 text-left rounded-sm border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-brand-soft/60 border-gold shadow-editorial-sm'
                              : 'bg-surface border-gold-border/25 hover:border-gold'
                          }`}
                        >
                          <div className="font-serif text-base font-semibold text-heading">
                            {room}
                          </div>
                          <div className="text-xs text-text-muted mt-0.5 tabular-numbers">
                            {t('alumni.membersCountLabel', { count })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {rooms.map((room) => {
                const count = roomCounts.get(room) || 0;
                const isSelected = selectedRoom === room;
                return (
                  <button
                    key={room}
                    type="button"
                    onClick={() => {
                      setSelectedLevel('all');
                      setSelectedRoom(room);
                      setVisibleCount(ALUMNI_BATCH_SIZE);
                      rosterRef.current?.scrollIntoView({
                        behavior: prefersReduced ? 'auto' : 'smooth',
                      });
                    }}
                    className={`p-3.5 text-left rounded-sm border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-brand-soft/60 border-gold shadow-editorial-sm'
                        : 'bg-surface border-gold-border/25 hover:border-gold'
                    }`}
                  >
                    <div className="font-serif text-base font-semibold text-heading">{room}</div>
                    <div className="text-xs text-text-muted mt-0.5 tabular-numbers">
                      {t('alumni.membersCountLabel', { count })}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Alumni Roster Section */}
      <section ref={rosterRef} className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-gold-border/20 pb-3">
          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-heading">
                {t('alumni.directoryHeading')}
              </h2>

              {hasBothLevels && (
                <div className="inline-flex items-center rounded-sm border border-gold-border/35 bg-surface-elevated p-0.5 text-[11px] font-medium">
                  {(
                    [
                      { id: 'all', label: t('alumni.levelAllTab') },
                      { id: 'm3', label: t('alumni.levelM3Tab') },
                      { id: 'm6', label: t('alumni.levelM6Tab') },
                    ] as const
                  ).map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => {
                        setSelectedLevel(lvl.id);
                        setSelectedRoom('all');
                        setVisibleCount(ALUMNI_BATCH_SIZE);
                      }}
                      className={`px-2.5 py-1 rounded-sm transition-colors cursor-pointer ${
                        selectedLevel === lvl.id
                          ? 'bg-brand text-brand-contrast'
                          : 'text-text-muted hover:text-heading'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Classroom Tabs with role="tablist" & Arrow key navigation */}
            <div
              role="tablist"
              aria-label={t('alumni.roomsHeading')}
              className="flex items-center gap-5 overflow-x-auto pb-1 scrollbar-none text-xs font-medium"
            >
              {tabOptions.map((tab, idx) => {
                const active = selectedRoom === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => {
                      setSelectedRoom(tab.id);
                      setVisibleCount(ALUMNI_BATCH_SIZE);
                    }}
                    onKeyDown={(e) => handleRoomTabKeyDown(e, idx)}
                    className={`pb-2 whitespace-nowrap transition-colors relative cursor-pointer ${
                      active ? 'text-accent font-semibold' : 'text-text-muted hover:text-heading'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {active && (
                      <motion.div
                        layoutId={prefersReduced ? undefined : 'cohort-room-underline'}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Name Input */}
          <div className="w-full md:w-72 h-9 px-3 rounded-sm border border-gold-border/40 bg-surface flex items-center gap-2 focus-within:border-gold transition-colors shrink-0">
            <MagnifyingGlass className="w-4 h-4 text-gold-text shrink-0" weight="light" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setVisibleCount(ALUMNI_BATCH_SIZE);
              }}
              placeholder={t('alumni.memberSearchPlaceholder')}
              aria-label={t('alumni.memberSearchAria')}
              className="flex-1 min-w-0 bg-transparent text-xs text-heading placeholder:text-text-muted/70 focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label={t('search.clearAria')}
                className="text-text-muted hover:text-heading cursor-pointer"
              >
                <X size={14} weight="light" />
              </button>
            )}
          </div>
        </div>

        {/* Alumni Cards Grid */}
        {loadingAlumni && alumniList.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <div
                key={i}
                className="animate-pulse p-4 border border-gold-border/20 rounded-sm bg-surface space-y-3"
              >
                <div className="aspect-[3/4] rounded-t-[44%] bg-bg-alt" />
                <div className="h-4 bg-bg-alt rounded w-3/4 mx-auto" />
                <div className="h-3 bg-bg-alt rounded w-1/2 mx-auto" />
              </div>
            ))}
          </div>
        ) : visibleAlumni.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {visibleAlumni.map((member, idx) => {
                const prefixRes = pick(member.prefix, lang);
                const firstRes = pick(member.firstName, lang);
                const lastRes = pick(member.lastName, lang);
                const nickRes = pick(member.nickname, lang);
                const displayName =
                  lang === 'th'
                    ? `${prefixRes.text}${firstRes.text} ${lastRes.text}`.trim()
                    : `${prefixRes.text} ${firstRes.text} ${lastRes.text}`.trim();

                const primaryAsset = member.photoNow?.url ? member.photoNow : member.photoThen;
                const hasDualHover = Boolean(member.photoNow?.url && member.photoThen?.url);

                return (
                  <LocLink
                    key={member.id}
                    to={`/alumni/${cohortId}/${member.id}`}
                    state={{ fromCohortModal: true }}
                    className="group relative bg-surface border border-gold-border/20 p-3 sm:p-4 rounded-sm shadow-editorial transition-all duration-300 hover:border-gold text-center flex flex-col justify-between"
                  >
                    <CornerBracket position="top-left" />
                    <CornerBracket position="top-right" />
                    <CornerBracket position="bottom-left" />
                    <CornerBracket position="bottom-right" />

                    <div>
                      <OgeeFrame aspectClassName="aspect-[3/4]" className="mb-3 sm:mb-4">
                        {primaryAsset ? (
                          <div className="w-full h-full relative">
                            {hasDualHover && member.photoThen && (
                              <OptimizedImage
                                asset={member.photoThen}
                                alt={`${displayName} — ${t('alumni.thenLabel')}`}
                                targetWidth={420}
                                className="hidden [@media(hover:hover)]:block absolute inset-0 w-full h-full object-cover object-top"
                              />
                            )}
                            <OptimizedImage
                              asset={primaryAsset}
                              alt={displayName}
                              targetWidth={420}
                              priority={idx < 4}
                              className={`relative z-10 w-full h-full object-cover object-top transition-opacity duration-500 ease-out ${
                                hasDualHover
                                  ? '[@media(hover:hover)]:group-hover:opacity-0'
                                  : ''
                              }`}
                              fallback={<div className="w-full h-full bg-bg-alt" />}
                            />
                          </div>
                        ) : (
                          <div className="w-full h-full bg-bg-alt" />
                        )}
                      </OgeeFrame>

                      <h3 className="font-serif text-sm sm:text-base font-semibold text-heading group-hover:text-accent transition-colors leading-snug">
                        {displayName}
                      </h3>

                      {nickRes.text && (
                        <p className="text-xs text-gold-text font-medium mt-0.5">
                          ({nickRes.text})
                        </p>
                      )}
                    </div>

                    <p className="text-[11px] text-text-muted mt-2.5 pt-2 border-t border-gold-border/15">
                      {getAlumniDisplayRooms(member).join(' · ')}
                    </p>
                  </LocLink>
                );
              })}
            </div>

            {filteredAlumni.length > visibleCount && (
              <div className="text-center pt-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + ALUMNI_BATCH_SIZE)}
                  className="px-7 py-2.5 border border-gold text-xs font-medium text-heading hover:bg-brand hover:text-brand-contrast transition-colors rounded-sm cursor-pointer"
                >
                  {t('alumni.loadMore', { remaining: filteredAlumni.length - visibleCount })}
                </button>
              </div>
            )}
          </>
        ) : alumniLoadError && alumniList.length === 0 ? (
          <div className="p-12 text-center border border-gold-border/30 rounded-sm bg-surface space-y-3">
            <p className="font-serif text-lg text-heading">{t('site.loadErrorTitle')}</p>
            <p className="text-xs text-text-muted max-w-md mx-auto">{t('site.loadErrorDesc')}</p>
            <button
              type="button"
              onClick={() => fetchCohortData(true)}
              className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              {t('site.retryBtn')}
            </button>
          </div>
        ) : (
          <div className="p-12 text-center border border-dashed border-gold-border/35 rounded-sm bg-surface/60 space-y-3">
            <p className="font-serif text-lg text-heading">{t('alumni.emptyMembersTitle')}</p>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              {t('alumni.emptyMembersDesc')}
            </p>
            <div className="pt-2">
              <LocLink
                to="/alumni/submit"
                className="inline-block px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
              >
                {t('alumni.submitSelfCta')}
              </LocLink>
            </div>
          </div>
        )}
      </section>

      {/* Nested Modal Route Outlet */}
      <Outlet
        context={{ cohort, alumniList, cohortLoading: loadingCohort } satisfies AlumniCohortOutletContext}
      />
    </div>
  );
};
