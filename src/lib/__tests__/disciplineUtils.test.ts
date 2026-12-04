/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Run with: npx tsx src/lib/__tests__/disciplineUtils.test.ts
 */

import assert from 'node:assert/strict';
import {
  academicYearOf,
  computeRecountUpdates,
  DEFAULT_DISCIPLINE_RULES,
  formatClassShort,
  formatClassThai,
  formatCutoffTimeThai,
  formatFullName,
  formatThaiDisplayDate,
  formatThaiShortDate,
  getAcademicYearMonths,
  levenshtein,
  monthKeyOf,
  nameKeyOf,
  normalizeThaiName,
  resolveDisciplineRule,
  thaiMonthFull,
  toThaiDigits,
} from '../disciplineUtils';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Running disciplineUtils unit tests...');

test('toThaiDigits converts all Arabic numerals to Thai numerals', () => {
  assert.equal(toThaiDigits('07:50'), '๐๗:๕๐');
  assert.equal(toThaiDigits(2569), '๒๕๖๙');
  assert.equal(toThaiDigits('ม.3/12'), 'ม.๓/๑๒');
});

test('thaiMonthFull returns full Thai month names', () => {
  assert.equal(thaiMonthFull(1), 'มกราคม');
  assert.equal(thaiMonthFull(5), 'พฤษภาคม');
  assert.equal(thaiMonthFull(11), 'พฤศจิกายน');
  assert.equal(thaiMonthFull(12), 'ธันวาคม');
  assert.equal(thaiMonthFull(0), '');
  assert.equal(thaiMonthFull(13), '');
});

test('formatThaiShortDate and formatThaiDisplayDate format correctly', () => {
  assert.equal(formatThaiShortDate('2026-11-04'), '๔ พ.ย. ๖๙');
  assert.equal(formatThaiShortDate('2027-03-10'), '๑๐ มี.ค. ๗๐');
  assert.equal(formatThaiDisplayDate('2026-11-04'), '4 พ.ย. 2569');
  assert.equal(formatCutoffTimeThai('07:50'), '๐๗.๕๐ น.');
});

test('academicYearOf handles cross-year boundary (March vs May)', () => {
  const start = { month: 5, day: 16 };
  assert.equal(academicYearOf('2026-11-04', start), 2569);
  assert.equal(academicYearOf('2027-03-10', start), 2569);
  assert.equal(academicYearOf('2026-05-15', start), 2568);
  assert.equal(academicYearOf('2026-05-16', start), 2569);
  assert.equal(academicYearOf('2027-04-30', start), 2569);
  assert.equal(academicYearOf('2027-05-16', start), 2570);
});

test('monthKeyOf returns Buddhist Era YYYY-MM', () => {
  assert.equal(monthKeyOf('2026-11-04'), '2569-11');
  assert.equal(monthKeyOf('2027-03-10'), '2570-03');
  assert.equal(monthKeyOf('2026-05-16'), '2569-05');
});

test('getAcademicYearMonths lists 12 months from start month across B.E. year boundary', () => {
  const months = getAcademicYearMonths(2569, { month: 5, day: 16 });
  assert.equal(months.length, 12);
  assert.equal(months[0].monthKey, '2569-05');
  assert.equal(months[6].monthKey, '2569-11');
  assert.equal(months[7].monthKey, '2569-12');
  assert.equal(months[8].monthKey, '2570-01');
  assert.equal(months[11].monthKey, '2570-04');
});

test('normalizeThaiName strips zero-width chars, collapses spaces, trims, and normalizes NFC', () => {
  assert.equal(normalizeThaiName('  สมชาย\u200B   ใจดี\uFEFF  '), 'สมชาย ใจดี');
  // Sara Am decomposed form (\u0E4D\u0E32) vs NFC (\u0E33)
  assert.equal(normalizeThaiName('นา\u0E4D\u0E32'), normalizeThaiName('นา\u0E33'));
});

test('nameKeyOf excludes prefix so เด็กหญิง and นางสาว match', () => {
  const k1 = nameKeyOf('สมหญิง', 'รักเรียน');
  const k2 = nameKeyOf('  สมหญิง\u200B ', ' รักเรียน ');
  assert.equal(k1, k2);
  assert.equal(k1, 'สมหญิง รักเรียน');
});

test('levenshtein detects typos and similar names within distance <= 2', () => {
  assert.equal(levenshtein('สมชาย ใจดี', 'สมชาย ใจดี'), 0);
  assert.equal(levenshtein('สมชาย ใจดี', 'สมชาย ใจดิ'), 1);
  assert.equal(levenshtein('กิตติพงษ์ รักดี', 'กิตติพงศ์ รักดี'), 1);
  assert.equal(levenshtein('ณัฐพล สุขใจ', 'นัฐพล สุขใจ'), 1);
  assert.ok(levenshtein('สมชาย ใจดี', 'วิชัย มั่นคง') > 2);
});

test('formatFullName keeps prefix attached and exactly 2 non-breaking spaces before lastName', () => {
  const formatted = formatFullName('นาย', 'ตัวอย่าง', 'ใจดี');
  assert.equal(formatted, 'นายตัวอย่าง\u00A0\u00A0ใจดี');
  assert.equal(formatted.includes('\u00A0\u00A0'), true);
  assert.equal(formatFullName('เด็กหญิง', '  มานี ', ' มีนา '), 'เด็กหญิงมานี\u00A0\u00A0มีนา');
});

test('formatClassThai and formatClassShort format grade/room correctly', () => {
  assert.equal(formatClassThai(3, 2), 'ชั้นมัธยมศึกษาปีที่ ๓.๒');
  assert.equal(formatClassThai(4, 12), 'ชั้นมัธยมศึกษาปีที่ ๔.๑๒');
  assert.equal(formatClassShort(4, 5), 'ม.4/5');
});

test('resolveDisciplineRule matches offense tiers 1, 2, 3, and 4+', () => {
  assert.equal(resolveDisciplineRule(1, DEFAULT_DISCIPLINE_RULES).fromNo, 1);
  assert.equal(resolveDisciplineRule(1, DEFAULT_DISCIPLINE_RULES).points, 0);
  assert.equal(resolveDisciplineRule(2, DEFAULT_DISCIPLINE_RULES).guardianMustAttend, false);
  assert.equal(resolveDisciplineRule(3, DEFAULT_DISCIPLINE_RULES).points, 5);
  assert.equal(resolveDisciplineRule(3, DEFAULT_DISCIPLINE_RULES).guardianMustAttend, true);
  assert.equal(resolveDisciplineRule(4, DEFAULT_DISCIPLINE_RULES).fromNo, 4);
  assert.equal(resolveDisciplineRule(7, DEFAULT_DISCIPLINE_RULES).fromNo, 4);
});

test('computeRecountUpdates re-sequences correctly after delete, date edit, and merge', () => {
  // Initial 3 records out of order (simulating edited date or merged duplicate student)
  const { sorted, changed } = computeRecountUpdates([
    { id: 'r3', date: '2026-11-20', createdAt: '2026-11-20T08:00:00Z', seq: 2 },
    { id: 'r1', date: '2026-10-05', createdAt: '2026-10-05T07:55:00Z', seq: 1 },
    { id: 'r2', date: '2026-10-05', createdAt: '2026-10-05T08:10:00Z', seq: 9 },
  ]);
  assert.deepEqual(
    sorted.map((r) => [r.id, r.seq]),
    [
      ['r1', 1],
      ['r2', 2],
      ['r3', 3],
    ]
  );
  // Only r2 and r3 changed seq (r1 stayed 1)
  assert.deepEqual(changed, [
    { id: 'r2', nextSeq: 2 },
    { id: 'r3', nextSeq: 3 },
  ]);

  // Simulate deleting r2
  const afterDelete = computeRecountUpdates(sorted.filter((r) => r.id !== 'r2'));
  assert.deepEqual(
    afterDelete.sorted.map((r) => [r.id, r.seq]),
    [
      ['r1', 1],
      ['r3', 2],
    ]
  );
  assert.deepEqual(afterDelete.changed, [{ id: 'r3', nextSeq: 2 }]);
});

console.log(`\nAll ${passed} tests passed!`);
