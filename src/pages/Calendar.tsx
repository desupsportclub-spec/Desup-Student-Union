/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { EventItem } from '../types';
import {
  formatDate,
  getEventDateKey,
  getLocalTodayDateKey,
  getDateParts,
  isEventActiveOrUpcoming,
  isEventOnDateKey,
} from '../lib/format';
import { SectionEyebrow } from '../components/common/Ornament';
import { SeoHead } from '../components/common/SeoHead';
import { useLanguage } from '../context/LanguageContext';
import { getCachedEventsSync, loadPublishedEvents } from '../lib/publicDataService';
import { pickL10n } from '../lib/l10n';
import { FallbackLangBadge } from '../components/common/FallbackLangBadge';

export const CalendarPage: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const cachedInit = getCachedEventsSync();
  const initialEvents = cachedInit || [];
  const todayStr = getLocalTodayDateKey();

  const [events, setEvents] = useState<EventItem[]>(initialEvents);
  const [loading, setLoading] = useState<boolean>(!cachedInit);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [selectedDayEvents, setSelectedDayEvents] = useState<EventItem[]>(() =>
    initialEvents.filter((e) => isEventOnDateKey(e, todayStr))
  );
  const [selectedDayStr, setSelectedDayStr] = useState<string>(todayStr);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchEvents = useCallback(
    (forceRefresh = false) => {
      setLoadError(false);
      if (!getCachedEventsSync() || forceRefresh) {
        setLoading(true);
      }
      loadPublishedEvents((list) => {
        if (!mountedRef.current) return;
        setEvents(list);
        setSelectedDayEvents((prev) =>
          prev.length > 0 ? prev : list.filter((e) => isEventOnDateKey(e, todayStr))
        );
        setLoading(false);
        setLoadError(false);
      }, forceRefresh)
        .catch((err) => {
          console.warn('Could not fetch events:', err);
          if (mountedRef.current && !getCachedEventsSync()) {
            setLoadError(true);
          }
        })
        .finally(() => {
          if (mountedRef.current) setLoading(false);
        });
    },
    [todayStr]
  );

  useEffect(() => {
    fetchEvents(false);
  }, [fetchEvents]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const dateParts = getDateParts(currentDate, lang);
  const weekdays = t('calendar.weekdays', { returnObjects: true }) as string[];
  const activeOrUpcomingEvents = events.filter((e) => isEventActiveOrUpcoming(e));

  const getEventsForDay = (dayNum: number): EventItem[] => {
    const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    return events.filter((e) => isEventOnDateKey(e, dayStr));
  };

  const handleSelectDay = (dayNum: number) => {
    const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    setSelectedDayStr(dayStr);
    const dayEvents = getEventsForDay(dayNum);
    setSelectedDayEvents(dayEvents);
  };

  const handleExportICS = (event: EventItem) => {
    const start = new Date(event.startAt).toISOString().replace(/-|:|\.\d\d\d/g, "");
    const end = event.endAt
      ? new Date(event.endAt).toISOString().replace(/-|:|\.\d\d\d/g, "")
      : start;
    const evtTitle = pickL10n(event.title, event.titleEn, lang).text || event.title;
    const evtDesc = pickL10n(event.description, event.descriptionEn, lang).text;
    const evtLoc = pickL10n(event.location, event.locationEn, lang).text;

    const icsData = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      `PRODID:-//DESUP//Student Union//${lang === 'en' ? 'EN' : 'TH'}`,
      "BEGIN:VEVENT",
      `SUMMARY:${evtTitle}`,
      `DESCRIPTION:${evtDesc}`,
      `LOCATION:${evtLoc}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");

    const blob = new Blob([icsData], { type: 'text/calendar;charset=utf-8' });
    const link = document.createElement('a');
    link.href = window.URL.createObjectURL(blob);
    link.setAttribute('download', `${evtTitle}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const today = new Date();
  const isToday = (dayNum: number) => {
    return (
      today.getFullYear() === year &&
      today.getMonth() === month &&
      today.getDate() === dayNum
    );
  };

  return (
    <div className="max-w-[1240px] mx-auto px-4 sm:px-6 md:px-12 py-6 sm:py-10 space-y-6 sm:space-y-10">
      <SeoHead titleKey="seo.pages.calendar.title" descriptionKey="seo.pages.calendar.desc" />

      {/* ส่วนหัวปฏิทิน */}
      <div className="border-b border-gold-border/30 pb-6">
        <SectionEyebrow enText={t('calendar.eyebrowEn')} thText={t('calendar.eyebrowTh')} />
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading mt-2">
          {t('calendar.title')}
        </h1>
      </div>

      {!loading && loadError && events.length === 0 && (
        <div className="p-8 text-center border border-gold-border/30 rounded-sm bg-surface space-y-3">
          <p className="font-serif text-lg text-heading">{t('site.loadErrorTitle')}</p>
          <p className="text-xs text-text-muted max-w-md mx-auto">{t('site.loadErrorDesc')}</p>
          <button
            type="button"
            onClick={() => fetchEvents(true)}
            className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
          >
            {t('site.retryBtn')}
          </button>
        </div>
      )}

      {/* มุมมองเดสก์ท็อป: ตารางปฏิทิน 8 คอลัมน์ + รายละเอียดวันที่เลือก 4 คอลัมน์ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
        <div className="lg:col-span-8 bg-surface border border-gold-border/30 p-3.5 sm:p-6 rounded-sm shadow-editorial">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 sm:pb-6 mb-4 sm:mb-6 border-b border-gold-border/20">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-heading">
              {t('calendar.monthYear', { month: dateParts.monthFull, year: dateParts.yearDisplay })}
            </h2>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                onClick={handlePrevMonth}
                className="flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 sm:py-2 border border-gold-border/25 hover:border-gold text-text rounded-sm text-xs whitespace-nowrap transition-colors"
                title={t('calendar.prevMonthTitle')}
              >
                {t('calendar.prevMonth')}
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="px-3 py-1.5 sm:py-2 border border-gold-border/25 hover:border-gold rounded-sm text-xs text-accent font-medium whitespace-nowrap transition-colors"
              >
                {t('calendar.today')}
              </button>
              <button
                onClick={handleNextMonth}
                className="flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 sm:py-2 border border-gold-border/25 hover:border-gold text-text rounded-sm text-xs whitespace-nowrap transition-colors"
                title={t('calendar.nextMonthTitle')}
              >
                {t('calendar.nextMonth')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center font-medium text-[11px] sm:text-xs text-gold-text pb-2 sm:pb-3 border-b border-gold-border/15">
            {weekdays.map((dayName) => (
              <div key={dayName}>{dayName}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 pt-2">
            {Array.from({ length: firstDayIndex }).map((_, i) => (
              <div key={`empty-${i}`} className="h-12 sm:h-20 md:h-24 p-1 bg-bg-alt/40 rounded-sm" />
            ))}

            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dayEvents = getEventsForDay(dayNum);
              const currentDayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const isSelected = selectedDayStr === currentDayStr;

              return (
                <div
                  key={`day-${dayNum}`}
                  onClick={() => handleSelectDay(dayNum)}
                  className={`h-12 sm:h-20 md:h-24 p-1 sm:p-2 border rounded-sm cursor-pointer transition-all flex flex-col justify-between ${
                    isSelected
                      ? 'border-gold bg-brand-soft/60 ring-1 ring-gold'
                      : isToday(dayNum)
                      ? 'border-accent bg-surface-elevated'
                      : 'border-gold-border/15 bg-surface-elevated hover:border-gold/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] sm:text-xs font-serif ${
                        isToday(dayNum)
                          ? 'w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-brand text-brand-contrast flex items-center justify-center font-bold'
                          : 'text-text'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gold" />
                    )}
                  </div>

                  {dayEvents.length > 0 && (
                    <div className="hidden sm:block space-y-1 overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className="text-[10px] truncate text-accent bg-brand-soft px-1 py-0.5 rounded-sm"
                        >
                          {pickL10n(ev.title, ev.titleEn, lang).text}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <div className="text-[9px] text-gold-text">
                          {t('calendar.moreEvents', { count: dayEvents.length - 2 })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface border border-gold-border/30 p-6 rounded-sm shadow-editorial flex flex-col justify-between">
          <div>
            <div className="border-b border-gold-border/20 pb-4 mb-4">
              <span className="text-[11px] uppercase tracking-wider text-gold-text font-semibold">
                {t('calendar.selectedDayLabel')}
              </span>
              <h3 className="font-serif text-lg font-semibold text-heading mt-1">
                {selectedDayStr ? formatDate(selectedDayStr, lang) : t('calendar.pleaseSelectDay')}
              </h3>
            </div>

            {selectedDayEvents.length > 0 ? (
              <div className="space-y-4">
                {selectedDayEvents.map((evt) => {
                  const titleRes = pickL10n(evt.title, evt.titleEn, lang);
                  const descRes = pickL10n(evt.description, evt.descriptionEn, lang);
                  const locRes = pickL10n(evt.location, evt.locationEn, lang);
                  return (
                    <div key={evt.id} className="p-4 bg-surface-elevated border border-gold-border/20 rounded-sm space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-serif text-sm font-semibold text-heading">
                          {titleRes.text}
                        </h4>
                        <FallbackLangBadge show={titleRes.isFallback} />
                      </div>
                      {descRes.text && (
                        <p className="text-xs text-text-muted line-clamp-3 leading-relaxed">
                          {descRes.text}
                        </p>
                      )}
                      <div className="text-[11px] text-text-muted pt-2 border-t border-gold-border/15 flex items-center justify-between">
                        <span>📍 {locRes.text || t('home.defaultLocation')}</span>
                        <button
                          onClick={() => handleExportICS(evt)}
                          className="text-accent hover:text-gold-text underline"
                        >
                          {t('calendar.addToIcsShort')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-text-muted space-y-1">
                <p>{t('calendar.noEventsDayTitle')}</p>
                <p className="text-[11px] opacity-75">{t('calendar.noEventsDayHint')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* รายการกิจกรรมสำหรับมือถือ */}
      <div className="lg:hidden space-y-6 pt-4 border-t border-gold-border/20">
        <h3 className="font-serif text-xl font-semibold text-heading">
          {t('calendar.upcomingSectionTitle')}
        </h3>

        {activeOrUpcomingEvents.length > 0 ? (
          <div className="space-y-4">
            {activeOrUpcomingEvents.map((evt) => {
              const p = getDateParts(evt.startAt, lang);
              const hasEnd = Boolean(evt.endAt && getEventDateKey(evt.endAt) > getEventDateKey(evt.startAt));
              const titleRes = pickL10n(evt.title, evt.titleEn, lang);
              const descRes = pickL10n(evt.description, evt.descriptionEn, lang);
              const locRes = pickL10n(evt.location, evt.locationEn, lang);
              return (
                <div key={evt.id} className="p-4 bg-surface-elevated border border-gold-border/20 rounded-sm flex gap-4">
                  <div className="w-14 h-14 bg-brand-soft rounded-sm flex flex-col items-center justify-center shrink-0 border border-gold-border/30">
                    <span className="font-serif text-xl font-bold text-accent leading-none">{p.day}</span>
                    <span className="text-[10px] text-gold-text font-medium">{p.monthShort}</span>
                  </div>
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif text-sm font-semibold text-heading">{titleRes.text}</h4>
                      <FallbackLangBadge show={titleRes.isFallback} />
                    </div>
                    {hasEnd && evt.endAt && (
                      <p className="text-[11px] text-gold-text font-medium">
                        {t('calendar.dateRange', {
                          start: formatDate(evt.startAt, lang, true),
                          end: formatDate(evt.endAt, lang, true),
                        })}
                      </p>
                    )}
                    {descRes.text && (
                      <p className="text-xs text-text-muted line-clamp-2">{descRes.text}</p>
                    )}
                    <div className="text-[11px] text-text-muted pt-1 flex items-center justify-between">
                      <span>📍 {locRes.text || t('home.defaultLocation')}</span>
                      <button
                        onClick={() => handleExportICS(evt)}
                        className="text-accent underline text-[11px]"
                      >
                        {t('calendar.addToIcsFull')}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-text-muted py-6 text-center">{t('calendar.noUpcomingEvents')}</p>
        )}
      </div>
    </div>
  );
};
