/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowSquareOut, FileDoc, FilePdf, Info, Printer } from '@phosphor-icons/react';
import { DisciplineSettings, LateRecord } from '../../../types';
import {
  getAcademicYearMonths,
  getTodayISODate,
  parseISODateParts,
} from '../../../lib/disciplineUtils';
import { loadLateRecordsByMonthKey } from '../../../lib/disciplineService';
import {
  DisciplineReportMode,
  downloadDisciplineReportPdf,
} from '../../../lib/disciplinePdf';
import { downloadDisciplineReportWord } from '../../../lib/disciplineWord';
import { DisciplineReportSheet } from './DisciplineReportSheet';

interface DisciplineReportTabProps {
  settings: DisciplineSettings;
  currentAcademicYear: number;
  availableYears: number[];
}

export const DisciplineReportTab: React.FC<DisciplineReportTabProps> = ({
  settings,
  currentAcademicYear,
  availableYears,
}) => {
  const todayParts = useMemo(() => parseISODateParts(getTodayISODate()), []);
  const [selectedAY, setSelectedAY] = useState<number>(currentAcademicYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(todayParts.month);
  const [mode, setMode] = useState<DisciplineReportMode>('standard');
  const [showOnScreenChips, setShowOnScreenChips] = useState(false);
  const [showSignatureBlock, setShowSignatureBlock] = useState(false);

  const [records, setRecords] = useState<LateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingWord, setDownloadingWord] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const monthsInYear = useMemo(
    () => getAcademicYearMonths(selectedAY, settings.academicYearStart),
    [selectedAY, settings.academicYearStart]
  );

  const activeMonthInfo = useMemo(
    () => monthsInYear.find((m) => m.month === selectedMonth) || monthsInYear[0],
    [monthsInYear, selectedMonth]
  );

  useEffect(() => {
    if (!activeMonthInfo) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    loadLateRecordsByMonthKey(activeMonthInfo.monthKey)
      .then((list) => {
        if (active) setRecords(list);
      })
      .catch((err) => {
        console.error('Failed to load monthly report records:', err);
        if (active) setErrorMsg('ไม่สามารถโหลดข้อมูลรายงานประจำเดือนนี้ได้');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeMonthInfo?.monthKey]);

  const handleDownloadPdf = async () => {
    if (!activeMonthInfo) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      await downloadDisciplineReportPdf({
        settings,
        academicYearTH: selectedAY,
        month: activeMonthInfo.month,
        yearTH: activeMonthInfo.yearTH,
        records,
        mode,
        showSignatureBlock,
      });
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      setErrorMsg('สร้างไฟล์ PDF ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือใช้ปุ่มเปิดหน้าพิมพ์แทน');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadWord = async () => {
    if (!activeMonthInfo) return;
    setDownloadingWord(true);
    setErrorMsg(null);
    try {
      await downloadDisciplineReportWord({
        settings,
        academicYearTH: selectedAY,
        month: activeMonthInfo.month,
        yearTH: activeMonthInfo.yearTH,
        records,
        mode,
        showSignatureBlock,
      });
    } catch (err) {
      console.error('Failed to generate Word file:', err);
      setErrorMsg('สร้างไฟล์ Word (.docx) ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setDownloadingWord(false);
    }
  };

  const printUrl = `/admin/discipline/report/print?ay=${selectedAY}&m=${activeMonthInfo.month}&mode=${mode}${
    showSignatureBlock ? '&sig=1' : '&sig=0'
  }`;

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <section className="bg-surface-elevated border border-gold-border/25 rounded-sm p-4 sm:p-5 shadow-editorial-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs flex-1">
            <div>
              <label htmlFor="report-ay" className="block font-semibold text-heading mb-1">
                ปีการศึกษา
              </label>
              <select
                id="report-ay"
                value={selectedAY}
                onChange={(e) => setSelectedAY(Number(e.target.value))}
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    ปีการศึกษา {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-month" className="block font-semibold text-heading mb-1">
                เดือนที่ต้องการพิมพ์
              </label>
              <select
                id="report-month"
                value={activeMonthInfo.month}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              >
                {monthsInYear.map((m) => (
                  <option key={m.monthKey} value={m.month}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block font-semibold text-heading mb-1">รูปแบบเอกสาร</span>
              <div className="grid grid-cols-2 border border-gold-border/30 rounded-sm overflow-hidden bg-surface">
                <button
                  type="button"
                  onClick={() => setMode('standard')}
                  aria-pressed={mode === 'standard'}
                  className={`px-2 py-2 text-[11px] font-medium transition-colors cursor-pointer ${
                    mode === 'standard'
                      ? 'bg-brand text-brand-contrast'
                      : 'text-text-muted hover:text-heading hover:bg-bg-alt'
                  }`}
                >
                  ตามตัวอย่าง (3 ช่อง)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('detailed')}
                  aria-pressed={mode === 'detailed'}
                  className={`px-2 py-2 text-[11px] font-medium border-l border-gold-border/25 transition-colors cursor-pointer ${
                    mode === 'detailed'
                      ? 'bg-brand text-brand-contrast'
                      : 'text-text-muted hover:text-heading hover:bg-bg-alt'
                  }`}
                >
                  แบบละเอียด (6 ช่อง)
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading || downloadingPdf || downloadingWord}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-brand text-brand-contrast text-xs font-semibold rounded-sm hover:bg-brand-hover transition-colors shadow-sm cursor-pointer disabled:opacity-60"
            >
              <FilePdf size={17} weight="bold" />
              <span>{downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}</span>
            </button>

            <button
              type="button"
              disabled={loading || downloadingWord || downloadingPdf}
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-gold-border/35 bg-surface text-heading text-xs font-medium rounded-sm hover:bg-brand-soft hover:text-accent transition-colors cursor-pointer disabled:opacity-60"
            >
              <FileDoc size={17} />
              <span>{downloadingWord ? 'กำลังสร้าง Word...' : 'ดาวน์โหลด Word'}</span>
            </button>

            <Link
              to={printUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 border border-gold-border/35 bg-surface text-heading text-xs font-medium rounded-sm hover:bg-brand-soft hover:text-accent transition-colors"
            >
              <Printer size={16} />
              <span>หน้าพิมพ์</span>
              <ArrowSquareOut size={13} className="opacity-75" />
            </Link>
          </div>
        </div>

        {/* Options & Font Notice */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-gold-border/15 text-[11px] text-text-muted">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSignatureBlock}
                onChange={(e) => setShowSignatureBlock(e.target.checked)}
                className="accent-[var(--color-brand)]"
              />
              <span>แสดงช่องลงนามท้ายรายงาน</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOnScreenChips}
                onChange={(e) => setShowOnScreenChips(e.target.checked)}
                className="accent-[var(--color-brand)]"
              />
              <span>แสดงเครื่องหมายแจ้งเตือนบนหน้าจอตัวอย่าง (ไม่พิมพ์ลงกระดาษ/PDF)</span>
            </label>
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] text-text-muted">
            <Info size={14} className="text-gold-text shrink-0" />
            <span>TH Sarabun PSK (18pt / 16pt) · ขอบกระดาษ บน 2.5 ซ้าย 3 ล่าง 2 ขวา 2 ซม.</span>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div role="alert" className="p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm">
          {errorMsg}
        </div>
      )}

      {/* A4 Scrollable Preview Frame */}
      <section className="bg-bg-alt border border-gold-border/25 rounded-sm p-3 sm:p-6 overflow-x-auto">
        {loading ? (
          <div className="py-16 text-center text-xs text-text-muted">
            กำลังจัดเตรียมตัวอย่างรายงานเดือน{activeMonthInfo.label}...
          </div>
        ) : (
          <div className="min-w-[210mm]">
            <DisciplineReportSheet
              settings={settings}
              academicYearTH={selectedAY}
              month={activeMonthInfo.month}
              yearTH={activeMonthInfo.yearTH}
              records={records}
              mode={mode}
              showOnScreenChips={showOnScreenChips}
              showSignatureBlock={showSignatureBlock}
            />
          </div>
        )}
      </section>
    </div>
  );
};
