/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence } from 'motion/react';
import { UserCircle } from '@phosphor-icons/react';
import { PersonItem, PersonProfile } from '../../types';
import {
  SectionEyebrow,
  CornerBracket,
  LotusDivider,
} from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import { useLanguage } from '../../context/LanguageContext';
import { formatAcademicYear } from '../../lib/format';
import {
  getCachedPeopleSync,
  getCachedPersonProfileSync,
  loadPeopleList,
  loadPersonProfile,
  prefetchPersonProfile,
} from '../../lib/publicDataService';
import { pickL10n } from '../../lib/l10n';
import { FallbackLangBadge } from '../../components/common/FallbackLangBadge';
import { filterHallPresidents } from '../../lib/personRoles';
import { resolveAdvisorType } from '../../lib/personProfileUtils';
import { OptimizedImage } from '../../components/common/OptimizedImage';
import {
  PersonDrawerNeighbor,
  PersonProfileDrawer,
} from '../../components/common/PersonProfileDrawer';

type ArchiveGroupFilter = 'all' | 'board' | 'advisor';

export const AboutHall: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const initialPeople = getCachedPeopleSync();
  const [allPeople, setAllPeople] = useState<PersonItem[]>(initialPeople || []);
  const [loading, setLoading] = useState(!initialPeople);
  const [loadError, setLoadError] = useState(false);

  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('all');
  const [archiveGroupFilter, setArchiveGroupFilter] = useState<ArchiveGroupFilter>('all');

  // Advisor profile drawer state for archived advisors
  const [activeAdvisorId, setActiveAdvisorId] = useState<string | null>(null);
  const [activeProfile, setActiveProfile] = useState<PersonProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchHallPeople = useCallback((forceRefresh = false) => {
    setLoadError(false);
    if (!getCachedPeopleSync() || forceRefresh) {
      setLoading(true);
    }
    loadPeopleList((list) => {
      if (!mountedRef.current) return;
      setAllPeople(list);
      setLoading(false);
      setLoadError(false);
    }, forceRefresh)
      .catch((err) => {
        console.warn('Could not load hall directory:', err);
        if (mountedRef.current && !getCachedPeopleSync()) {
          setLoadError(true);
        }
      })
      .finally(() => {
        if (mountedRef.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchHallPeople(false);
  }, [fetchHallPeople]);

  useEffect(() => {
    if (!activeAdvisorId) {
      setActiveProfile(null);
      setProfileLoading(false);
      return;
    }

    let active = true;
    const cached = getCachedPersonProfileSync(activeAdvisorId);
    if (cached !== undefined) {
      setActiveProfile(cached);
      setProfileLoading(false);
    } else {
      setActiveProfile(null);
      setProfileLoading(true);
    }

    loadPersonProfile(activeAdvisorId, (data) => {
      if (!active) return;
      setActiveProfile(data);
      setProfileLoading(false);
    })
      .catch((err) => {
        console.warn('Could not load archived advisor profile:', err);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeAdvisorId]);

  const presidents = useMemo(() => filterHallPresidents(allPeople), [allPeople]);

  const archivedPersonnel = useMemo(() => {
    return allPeople
      .filter((p) => Boolean(p.archived) && (p.role === 'board' || p.role === 'advisor'))
      .sort((a, b) => {
        const yearDiff = (b.yearTH || '').localeCompare(a.yearTH || '');
        if (yearDiff !== 0) return yearDiff;
        return (a.order || 999) - (b.order || 999);
      });
  }, [allPeople]);

  const archiveYears = useMemo(() => {
    const years = new Set<string>();
    archivedPersonnel.forEach((p) => {
      if (p.yearTH) years.add(p.yearTH);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [archivedPersonnel]);

  useEffect(() => {
    if (archiveYearFilter !== 'all' && !archiveYears.includes(archiveYearFilter)) {
      setArchiveYearFilter('all');
    }
  }, [archiveYears, archiveYearFilter]);

  const { archivedBoard, archivedAdvisors, hasBoardTotal, hasAdvisorsTotal } = useMemo(() => {
    let boardCountTotal = 0;
    let advisorCountTotal = 0;
    const board: PersonItem[] = [];
    const advisors: PersonItem[] = [];

    for (const person of archivedPersonnel) {
      if (person.role === 'board') boardCountTotal += 1;
      if (person.role === 'advisor') advisorCountTotal += 1;

      if (archiveYearFilter !== 'all' && person.yearTH !== archiveYearFilter) {
        continue;
      }

      if (person.role === 'board') {
        board.push(person);
      } else if (person.role === 'advisor') {
        advisors.push(person);
      }
    }

    return {
      archivedBoard: board,
      archivedAdvisors: advisors,
      hasBoardTotal: boardCountTotal > 0,
      hasAdvisorsTotal: advisorCountTotal > 0,
    };
  }, [archivedPersonnel, archiveYearFilter]);

  const showBoardSection =
    (archiveGroupFilter === 'all' || archiveGroupFilter === 'board') && archivedBoard.length > 0;
  const showAdvisorSection =
    (archiveGroupFilter === 'all' || archiveGroupFilter === 'advisor') && archivedAdvisors.length > 0;

  const activeAdvisor = useMemo(
    () => (activeAdvisorId ? archivedAdvisors.find((a) => a.id === activeAdvisorId) || null : null),
    [activeAdvisorId, archivedAdvisors]
  );

  const { prevItem, nextItem } = useMemo<{
    prevItem: PersonDrawerNeighbor | null;
    nextItem: PersonDrawerNeighbor | null;
  }>(() => {
    if (!activeAdvisor) return { prevItem: null, nextItem: null };
    const peers = archivedAdvisors.filter((p) => Boolean(p.id && p.hasProfile));
    const idx = peers.findIndex((p) => p.id === activeAdvisor.id);
    if (idx < 0) return { prevItem: null, nextItem: null };
    const prev = idx > 0 ? peers[idx - 1] : null;
    const next = idx < peers.length - 1 ? peers[idx + 1] : null;
    return {
      prevItem: prev?.id
        ? { id: prev.id, name: pickL10n(prev.name, prev.nameEn, lang).text }
        : null,
      nextItem: next?.id
        ? { id: next.id, name: pickL10n(next.name, next.nameEn, lang).text }
        : null,
    };
  }, [activeAdvisor, archivedAdvisors, lang]);

  const activeAdvisorType = activeAdvisor ? resolveAdvisorType(activeAdvisor) : null;
  const activeAdvisorGroupLabel = activeAdvisorType
    ? t(`about.advisors.groupsTwo.${activeAdvisorType}.shortBadge`)
    : undefined;

  const handleOpenArchivedAdvisor = (
    advisor: PersonItem,
    triggerEl: HTMLButtonElement | null
  ) => {
    if (!advisor.id || !advisor.hasProfile) return;
    lastTriggerRef.current = triggerEl;
    prefetchPersonProfile(advisor.id);
    setActiveAdvisorId(advisor.id);
  };

  return (
    <div className="max-w-[1140px] mx-auto px-4 sm:px-6 md:px-10 py-6 sm:py-10 space-y-10 sm:space-y-14">
      <SeoHead titleKey="seo.pages.hall.title" descriptionKey="seo.pages.hall.desc" />

      {/* ส่วนหัวหน้า ทำเนียบนายกองค์การนักเรียน */}
      <div className="border-b border-gold-border/30 pb-5 sm:pb-6 text-center max-w-xl mx-auto space-y-2">
        <SectionEyebrow enText={t('about.hall.eyebrowEn')} thText={t('about.hall.eyebrowTh')} />
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading">
          {t('about.hall.title')}
        </h1>
      </div>

      {/* ไทม์ไลน์สลับซ้ายขวาแนวตั้ง */}
      {loading ? (
        <div className="animate-pulse space-y-8 max-w-[1000px] mx-auto">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 bg-bg-alt rounded-sm" />
          ))}
        </div>
      ) : presidents.length > 0 ? (
        <div className="relative max-w-[1000px] mx-auto">
          {/* เส้นกลางสีทองของไทม์ไลน์ */}
          <div className="hidden md:block absolute left-1/2 top-0 bottom-0 w-[1.5px] bg-gold-border/40 -translate-x-1/2" />

          <div className="space-y-6 md:space-y-12">
            {presidents.map((pres, index) => {
              const isEven = index % 2 === 0;
              const formattedYear = pres.yearTH ? formatAcademicYear(pres.yearTH, lang) : '';
              const nameRes = pickL10n(pres.name, pres.nameEn, lang);
              const posRes = pickL10n(pres.position, pres.positionEn, lang);
              const quoteRes = pickL10n(pres.quote, pres.quoteEn, lang);

              return (
                <div
                  key={pres.id}
                  className={`relative flex flex-col md:flex-row items-center gap-6 md:gap-8 ${
                    isEven ? 'md:flex-row' : 'md:flex-row-reverse'
                  }`}
                >
                  {/* จุดแสดงปีกลางเส้นไทม์ไลน์ */}
                  <div className="hidden md:flex absolute left-1/2 -translate-x-1/2 w-10 h-10 rounded-full bg-anchor-bg border-2 border-gold items-center justify-center text-[10px] text-anchor-gold font-serif font-bold z-10 shadow-editorial">
                    {formattedYear ? formattedYear.slice(-2) : '•'}
                  </div>

                  {/* การ์ดข้อมูลนายกองค์การ (ครึ่งหน้าจอ) */}
                  <div className="w-full md:w-[45%]">
                    <div className="bg-surface border border-gold-border/20 p-4 sm:p-6 rounded-sm shadow-editorial relative space-y-3 hover:border-gold transition-colors">
                      <CornerBracket position="top-left" />
                      <CornerBracket position="top-right" />
                      <CornerBracket position="bottom-left" />
                      <CornerBracket position="bottom-right" />

                      <div className="flex gap-4 items-center">
                        <div className="w-20 h-24 bg-bg-alt rounded-sm shrink-0 overflow-hidden border border-gold-border/20">
                          {(pres.photo?.url || pres.photoUrl) && (
                            <img
                              src={pres.photo?.url || pres.photoUrl}
                              alt={nameRes.text}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {formattedYear && (
                              <span className="text-[10px] uppercase tracking-wider text-gold-text font-semibold">
                                {t('site.academicYearLabel', { year: formattedYear })}
                              </span>
                            )}
                            <FallbackLangBadge show={nameRes.isFallback || posRes.isFallback} />
                          </div>
                          <h3 className="font-serif text-lg font-semibold text-heading">
                            {nameRes.text}
                          </h3>
                          <p className="text-xs text-accent font-medium">
                            {posRes.text || t('about.hall.roleFallback')}
                          </p>
                        </div>
                      </div>

                      {quoteRes.text && (
                        <p className="text-xs text-text-muted italic pt-2 border-t border-gold-border/15 font-serif leading-relaxed">
                          "{quoteRes.text}"
                        </p>
                      )}
                    </div>
                  </div>

                  {/* พื้นที่ว่างฝั่งตรงข้ามเพื่อความสมดุลบนเดสก์ท็อป */}
                  <div className="hidden md:block w-[45%]" />
                </div>
              );
            })}
          </div>
        </div>
      ) : loadError && allPeople.length === 0 ? (
        <div className="max-w-[1000px] mx-auto p-12 text-center border border-gold-border/30 rounded-sm bg-surface space-y-3">
          <p className="font-serif text-lg text-heading">{t('site.loadErrorTitle')}</p>
          <p className="text-xs text-text-muted max-w-md mx-auto">{t('site.loadErrorDesc')}</p>
          <button
            type="button"
            onClick={() => fetchHallPeople(true)}
            className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
          >
            {t('site.retryBtn')}
          </button>
        </div>
      ) : (
        <div className="max-w-[1000px] mx-auto p-16 text-center border border-dashed border-gold-border/30 rounded-sm bg-surface/60 space-y-2">
          <p className="font-serif text-lg text-heading">
            {t('about.hall.emptyTitle')}
          </p>
          <p className="text-xs text-text-muted">
            {t('about.hall.emptyHint')}
          </p>
        </div>
      )}

      {/* ส่วนทำเนียบองค์การนักเรียน (บุคลากรที่จัดเก็บลงคลัง) */}
      {!loading && archivedPersonnel.length > 0 && (
        <>
          <LotusDivider className="mx-auto" />

          <section id="personnel-archive" className="space-y-8">
            <div className="border-b border-gold-border/30 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <SectionEyebrow
                  enText={t('about.hall.archive.eyebrowEn')}
                  thText={t('about.hall.archive.eyebrowTh')}
                />
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-heading">
                  {t('about.hall.archive.title')}
                </h2>
                <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
                  {t('about.hall.archive.subtitle')}
                </p>
              </div>

              {/* ตัวกรองปีการศึกษา และ กลุ่มบุคลากร */}
              <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
                {archiveYears.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <label
                      htmlFor="hall-archive-year-select"
                      className="text-gold-text font-medium whitespace-nowrap"
                    >
                      {t('about.hall.archive.yearLabel')}
                    </label>
                    <select
                      id="hall-archive-year-select"
                      value={archiveYearFilter}
                      onChange={(e) => setArchiveYearFilter(e.target.value)}
                      className="px-3 py-1.5 bg-surface-elevated border border-gold-border/50 rounded-sm text-heading font-serif font-semibold focus:outline-none focus:border-gold shadow-editorial-sm"
                    >
                      <option value="all">{t('about.hall.archive.allYears')}</option>
                      {archiveYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {t('site.academicYearLabel', { year: formatAcademicYear(yr, lang) })}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {hasBoardTotal && hasAdvisorsTotal && (
                  <div
                    role="group"
                    aria-label={t('about.hall.archive.groupFilterAria')}
                    className="inline-flex items-center gap-1 p-1 rounded-sm border border-gold-border/30 bg-surface"
                  >
                    {(
                      [
                        { id: 'all', label: t('about.hall.archive.groupAll') },
                        { id: 'board', label: t('about.hall.archive.groupBoard') },
                        { id: 'advisor', label: t('about.hall.archive.groupAdvisor') },
                      ] as const
                    ).map((tab) => {
                      const active = archiveGroupFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setArchiveGroupFilter(tab.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                            active
                              ? 'bg-brand text-brand-contrast shadow-editorial-sm'
                              : 'text-text-muted hover:text-heading'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {!showBoardSection && !showAdvisorSection ? (
              <div className="p-10 text-center border border-dashed border-gold-border/30 rounded-sm bg-surface/60 text-xs text-text-muted">
                {t('about.hall.archive.emptyFilter')}
              </div>
            ) : (
              <div className="space-y-10 sm:space-y-12">
                {/* กลุ่มที่ 1: คณะกรรมการองค์การนักเรียน */}
                {showBoardSection && (
                  <div className="space-y-5">
                    <div className="border-b border-gold-border/25 pb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-3">
                        <span className="font-serif text-lg sm:text-xl font-bold text-gold-text shrink-0 tabular-numbers">
                          {t('about.hall.archive.boardNum')}
                        </span>
                        <h3 className="font-serif text-xl sm:text-2xl font-semibold text-heading leading-snug">
                          {t('about.hall.archive.boardHeading')}
                        </h3>
                        <span className="text-[11px] text-text-muted font-medium">
                          ({t('about.hall.archive.countLabel', { count: archivedBoard.length })})
                        </span>
                      </div>
                      <span className="text-[11px] uppercase tracking-[0.18em] text-gold-text/80 font-serif">
                        {t('about.hall.archive.boardEn')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
                      {archivedBoard.map((member, mIdx) => {
                        const nameRes = pickL10n(member.name, member.nameEn, lang);
                        const posRes = pickL10n(member.position, member.positionEn, lang);
                        const gradeRes = pickL10n(member.grade, member.gradeEn, lang);
                        const yrFormatted = member.yearTH
                          ? formatAcademicYear(member.yearTH, lang)
                          : '';
                        const photoAsset = member.photo?.url
                          ? member.photo
                          : member.photoUrl
                          ? { url: member.photoUrl, alt: nameRes.text }
                          : null;

                        return (
                          <div
                            key={member.id || `arch-board-${mIdx}`}
                            className="group relative bg-surface border border-gold-border/20 p-3 sm:p-4 rounded-sm shadow-editorial transition-all duration-300 hover:border-gold text-center flex flex-col justify-between"
                          >
                            <CornerBracket position="top-left" />
                            <CornerBracket position="top-right" />
                            <CornerBracket position="bottom-left" />
                            <CornerBracket position="bottom-right" />

                            <div>
                              <div className="aspect-[4/5] bg-bg-alt rounded-sm overflow-hidden mb-3 sm:mb-4 border border-gold-border/20">
                                <OptimizedImage
                                  asset={photoAsset}
                                  alt={nameRes.text}
                                  targetWidth={480}
                                  className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                                  fallback={
                                    <div className="w-full h-full flex items-center justify-center text-gold-text/40">
                                      <UserCircle size={48} weight="thin" />
                                    </div>
                                  }
                                />
                              </div>

                              {yrFormatted && (
                                <span className="inline-block text-[10px] px-2 py-0.5 mb-1.5 rounded-sm bg-bg-alt/80 border border-gold-border/25 text-gold-text font-medium">
                                  {t('site.academicYearLabel', { year: yrFormatted })}
                                </span>
                              )}

                              <span className="text-[10px] uppercase tracking-wider text-gold-text font-semibold block mb-1">
                                {posRes.text}
                              </span>

                              <h4 className="font-serif text-base font-semibold text-heading group-hover:text-accent transition-colors">
                                {nameRes.text}
                              </h4>

                              {(nameRes.isFallback || posRes.isFallback) && (
                                <div className="mt-1.5 flex justify-center">
                                  <FallbackLangBadge show />
                                </div>
                              )}
                            </div>

                            {gradeRes.text && (
                              <p className="text-[11px] text-text-muted mt-2 pt-2 border-t border-gold-border/15">
                                {gradeRes.text}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {showBoardSection && showAdvisorSection && (
                  <LotusDivider className="mx-auto" />
                )}

                {/* กลุ่มที่ 2: คณะกรรมการที่ปรึกษาองค์การนักเรียน */}
                {showAdvisorSection && (
                  <div className="space-y-5">
                    <div className="border-b border-gold-border/25 pb-3 flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-3">
                        <span className="font-serif text-lg sm:text-xl font-bold text-gold-text shrink-0 tabular-numbers">
                          {t('about.hall.archive.advisorNum')}
                        </span>
                        <h3 className="font-serif text-xl sm:text-2xl font-semibold text-heading leading-snug">
                          {t('about.hall.archive.advisorHeading')}
                        </h3>
                        <span className="text-[11px] text-text-muted font-medium">
                          ({t('about.hall.archive.countLabel', { count: archivedAdvisors.length })})
                        </span>
                      </div>
                      <span className="text-[11px] uppercase tracking-[0.18em] text-gold-text/80 font-serif">
                        {t('about.hall.archive.advisorEn')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
                      {archivedAdvisors.map((advisor, aIdx) => {
                        const advType = resolveAdvisorType(advisor);
                        const nameRes = pickL10n(advisor.name, advisor.nameEn, lang);
                        const posRes = pickL10n(advisor.position, advisor.positionEn, lang);
                        const hasProfile = Boolean(advisor.hasProfile && advisor.id);
                        const yrFormatted = advisor.yearTH
                          ? formatAcademicYear(advisor.yearTH, lang)
                          : '';
                        const photoAsset = advisor.photo?.url
                          ? advisor.photo
                          : advisor.photoUrl
                          ? { url: advisor.photoUrl, alt: nameRes.text }
                          : null;

                        return (
                          <div
                            key={advisor.id || `arch-adv-${aIdx}`}
                            className="group relative bg-surface border border-gold-border/20 p-3 sm:p-4 rounded-sm shadow-editorial transition-all duration-300 hover:border-gold text-center flex flex-col justify-between"
                          >
                            <CornerBracket position="top-left" />
                            <CornerBracket position="top-right" />
                            <CornerBracket position="bottom-left" />
                            <CornerBracket position="bottom-right" />

                            <div>
                              <div className="aspect-[4/5] bg-bg-alt rounded-sm overflow-hidden mb-3 sm:mb-4 border border-gold-border/20">
                                <OptimizedImage
                                  asset={photoAsset}
                                  alt={nameRes.text}
                                  targetWidth={480}
                                  className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                                  fallback={
                                    <div className="w-full h-full flex items-center justify-center text-gold-text/40">
                                      <UserCircle size={48} weight="thin" />
                                    </div>
                                  }
                                />
                              </div>

                              <div className="flex flex-wrap items-center justify-center gap-1 mb-1.5">
                                {yrFormatted && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-bg-alt/80 border border-gold-border/25 text-gold-text font-medium">
                                    {t('site.academicYearLabel', { year: yrFormatted })}
                                  </span>
                                )}
                                <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-surface-elevated border border-gold-border/20 text-text-muted">
                                  {t(`about.advisors.groupsTwo.${advType}.shortBadge`)}
                                </span>
                              </div>

                              <span className="text-[10px] uppercase tracking-wider text-gold-text font-semibold block mb-1">
                                {posRes.text || t(`about.advisors.groupsTwo.${advType}.shortBadge`)}
                              </span>

                              <h4 className="font-serif text-base font-semibold text-heading group-hover:text-accent transition-colors">
                                {nameRes.text}
                              </h4>

                              {(nameRes.isFallback || posRes.isFallback) && (
                                <div className="mt-1.5 flex justify-center">
                                  <FallbackLangBadge show />
                                </div>
                              )}
                            </div>

                            {hasProfile && (
                              <div className="mt-3 pt-2.5 border-t border-gold-border/15">
                                <button
                                  type="button"
                                  onClick={(e) => handleOpenArchivedAdvisor(advisor, e.currentTarget)}
                                  onMouseEnter={() => prefetchPersonProfile(advisor.id)}
                                  onFocus={() => prefetchPersonProfile(advisor.id)}
                                  aria-label={t('about.advisors.readProfileAria', {
                                    name: nameRes.text,
                                  })}
                                  className="w-full py-1.5 px-3 text-xs font-medium text-accent hover:text-brand-contrast hover:bg-brand border border-gold-border/35 hover:border-brand rounded-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                                >
                                  <span>{t('about.advisors.readProfile')}</span>
                                  <span aria-hidden="true">→</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {/* Drawer แสดงประวัติโดยละเอียดของที่ปรึกษาที่จัดเก็บลงคลัง */}
      <AnimatePresence>
        {activeAdvisor && (
          <PersonProfileDrawer
            key={activeAdvisor.id}
            person={activeAdvisor}
            profile={activeProfile}
            loading={profileLoading}
            mode="drawer"
            groupLabel={activeAdvisorGroupLabel}
            prevItem={prevItem}
            nextItem={nextItem}
            onSelectPerson={(targetId) => setActiveAdvisorId(targetId)}
            onClose={() => setActiveAdvisorId(null)}
            restoreFocusEl={lastTriggerRef.current}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
