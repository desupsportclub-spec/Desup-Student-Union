/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DisciplineAcademicYearStart,
  DisciplineRule,
  DisciplineSettings,
  LateRecord,
  LateStudentPrefix,
} from '../types';

export const LATE_STUDENT_PREFIXES: LateStudentPrefix[] = [
  'เด็กชาย',
  'เด็กหญิง',
  'นาย',
  'นางสาว',
];

/**
 * หมายเหตุ: ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน
 * ระดับความผิด: การเข้าแถวสายนับเป็นความผิดขั้นเบา ข้อ ๒๐.๑ ตามระเบียบโรงเรียน
 */
export const DEFAULT_DISCIPLINE_RULES: DisciplineRule[] = [
  {
    fromNo: 1,
    measureText: 'ว่ากล่าวตักเตือนโดยวาจา และแจ้งให้ผู้ปกครองทราบเป็นลายลักษณ์อักษร',
    points: 0,
    guardianMustAttend: false,
  },
  {
    fromNo: 2,
    measureText: 'ว่ากล่าวตักเตือนเป็นลายลักษณ์อักษร และแจ้งให้ผู้ปกครองทราบเป็นลายลักษณ์อักษร',
    points: 0,
    guardianMustAttend: false,
  },
  {
    fromNo: 3,
    measureText: 'ทำทัณฑ์บน',
    points: 5, // ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน
    guardianMustAttend: true,
  },
  {
    fromNo: 4,
    measureText: 'ทำกิจกรรมเพื่อปรับเปลี่ยนพฤติกรรม',
    points: 5, // ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน
    guardianMustAttend: true,
  },
];

export const DEFAULT_ACADEMIC_YEAR_START: DisciplineAcademicYearStart = {
  month: 5,
  day: 16,
};

/**
 * ค่าเริ่มต้นของ settings/discipline
 * ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน
 */
export const DEFAULT_DISCIPLINE_SETTINGS: DisciplineSettings = {
  cutoffTime: '07:50',
  academicYearStart: { ...DEFAULT_ACADEMIC_YEAR_START },
  levels: [1, 2, 3, 4, 5, 6],
  maxRoom: 15,
  rules: DEFAULT_DISCIPLINE_RULES.map((r) => ({ ...r })),
  reportTitle: 'รายชื่อนักเรียนเข้าแถวสายหลังเวลา',
};

const THAI_DIGITS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'] as const;

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

/**
 * แปลงเลขอารบิก (0-9) ทั้งหมดในข้อความเป็นเลขไทย (๐-๙)
 */
export function toThaiDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => THAI_DIGITS[Number(d)]);
}

/**
 * แปลงสตริง YYYY-MM-DD (ค.ศ.) หรือ Date เป็น { year, month (1-12), day (1-31) } แบบไม่เพี้ยนตาม timezone
 */
export function parseISODateParts(
  date: string | Date
): { year: number; month: number; day: number } {
  if (typeof date === 'string') {
    const match = date.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
      };
    }
    const parsed = new Date(date);
    if (!Number.isNaN(parsed.getTime())) {
      return {
        year: parsed.getFullYear(),
        month: parsed.getMonth() + 1,
        day: parsed.getDate(),
      };
    }
    throw new Error(`Invalid date string: "${date}"`);
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

/**
 * คืนค่าวันที่ปัจจุบันในรูปแบบ YYYY-MM-DD ตามเวลาท้องถิ่น
 */
export function getTodayISODate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * คืนชื่อเดือนภาษาไทยแบบเต็ม (1 = มกราคม ... 12 = ธันวาคม)
 */
export function thaiMonthFull(month: number): string {
  const idx = Math.floor(month) - 1;
  if (idx < 0 || idx >= THAI_MONTHS_FULL.length) return '';
  return THAI_MONTHS_FULL[idx];
}

/**
 * คืนชื่อเดือนภาษาไทยแบบย่อ (1 = ม.ค. ... 12 = ธ.ค.)
 */
export function thaiMonthShort(month: number): string {
  const idx = Math.floor(month) - 1;
  if (idx < 0 || idx >= THAI_MONTHS_SHORT.length) return '';
  return THAI_MONTHS_SHORT[idx];
}

/**
 * รูปแบบวันที่ย่อเลขไทยสำหรับรายงานพิมพ์ เช่น "๔ พ.ย. ๖๙"
 */
export function formatThaiShortDate(date: string | Date): string {
  const { year, month, day } = parseISODateParts(date);
  const yearTH = year + 543;
  const year2 = String(yearTH).slice(-2);
  return `${toThaiDigits(day)} ${thaiMonthShort(month)} ${toThaiDigits(year2)}`;
}

/**
 * รูปแบบวันที่ย่อเลขอารบิกสำหรับหน้าจอแอดมิน เช่น "4 พ.ย. 2569"
 */
export function formatThaiDisplayDate(date: string | Date): string {
  const { year, month, day } = parseISODateParts(date);
  return `${day} ${thaiMonthShort(month)} ${year + 543}`;
}

/**
 * แปลงเวลา cutoffTime เช่น "07:50" เป็นรูปแบบรายงานเลขไทย "๐๗.๕๐ น."
 */
export function formatCutoffTimeThai(cutoffTime: string): string {
  const normalized = (cutoffTime || '07:50').trim().replace(':', '.');
  return `${toThaiDigits(normalized)} น.`;
}

/**
 * คำนวณปีการศึกษา (พ.ศ.) ของวันที่ที่กำหนด
 * ค่าเริ่มต้น academicYearStart = { month: 5, day: 16 }
 * ตัวอย่าง: 4 พ.ย. 2569 (2026-11-04) -> 2569, 10 มี.ค. 2570 (2027-03-10) -> 2569
 */
export function academicYearOf(
  date: string | Date,
  academicYearStart: DisciplineAcademicYearStart = DEFAULT_ACADEMIC_YEAR_START
): number {
  const { year, month, day } = parseISODateParts(date);
  const yearTH = year + 543;
  const startMonth = academicYearStart.month || 5;
  const startDay = academicYearStart.day || 16;

  if (month > startMonth || (month === startMonth && day >= startDay)) {
    return yearTH;
  }
  return yearTH - 1;
}

/**
 * คืนค่า monthKey รูปแบบ YYYY-MM แบบ พ.ศ. เช่น "2569-11" เพื่อ query ด้วย equality เดียว
 */
export function monthKeyOf(date: string | Date): string {
  const { year, month } = parseISODateParts(date);
  const yearTH = year + 543;
  return `${yearTH}-${String(month).padStart(2, '0')}`;
}

/**
 * คืนรายการ 12 เดือนที่อยู่ในปีการศึกษาที่ระบุ (เรียงจากเดือนเริ่มปีการศึกษา)
 */
export function getAcademicYearMonths(
  academicYearTH: number,
  academicYearStart: DisciplineAcademicYearStart = DEFAULT_ACADEMIC_YEAR_START
): Array<{ month: number; yearTH: number; monthKey: string; label: string; shortLabel: string }> {
  const startMonth = Math.min(12, Math.max(1, academicYearStart.month || 5));
  const result: Array<{
    month: number;
    yearTH: number;
    monthKey: string;
    label: string;
    shortLabel: string;
  }> = [];

  for (let i = 0; i < 12; i++) {
    const m = ((startMonth - 1 + i) % 12) + 1;
    const yTH = m >= startMonth ? academicYearTH : academicYearTH + 1;
    const monthKey = `${yTH}-${String(m).padStart(2, '0')}`;
    result.push({
      month: m,
      yearTH: yTH,
      monthKey,
      label: `${thaiMonthFull(m)} ${yTH}`,
      shortLabel: `${thaiMonthShort(m)} ${String(yTH).slice(-2)}`,
    });
  }
  return result;
}

const ZERO_WIDTH_REGEX = /[\u200B-\u200D\u2060\uFEFF]/g;

/**
 * ปรับรูปข้อความชื่อภาษาไทย: ลบอักขระความกว้างศูนย์ แปลง Unicode NFC ยุบช่องว่างซ้ำ ตัดขอบ
 */
export function normalizeThaiName(str: string): string {
  return String(str || '')
    .replace(ZERO_WIDTH_REGEX, '')
    .normalize('NFC')
    .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, '$1\u0E33')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * สร้าง nameKey จากชื่อ + นามสกุล (ไม่รวมคำนำหน้า เพื่อให้ เด็กหญิง/นางสาว ของคนเดียวกันผูกกัน)
 */
export function nameKeyOf(firstName: string, lastName: string): string {
  const first = normalizeThaiName(firstName).toLowerCase();
  const last = normalizeThaiName(lastName).toLowerCase();
  return `${first} ${last}`.trim();
}

/**
 * ตัดวรรณยุกต์และเครื่องหมายบน/ล่างบางส่วนของภาษาไทย สำหรับช่วยค้นหา autocomplete
 */
export function stripThaiToneMarks(str: string): string {
  return normalizeThaiName(str)
    .replace(/[\u0E47-\u0E4E]/g, '')
    .toLowerCase();
}

/**
 * คำนวณระยะแก้ไข Levenshtein ระหว่าง 2 สตริง (นับตาม Unicode code points)
 */
export function levenshtein(a: string, b: string): number {
  const s = Array.from(normalizeThaiName(a).toLowerCase());
  const t = Array.from(normalizeThaiName(b).toLowerCase());
  const m = s.length;
  const n = t.length;

  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n];
}

/**
 * จัดรูปแบบชื่อ-สกุล: คำนำหน้าติดชื่อ แล้วเว้นวรรค 2 ช่อง (\u00A0\u00A0) ก่อนนามสกุล
 * เพื่อคงช่องว่าง 2 ช่องทั้งบนหน้าจอและตอนพิมพ์
 */
export function formatFullName(prefix: string, firstName: string, lastName: string): string {
  const p = normalizeThaiName(prefix);
  const f = normalizeThaiName(firstName);
  const l = normalizeThaiName(lastName);
  return `${p}${f}\u00A0\u00A0${l}`;
}

/**
 * จัดรูปแบบชั้นเรียนภาษาไทยเต็มเป็นเลขไทยสำหรับรายงานพิมพ์ เช่น "ชั้นมัธยมศึกษาปีที่ ๓.๒"
 */
export function formatClassThai(level: number, room: number): string {
  return `ชั้นมัธยมศึกษาปีที่ ${toThaiDigits(level)}.${toThaiDigits(room)}`;
}

/**
 * จัดรูปแบบชั้นเรียนแบบย่อสำหรับหน้าจอแอดมิน เช่น "ม.4/5"
 */
export function formatClassShort(level: number, room: number): string {
  return `ม.${level}/${room}`;
}

/**
 * คืนมาตรการตามระเบียบที่ตรงกับลำดับครั้ง seq (เลือก rule ที่มี fromNo มากที่สุดที่ <= seq)
 */
export function resolveDisciplineRule(
  seq: number,
  rules: DisciplineRule[] = DEFAULT_DISCIPLINE_RULES
): DisciplineRule {
  const list = rules.length > 0 ? rules : DEFAULT_DISCIPLINE_RULES;
  const sorted = [...list].sort((a, b) => a.fromNo - b.fromNo);
  let matched = sorted[0];
  for (const rule of sorted) {
    if (seq >= rule.fromNo) {
      matched = rule;
    } else {
      break;
    }
  }
  return matched;
}

/**
 * เรียงลำดับเรคอร์ดและคำนวณ seq ใหม่ (1, 2, 3...) พร้อมคืนเฉพาะรายการที่ seq เปลี่ยน
 * เรียงตาม date จากน้อยไปมาก -> createdAt จากน้อยไปมาก -> id เพื่อความแน่นอน
 */
export function computeRecountUpdates<
  T extends Pick<LateRecord, 'id' | 'date' | 'createdAt' | 'seq'>
>(records: T[]): { sorted: T[]; changed: Array<{ id: string; nextSeq: number }> } {
  const sorted = [...records]
    .sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      const createdCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
      if (createdCmp !== 0) return createdCmp;
      return (a.id || '').localeCompare(b.id || '');
    })
    .map((rec, index) => ({
      ...rec,
      seq: index + 1,
    }));

  const originalSeqById = new Map<string, number>();
  for (const rec of records) {
    if (rec.id) originalSeqById.set(rec.id, rec.seq);
  }

  const changed: Array<{ id: string; nextSeq: number }> = [];
  for (const rec of sorted) {
    if (rec.id && originalSeqById.get(rec.id) !== rec.seq) {
      changed.push({ id: rec.id, nextSeq: rec.seq });
    }
  }

  return { sorted, changed };
}
