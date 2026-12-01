/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AdvisorType,
  AlumniContactPlatform,
  AlumniContacts,
  CareerEntry,
  PersonItem,
  PersonProfile,
} from '../types';
import { resolveAdvisorGroup, SITE_CONFIG } from '../config/site';
import { SupportedLang } from '../i18n';
import { formatAcademicYear } from './format';
import { SanitizedSocialLink, sanitizeSocialContact } from './socialSanitize';

const THAI_DIGITS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'] as const;

export function toThaiNumerals(input: string | number): string {
  return String(input).replace(/\d/g, (d) => THAI_DIGITS[Number(d)] ?? d);
}

/**
 * Resolve advisor category ('teacher' vs 'student') with full backward compatibility
 * for legacy PersonItem records without an explicit advisorType field.
 */
export function resolveAdvisorType(
  person: Pick<PersonItem, 'advisorType' | 'advisorGroup' | 'position'>
): AdvisorType {
  if (person.advisorType === 'teacher' || person.advisorType === 'student') {
    return person.advisorType;
  }
  const group = resolveAdvisorGroup(person);
  if (group === 'experienced_student') {
    return 'student';
  }
  return 'teacher';
}

export function getCurrentAcademicYearTH(): number {
  const parsed = parseInt(SITE_CONFIG.currentAcademicYearTH || '', 10);
  if (!isNaN(parsed) && parsed > 2400) return parsed;
  return new Date().getFullYear() + 543;
}

/**
 * Count distinct Buddhist academic years spanned by a person's career entries.
 */
export function computeUniqueCareerYears(
  career?: CareerEntry[] | null,
  currentYearTH: number = getCurrentAcademicYearTH()
): number {
  if (!career || career.length === 0) return 0;
  const years = new Set<number>();

  for (const entry of career) {
    const start = Number(entry.fromYearTH);
    if (!Number.isFinite(start) || start < 2400 || start > currentYearTH + 5) {
      continue;
    }
    const rawEnd = entry.toYearTH ? Number(entry.toYearTH) : currentYearTH;
    const end = Number.isFinite(rawEnd) ? Math.max(start, Math.min(rawEnd, currentYearTH + 2)) : start;
    // Cap span per entry at 50 years defensively
    const cappedEnd = Math.min(end, start + 50);
    for (let y = start; y <= cappedEnd; y++) {
      years.add(y);
    }
  }

  return years.size;
}

export function sortCareerDescending(entries?: CareerEntry[] | null): CareerEntry[] {
  if (!entries || entries.length === 0) return [];
  return [...entries].sort((a, b) => {
    const aCurrent = !a.toYearTH ? 1 : 0;
    const bCurrent = !b.toYearTH ? 1 : 0;
    if (aCurrent !== bCurrent) return bCurrent - aCurrent;

    const endDiff = (b.toYearTH || b.fromYearTH) - (a.toYearTH || a.fromYearTH);
    if (endDiff !== 0) return endDiff;

    return (b.fromYearTH || 0) - (a.fromYearTH || 0);
  });
}

export function formatAcademicRange(
  fromYearTH: number,
  toYearTH: number | undefined,
  lang: SupportedLang,
  presentLabel: string
): string {
  const fromStr = formatAcademicYear(String(fromYearTH), lang);
  if (!toYearTH) {
    return `${fromStr}–${presentLabel}`;
  }
  if (toYearTH === fromYearTH) {
    return fromStr;
  }
  const toStr = formatAcademicYear(String(toYearTH), lang);
  return `${fromStr}–${toStr}`;
}

/**
 * Extract safe, allowlisted public social links strictly gated by publishContacts consent.
 */
export function buildSafePersonContactLinks(
  contacts?: AlumniContacts | null,
  publishContacts?: boolean
): SanitizedSocialLink[] {
  if (!publishContacts || !contacts) return [];
  const platforms: AlumniContactPlatform[] = ['instagram', 'facebook', 'line', 'tiktok'];
  const list: SanitizedSocialLink[] = [];
  for (const p of platforms) {
    const sanitized = sanitizeSocialContact(p, contacts[p]);
    if (sanitized) list.push(sanitized);
  }
  return list;
}

/**
 * Resolve experience years displayed on public advisor cards from either the synced
 * PersonItem.experienceYears field or a cached/loaded PersonProfile.
 */
export function resolveDisplayedExperienceYears(
  person: Pick<PersonItem, 'experienceYears'>,
  profile?: PersonProfile | null
): number {
  if (profile?.career && profile.career.length > 0) {
    const computed = computeUniqueCareerYears(profile.career);
    if (computed > 0) return computed;
  }
  return typeof person.experienceYears === 'number' && person.experienceYears > 0
    ? person.experienceYears
    : 0;
}
