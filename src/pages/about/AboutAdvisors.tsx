/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserCircle } from '@phosphor-icons/react';
import { AdvisorType, PersonItem } from '../../types';
import {
  CornerBracket,
  LotusDivider,
  SectionEyebrow,
} from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import {
  getCachedPeopleByRoleSync,
  loadPeopleByRole,
  prefetchPersonProfile,
} from '../../lib/publicDataService';
import { resolveAdvisorType } from '../../lib/personProfileUtils';
import { useLanguage } from '../../context/LanguageContext';
import { pickL10n } from '../../lib/l10n';
import { FallbackLangBadge } from '../../components/common/FallbackLangBadge';
import { OptimizedImage } from '../../components/common/OptimizedImage';

type AdvisorFilterTab = 'all' | AdvisorType;

export interface AboutAdvisorsOutletContext {
  advisors: PersonItem[];
  lastTriggerRef: React.MutableRefObject<HTMLButtonElement | null>;
}

function filterAdvisors(list: PersonItem[]): PersonItem[] {
  return list
    .filter((item) => item.role === 'advisor' && !item.archived)
    .sort((a, b) => (a.order || 999) - (b.order || 999));
}

export const AboutAdvisors: React.FC = () => {
  const { personId } = useParams<{ personId?: string }>();
  const { t } = useTranslation();
  const { lang, localize } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const initialPeople = getCachedPeopleByRoleSync('advisor');
  const [advisors, setAdvisors] = useState<PersonItem[]>(
    initialPeople ? filterAdvisors(initialPeople) : []
  );
  const [loading, setLoading] = useState(!initialPeople);
  const [loadError, setLoadError] = useState(false);
  const [activeFilter, setActiveFilter] = useState<AdvisorFilterTab>('all');

  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchAdvisors = useCallback((forceRefresh = false) => {
    setLoadError(false);
    if (!getCachedPeopleByRoleSync('advisor') || forceRefresh) {
      setLoading(true);
    }
    loadPeopleByRole(
      'advisor',
      (list) => {
        if (!mountedRef.current) return;
        setAdvisors(filterAdvisors(list));
        setLoading(false);
        setLoadError(false);
      },
      forceRefresh
    )
      .catch((err) => {
        console.warn('Could not load advisors:', err);
        if (mountedRef.current && !getCachedPeopleByRoleSync('advisor')) {
          setLoadError(true);
        }
      })
      .finally(() => {
        if (mountedRef.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchAdvisors(false);
  }, [fetchAdvisors]);

  const grouped = useMemo(() => {
    const teacher: PersonItem[] = [];
    const student: PersonItem[] = [];
    for (const person of advisors) {
      if (resolveAdvisorType(person) === 'student') {
        student.push(person);
      } else {
        teacher.push(person);
      }
    }
    return { teacher, student };
  }, [advisors]);

  const routeState = location.state as { fromAdvisorsModal?: boolean } | null;
  const isDirectProfilePage = Boolean(personId && !routeState?.fromAdvisorsModal);

  if (isDirectProfilePage) {
    return (
      <Outlet
        context={{ advisors, lastTriggerRef } satisfies AboutAdvisorsOutletContext}
      />
    );
  }

  const sectionsToRender: Array<{ type: AdvisorType; members: PersonItem[] }> = [];
  if ((activeFilter === 'all' || activeFilter === 'teacher') && grouped.teacher.length > 0) {
    sectionsToRender.push({ type: 'teacher', members: grouped.teacher });
  }
  if ((activeFilter === 'all' || activeFilter === 'student') && grouped.student.length > 0) {
    sectionsToRender.push({ type: 'student', members: grouped.student });
  }

  const handleOpenProfile = (
    advisor: PersonItem,
    triggerEl: HTMLButtonElement | null
  ) => {
    if (!advisor.id || !advisor.hasProfile) return;
    lastTriggerRef.current = triggerEl;
    prefetchPersonProfile(advisor.id);
    navigate(localize(`/about/advisors/${advisor.id}`), {
      state: { fromAdvisorsModal: true },
    });
  };

  const renderCard = (advisor: PersonItem, type: AdvisorType, index: number) => {
    const nameRes = pickL10n(advisor.name, advisor.nameEn, lang);
    const posRes = pickL10n(advisor.position, advisor.positionEn, lang);
    const hasProfile = Boolean(advisor.hasProfile && advisor.id);

    const photoAsset = advisor.photo?.url
      ? advisor.photo
      : advisor.photoUrl
      ? { url: advisor.photoUrl, alt: nameRes.text }
      : null;

    return (
      <div
        key={advisor.id || `${type}-${index}`}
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
              targetWidth={520}
              priority={index < 4}
              className="w-full h-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.02]"
              fallback={
                <div className="w-full h-full flex items-center justify-center text-gold-text/40">
                  <UserCircle size={48} weight="thin" />
                </div>
              }
            />
          </div>

          <span className="text-[10px] uppercase tracking-wider text-gold-text font-semibold block mb-1">
            {posRes.text || t(`about.advisors.groupsTwo.${type}.shortBadge`)}
          </span>

          <h3 className="font-serif text-base font-semibold text-heading group-hover:text-accent transition-colors">
            {nameRes.text}
          </h3>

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
              onClick={(e) => handleOpenProfile(advisor, e.currentTarget)}
              onMouseEnter={() => prefetchPersonProfile(advisor.id)}
              onFocus={() => prefetchPersonProfile(advisor.id)}
              aria-label={t('about.advisors.readProfileAria', { name: nameRes.text })}
              className="w-full py-1.5 px-3 text-xs font-medium text-accent hover:text-brand-contrast hover:bg-brand border border-gold-border/35 hover:border-brand rounded-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <span>{t('about.advisors.readProfile')}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 md:px-12 py-6 sm:py-10 space-y-6 sm:space-y-10">
      <SeoHead titleKey="seo.pages.advisors.title" descriptionKey="seo.pages.advisors.desc" />

      {/* Page Header */}
      <header className={`${personId ? 'print-hide ' : ''}border-b border-gold-border/30 pb-5 sm:pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4`}>
        <div>
          <SectionEyebrow
            enText={t('about.advisors.eyebrowEn')}
            thText={t('about.advisors.eyebrowTh')}
          />
          <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading mt-2">
            {t('about.advisors.title')}
          </h1>
        </div>

        {/* Optional Group Filter Buttons */}
        {!loading && grouped.teacher.length > 0 && grouped.student.length > 0 && (
          <div
            role="group"
            aria-label={t('about.advisors.filterAria')}
            className="inline-flex items-center gap-1 p-1 rounded-sm border border-gold-border/30 bg-surface self-start md:self-auto"
          >
            {(
              [
                { id: 'all', label: t('about.advisors.filterAll') },
                { id: 'teacher', label: t('about.advisors.filterTeacher') },
                { id: 'student', label: t('about.advisors.filterStudent') },
              ] as const
            ).map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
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
      </header>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="animate-pulse space-y-3 p-3 sm:p-4 border border-gold-border/20 rounded-sm bg-surface"
            >
              <div className="aspect-[4/5] bg-bg-alt rounded-sm" />
              <div className="h-4 bg-bg-alt rounded w-2/3 mx-auto" />
              <div className="h-3 bg-bg-alt rounded w-1/2 mx-auto" />
            </div>
          ))}
        </div>
      ) : loadError && advisors.length === 0 ? (
        <div className="p-12 text-center border border-gold-border/30 rounded-sm bg-surface space-y-3">
          <p className="font-serif text-lg text-heading">{t('site.loadErrorTitle')}</p>
          <p className="text-xs text-text-muted max-w-md mx-auto">{t('site.loadErrorDesc')}</p>
          <button
            type="button"
            onClick={() => fetchAdvisors(true)}
            className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
          >
            {t('site.retryBtn')}
          </button>
        </div>
      ) : advisors.length === 0 ? (
        <div className="p-16 text-center border border-dashed border-gold-border/30 rounded-sm bg-surface/60 space-y-2">
          <p className="font-serif text-lg text-heading">
            {t('about.advisors.emptyAllTitle')}
          </p>
          <p className="text-xs text-text-muted">{t('about.advisors.emptyAllDesc')}</p>
        </div>
      ) : sectionsToRender.length === 0 ? (
        <div className="p-10 text-center border border-dashed border-gold-border/30 rounded-sm bg-surface/60 text-xs text-text-muted">
          {t('about.advisors.emptyFilterTitle')}
        </div>
      ) : (
        <div className={`${personId ? 'print-hide ' : ''}space-y-10 sm:space-y-12`}>
          {sectionsToRender.map((section, idx) => (
            <React.Fragment key={section.type}>
              {idx > 0 && <LotusDivider className="mx-auto" />}

              <section className="space-y-5 sm:space-y-6">
                <div className="border-b border-gold-border/30 pb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-3">
                    <span className="font-serif text-lg sm:text-xl font-bold text-gold-text shrink-0 tabular-numbers">
                      {t(`about.advisors.groupsTwo.${section.type}.num`)}
                    </span>
                    <h2 className="font-serif text-xl sm:text-2xl font-semibold text-heading leading-snug">
                      {t(`about.advisors.groupsTwo.${section.type}.title`)}
                    </h2>
                  </div>
                  <span className="text-[11px] uppercase tracking-[0.18em] text-gold-text/80 font-serif">
                    {t(`about.advisors.groupsTwo.${section.type}.enLabel`)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
                  {section.members.map((advisor, mIdx) =>
                    renderCard(advisor, section.type, mIdx)
                  )}
                </div>
              </section>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Nested Drawer Route Outlet */}
      <Outlet
        context={{ advisors, lastTriggerRef } satisfies AboutAdvisorsOutletContext}
      />
    </div>
  );
};
