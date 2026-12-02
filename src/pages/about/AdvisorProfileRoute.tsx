/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence } from 'motion/react';
import { PersonItem, PersonProfile } from '../../types';
import {
  getCachedPeopleSync,
  getCachedPersonProfileSync,
  loadPeopleList,
  loadPersonProfile,
} from '../../lib/publicDataService';
import { resolveAdvisorType } from '../../lib/personProfileUtils';
import { pickL10n } from '../../lib/l10n';
import { useLanguage } from '../../context/LanguageContext';
import { SeoHead } from '../../components/common/SeoHead';
import {
  PersonDrawerNeighbor,
  PersonProfileDrawer,
} from '../../components/common/PersonProfileDrawer';
import type { AboutAdvisorsOutletContext } from './AboutAdvisors';

export const AdvisorProfileRoute: React.FC = () => {
  const { personId = '' } = useParams<{ personId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { lang, localize } = useLanguage();

  const outletCtx = useOutletContext<AboutAdvisorsOutletContext | undefined>();
  const routeState = location.state as { fromAdvisorsModal?: boolean } | null;
  const isDrawerMode = Boolean(routeState?.fromAdvisorsModal);

  const initialPeople = outletCtx?.advisors || getCachedPeopleSync()?.filter((p) => p.role === 'advisor') || [];
  const initialPerson = initialPeople.find((p) => p.id === personId) || null;
  const cachedProfileInit = getCachedPersonProfileSync(personId);

  const [peopleList, setPeopleList] = useState<PersonItem[]>(initialPeople);
  const [person, setPerson] = useState<PersonItem | null>(initialPerson);
  const [profile, setProfile] = useState<PersonProfile | null>(cachedProfileInit ?? null);
  const [peopleLoading, setPeopleLoading] = useState<boolean>(!initialPerson && initialPeople.length === 0);
  const [profileLoading, setProfileLoading] = useState<boolean>(cachedProfileInit === undefined);
  const [peopleError, setPeopleError] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (outletCtx?.advisors && outletCtx.advisors.length > 0) {
      setPeopleList(outletCtx.advisors);
      const hit = outletCtx.advisors.find((p) => p.id === personId) || null;
      setPerson(hit);
      setPeopleLoading(false);
      setPeopleError(false);
      return;
    }

    let active = true;
    setPeopleError(false);
    if (!initialPerson || retryToken > 0) {
      setPeopleLoading(true);
    }
    loadPeopleList(
      (list) => {
        if (!active) return;
        const advisorsOnly = list
          .filter((p) => p.role === 'advisor')
          .sort((a, b) => (a.order || 999) - (b.order || 999));
        setPeopleList(advisorsOnly);
        setPerson(advisorsOnly.find((p) => p.id === personId) || null);
        setPeopleLoading(false);
        setPeopleError(false);
      },
      retryToken > 0
    )
      .catch((err) => {
        console.warn('Could not load advisor details:', err);
        if (active && !initialPerson) {
          setPeopleError(true);
        }
      })
      .finally(() => {
        if (active) setPeopleLoading(false);
      });

    return () => {
      active = false;
    };
  }, [personId, outletCtx?.advisors, retryToken]);

  useEffect(() => {
    if (!personId) return;
    let active = true;
    setProfileError(false);

    const cached = getCachedPersonProfileSync(personId);
    if (cached !== undefined && retryToken === 0) {
      setProfile(cached);
      setProfileLoading(false);
    } else {
      setProfileLoading(true);
    }

    loadPersonProfile(
      personId,
      (data) => {
        if (!active) return;
        setProfile(data);
        setProfileLoading(false);
        setProfileError(false);
      },
      retryToken > 0
    )
      .catch((err) => {
        console.warn('Could not load advisor profile:', err);
        if (active && getCachedPersonProfileSync(personId) === undefined) {
          setProfileError(true);
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [personId, retryToken]);

  const loading = peopleLoading || profileLoading;
  const loadError = (!person && peopleError) || (!profile && profileError);
  const handleRetry = () => setRetryToken((prev) => prev + 1);

  const advisorType = person ? resolveAdvisorType(person) : null;

  const { prevItem, nextItem } = useMemo<{
    prevItem: PersonDrawerNeighbor | null;
    nextItem: PersonDrawerNeighbor | null;
  }>(() => {
    if (!person || !advisorType) return { prevItem: null, nextItem: null };
    const peers = peopleList.filter(
      (p) => p.id && resolveAdvisorType(p) === advisorType && Boolean(p.hasProfile)
    );
    const idx = peers.findIndex((p) => p.id === person.id);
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
  }, [person, advisorType, peopleList, lang]);

  const handleClose = () => {
    navigate(localize('/about/advisors'));
  };

  const handleSelectPerson = (targetId: string) => {
    navigate(localize(`/about/advisors/${targetId}`), {
      state: isDrawerMode ? { fromAdvisorsModal: true } : undefined,
    });
  };

  const fullName = person
    ? pickL10n(person.name, person.nameEn, lang).text
    : t('personProfile.eyebrowTh');

  const groupLabel = advisorType
    ? t(`about.advisors.groupsTwo.${advisorType}.shortBadge`)
    : undefined;

  return (
    <>
      <SeoHead
        title={`${fullName} · ${t('about.advisors.title')}`}
        descriptionKey="seo.pages.advisors.desc"
        noIndex
      />

      {isDrawerMode ? (
        <AnimatePresence>
          <PersonProfileDrawer
            key={personId}
            person={person}
            profile={profile}
            loading={loading}
            mode="drawer"
            groupLabel={groupLabel}
            prevItem={prevItem}
            nextItem={nextItem}
            onSelectPerson={handleSelectPerson}
            onClose={handleClose}
            loadError={loadError}
            onRetry={handleRetry}
            restoreFocusEl={outletCtx?.lastTriggerRef?.current || null}
          />
        </AnimatePresence>
      ) : (
        <PersonProfileDrawer
          person={person}
          profile={profile}
          loading={loading}
          mode="page"
          groupLabel={groupLabel}
          backToPath="/about/advisors"
          backLabel={t('personProfile.backToAdvisors')}
          prevItem={prevItem}
          nextItem={nextItem}
          onSelectPerson={handleSelectPerson}
          loadError={loadError}
          onRetry={handleRetry}
        />
      )}
    </>
  );
};
