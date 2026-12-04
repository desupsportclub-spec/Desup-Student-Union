/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { DisciplineSettings, LateRecord } from '../../../types';
import {
  formatClassThai,
  formatFullName,
  formatThaiShortDate,
  resolveDisciplineRule,
  thaiMonthFull,
  toThaiDigits,
} from '../../../lib/disciplineUtils';
import {
  buildReportHeadingLine,
  DisciplineReportMode,
} from '../../../lib/disciplinePdf';
import { OffenseChip } from './OffenseChip';

interface DisciplineReportSheetProps {
  settings: DisciplineSettings;
  academicYearTH: number;
  month: number;
  yearTH: number;
  records: LateRecord[];
  /** 'standard' = 3 คอลัมน์ตามเอกสารตัวอย่างโรงเรียน | 'detailed' = 6 คอลัมน์พร้อมครั้งที่/หมายเหตุ/สรุป */
  mode?: DisciplineReportMode;
  /** แสดงเครื่องหมายแจ้งเตือนครั้งที่ 2+ เฉพาะบนหน้าจอ (ซ่อนด้วย print:hidden เสมอ) */
  showOnScreenChips?: boolean;
  showSignatureBlock?: boolean;
}

/**
 * แผ่นรายงาน A4 รายเดือนสำหรับพิมพ์ (TH Sarabun PSK หัวข้อ 18pt เนื้อหา 16pt)
 * - ใช้ฟอนต์ TH Sarabun PSK แท้ (ฝังใน public/fonts/)
 * - ใช้เลขไทยทั้งหมด และเว้นวรรคหน้าสกุล 2 non-breaking spaces (\u00A0\u00A0)
 * - หัวตาราง (thead) ทำซ้ำอัตโนมัติทุกหน้าเมื่อพิมพ์หลายหน้า
 * - ไม่มีเครื่องหมายแจ้งเตือนต่อท้ายชื่อในงานพิมพ์
 */
export const DisciplineReportSheet: React.FC<DisciplineReportSheetProps> = ({
  settings,
  academicYearTH,
  month,
  yearTH,
  records,
  mode = 'standard',
  showOnScreenChips = false,
  showSignatureBlock = false,
}) => {
  const uniqueStudentsCount = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      set.add(r.studentId);
    }
    return set.size;
  }, [records]);

  const distinctDaysCount = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      set.add(r.date);
    }
    return set.size;
  }, [records]);

  const monthTitle = thaiMonthFull(month);
  const headingLine1 = buildReportHeadingLine(settings);
  const headingLine2 = `ประจำเดือน${monthTitle} พ.ศ. ${toThaiDigits(yearTH)}`;

  return (
    <article className="discipline-report-sheet shadow-editorial border border-gold-border/30">
      {/* หัวรายงาน 18pt ตัวหนา */}
      <header>
        <h1 className="discipline-report-heading">{headingLine1}</h1>
        <p
          className={`discipline-report-subheading ${
            mode === 'detailed' ? 'discipline-report-subheading--compact' : ''
          }`}
        >
          {headingLine2}
        </p>
        {mode === 'detailed' && (
          <p className="discipline-report-meta">
            ปีการศึกษา {toThaiDigits(academicYearTH)} · โรงเรียนสาธิตมหาวิทยาลัยพะเยา · ฝ่ายวินัยนักเรียน องค์การนักเรียน
          </p>
        )}
      </header>

      {/* โหมดมาตรฐาน: 3 คอลัมน์ตรงตามเอกสารตัวอย่างโรงเรียน (วันที่ | ชื่อ - สกุล | ระดับชั้น) */}
      {mode === 'standard' ? (
        <table className="discipline-report-table">
          <colgroup>
            <col style={{ width: '16%' }} />
            <col style={{ width: '51%' }} />
            <col style={{ width: '33%' }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">วันที่</th>
              <th scope="col">ชื่อ - สกุล</th>
              <th scope="col">ระดับชั้น</th>
            </tr>
          </thead>
          <tbody>
            {records.length === 0 ? (
              <tr>
                <td colSpan={3} className="text-center py-8">
                  ไม่มีรายการนักเรียนเข้าแถวสายในเดือน{monthTitle} พ.ศ. {toThaiDigits(yearTH)}
                </td>
              </tr>
            ) : (
              records.map((rec, idx) => {
                const prevDate = idx > 0 ? records[idx - 1].date : null;
                const isFirstOfDate = rec.date !== prevDate;
                const s = rec.studentSnapshot;
                const rule = showOnScreenChips
                  ? resolveDisciplineRule(rec.seq, settings.rules)
                  : null;

                return (
                  <tr key={rec.id || `${rec.date}-${idx}`}>
                    <td className="text-center whitespace-nowrap">
                      {isFirstOfDate ? formatThaiShortDate(rec.date) : '\u00A0'}
                    </td>
                    <td className="text-left">
                      <span>{formatFullName(s.prefix, s.firstName, s.lastName)}</span>
                      {showOnScreenChips && rec.seq >= 2 && (
                        <OffenseChip
                          seq={rec.seq}
                          guardianMustAttend={Boolean(rule?.guardianMustAttend)}
                          compact
                          className="ml-1.5"
                        />
                      )}
                    </td>
                    <td className="text-left whitespace-nowrap">
                      {formatClassThai(s.level, s.room)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      ) : (
        /* โหมดละเอียด: 6 คอลัมน์พร้อมลำดับที่ ครั้งที่สะสม และหมายเหตุ */
        <table className="discipline-report-table discipline-report-table--detailed">
          <colgroup>
            <col style={{ width: '15%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '34%' }} />
            <col style={{ width: '25%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '13%' }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">วัน/เดือน/ปี</th>
              <th scope="col">ที่</th>
              <th scope="col">ชื่อ - สกุล</th>
              <th scope="col">ระดับชั้น</th>
              <th scope="col">ครั้งที่</th>
              <th scope="col">หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>
            {records.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8">
                  ไม่มีรายการนักเรียนเข้าแถวสายในเดือน{monthTitle} พ.ศ. {toThaiDigits(yearTH)}
                </td>
              </tr>
            ) : (
              records.map((rec, idx) => {
                const prevDate = idx > 0 ? records[idx - 1].date : null;
                const nextDate = idx < records.length - 1 ? records[idx + 1].date : null;
                const isFirstOfDate = rec.date !== prevDate;
                const hasNextSameDate = rec.date === nextDate;

                const dateCellClasses = [
                  'text-center whitespace-nowrap',
                  !isFirstOfDate ? 'date-cell-continue' : '',
                  hasNextSameDate ? 'date-cell-has-next' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                const s = rec.studentSnapshot;
                const rule = showOnScreenChips
                  ? resolveDisciplineRule(rec.seq, settings.rules)
                  : null;

                return (
                  <tr key={rec.id || `${rec.date}-${idx}`}>
                    <td className={dateCellClasses}>
                      {isFirstOfDate ? formatThaiShortDate(rec.date) : '\u00A0'}
                    </td>
                    <td className="text-center">{toThaiDigits(idx + 1)}</td>
                    <td className="text-left">
                      <span>{formatFullName(s.prefix, s.firstName, s.lastName)}</span>
                      {showOnScreenChips && rec.seq >= 2 && (
                        <OffenseChip
                          seq={rec.seq}
                          guardianMustAttend={Boolean(rule?.guardianMustAttend)}
                          compact
                          className="ml-1.5"
                        />
                      )}
                    </td>
                    <td className="text-left">{formatClassThai(s.level, s.room)}</td>
                    <td className="text-center">{toThaiDigits(rec.seq)}</td>
                    <td className="text-left">{rec.note ? rec.note : ''}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      )}

      {/* ท้ายตาราง (สรุปเฉพาะโหมดละเอียด · ช่องลงนามแสดงเมื่อเปิดเลือก) */}
      {(mode === 'detailed' || showSignatureBlock) && (
        <footer className="discipline-report-footer">
          {mode === 'detailed' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="m-0">
                <strong>สรุปประจำเดือน{monthTitle}:</strong> รวมทั้งหมด{' '}
                {toThaiDigits(records.length)} รายการ · นักเรียน {toThaiDigits(uniqueStudentsCount)} คน ·{' '}
                จำนวน {toThaiDigits(distinctDaysCount)} วันที่มีการบันทึก
              </p>
              <p className="m-0 text-[13pt]">
                (ความผิดขั้นเบา ข้อ ๒๐.๑ · นับสะสมทั้งปีการศึกษา {toThaiDigits(academicYearTH)})
              </p>
            </div>
          )}

          {showSignatureBlock && (
            <div className="discipline-report-signatures">
              <div>
                <p className="m-0">ลงชื่อ........................................................ผู้บันทึก</p>
                <p className="m-0">(........................................................)</p>
                <p className="m-0">ฝ่ายวินัยนักเรียน องค์การนักเรียน</p>
              </div>
              <div>
                <p className="m-0">ลงชื่อ........................................................ผู้รับรอง</p>
                <p className="m-0">(........................................................)</p>
                <p className="m-0">ครูที่ปรึกษาองค์การนักเรียน / งานกิจการนักเรียน</p>
              </div>
            </div>
          )}
        </footer>
      )}
    </article>
  );
};
