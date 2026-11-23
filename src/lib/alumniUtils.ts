/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SupportedLang } from '../i18n';
import { Alumni } from '../types';
import { pick } from './l10n';

const REF_CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * สร้างรหัสอ้างอิงทำเนียบรุ่นหรือคำร้องในรูปแบบ AL-2569-XXXXXX หรือ REQ-2569-XXXXXX
 */
export function generateAlumniRefCode(
  yearTH = '2569',
  prefix: 'AL' | 'REQ' = 'AL'
): string {
  const cleanYear = String(yearTH || '2569').replace(/\D/g, '').slice(0, 4) || '2569';
  let randomPart = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * REF_CODE_CHARS.length);
    randomPart += REF_CODE_CHARS[idx];
  }
  return `${prefix}-${cleanYear}-${randomPart}`;
}

/**
 * จัดรูปแบบชื่อ–นามสกุลศิษย์เก่าตามภาษา (ภาษาไทยไม่มีช่องว่างหลังคำนำหน้าชื่อ)
 */
export function formatAlumniFullName(
  alumni: Pick<Alumni, 'prefix' | 'firstName' | 'lastName'>,
  lang: SupportedLang = 'th'
): string {
  const prefixText = pick(alumni.prefix, lang).text;
  const firstText = pick(alumni.firstName, lang).text;
  const lastText = pick(alumni.lastName, lang).text;

  if (lang === 'th') {
    return `${prefixText}${firstText} ${lastText}`.trim();
  }
  return [prefixText, firstText, lastText].filter(Boolean).join(' ').trim();
}

/**
 * จัดมาตรฐานชื่อห้องเรียนให้สะอาด ไม่มีช่องว่างหัวท้ายหรือช่องว่างซ้ำ
 */
export function normalizeClassroomTag(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function isM3Classroom(room: string): boolean {
  const r = room.trim().toLowerCase();
  return /^(ม\.?\s*3|m\.?\s*3|3)([./\s]|$)/.test(r);
}

export function isM6Classroom(room: string): boolean {
  const r = room.trim().toLowerCase();
  return /^(ม\.?\s*6|m\.?\s*6|6)([./\s]|$)/.test(r);
}

export function sortClassrooms(rooms: string[]): string[] {
  const collator = new Intl.Collator('th', { numeric: true });
  return [...rooms].sort((a, b) => {
    const rank = (r: string) => (isM3Classroom(r) ? 0 : isM6Classroom(r) ? 1 : 2);
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return collator.compare(a, b);
  });
}

/**
 * คืนรายการห้องเรียนทั้งหมดของศิษย์เก่า (ม.3 และ ม.6) โดยไม่ซ้ำกัน
 */
export function getAlumniDisplayRooms(
  alumni: Pick<Alumni, 'classroom' | 'classroomM3'>
): string[] {
  const list: string[] = [];
  const m3 = (alumni.classroomM3 || '').trim();
  const main = (alumni.classroom || '').trim();
  if (m3) list.push(m3);
  if (main && main !== m3) list.push(main);
  return list;
}

