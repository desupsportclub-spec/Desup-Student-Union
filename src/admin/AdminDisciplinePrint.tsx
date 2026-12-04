/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileDoc, FilePdf, Printer } from '@phosphor-icons/react';
import { useAdminAuth } from './AdminAuthContext';
import { AdminLogin } from './AdminLogin';
import { Emblem } from '../components/common/Emblem';
import { DisciplineSettings, LateRecord } from '../types';
import {
  academicYearOf,
  DEFAULT_DISCIPLINE_SETTINGS,
  getAcademicYearMonths,
  getTodayISODate,
  parseISODateParts,
  thaiMonthFull,
} from '../lib/disciplineUtils';
import {
  getCachedDisciplineSettingsSync,
  loadDisciplineSettings,
  loadLateRecordsByMonthKey,
} from '../lib/disciplineService';
import {
  DisciplineReportMode,
  downloadDisciplineReportPdf,
} from '../lib/disciplinePdf';
import { downloadDisciplineReportWord } from '../lib/disciplineWord';
import { DisciplineReportSheet } from '../components/admin/discipline/DisciplineReportSheet';

/**
 * หน้าพิมพ์รายงานรายเดือนแบบเฉพาะทาง (ไม่มี Sidebar/Header ของแอดมิน)
 * เส้นทาง: /admin/discipline/report/print?ay=2569&m=11&mode=standard
 */
export const AdminDisciplinePrint: React.FC = () => {
  const { user, isAuthorized, canAccessDiscipline, loading: authLoading } = useAdminAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [settings, setSettings] = useState<DisciplineSettings>(
    () => getCachedDisciplineSettingsSync() || DEFAULT_DISCIPLINE_SETTINGS
  );
  const [records, setRecords] = useState<LateRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingWord, setDownloadingWord] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayParts = useMemo(() => parseISODateParts(getTodayISODate()), []);
  const defaultAY = useMemo(
    () => academicYearOf(getTodayISODate(), settings.academicYearStart),
    [settings.academicYearStart]
  );

  const rawAY = Number(searchParams.get('ay'));
  const academicYearTH =
    Number.isInteger(rawAY) && rawAY >= 2500 && rawAY <= 2700 ? rawAY : defaultAY;

  const rawM = Number(searchParams.get('m'));
  const selectedMonth =
    Number.isInteger(rawM) && rawM >= 1 && rawM <= 12 ? rawM : todayParts.month;

  const mode: DisciplineReportMode =
    searchParams.get('mode') === 'detailed' ? 'detailed' : 'standard';

  const showSignature = searchParams.get('sig') === '1';

  const monthsInYear = useMemo(
    () => getAcademicYearMonths(academicYearTH, settings.academicYearStart),
    [academicYearTH, settings.academicYearStart]
  );

  const activeMonthInfo = useMemo(
    () => monthsInYear.find((m) => m.month === selectedMonth) || monthsInYear[0],
    [monthsInYear, selectedMonth]
  );

  // ติดตั้งคลาส discipline-printing บน <html> เพื่อให้ @media print บังคับพื้นขาวตัวดำแม้เปิดโหมดมืด
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('discipline-printing');
    const prevTitle = document.title;
    if (activeMonthInfo) {
      document.title = `รายชื่อนักเรียนเข้าแถวสาย-${thaiMonthFull(activeMonthInfo.month)}-${activeMonthInfo.yearTH}`;
    }
    return () => {
      root.classList.remove('discipline-printing');
      document.title = prevTitle;
    };
  }, [activeMonthInfo]);

  useEffect(() => {
    if (!canAccessDiscipline) return;
    let active = true;
    loadDisciplineSettings()
      .then((s) => {
        if (active) setSettings(s);
      })
      .catch((err) => {
        console.warn('Could not load discipline settings:', err);
      });
    return () => {
      active = false;
    };
  }, [canAccessDiscipline]);

  useEffect(() => {
    if (!canAccessDiscipline || !activeMonthInfo) return;
    let active = true;
    setLoadingData(true);
    setErrorMsg(null);
    loadLateRecordsByMonthKey(activeMonthInfo.monthKey)
      .then((list) => {
        if (active) setRecords(list);
      })
      .catch((err) => {
        console.error('Failed to load print records:', err);
        if (active) setErrorMsg('ไม่สามารถโหลดข้อมูลรายงานได้ กรุณาลองใหม่อีกครั้ง');
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [canAccessDiscipline, activeMonthInfo?.monthKey]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-bg flex flex-col items-center justify-center">
        <Emblem size={48} animate />
        <p className="text-xs text-gold-text mt-4 font-serif">กำลังตรวจสอบสิทธิ์...</p>
      </div>
    );
  }

  if (!user || !isAuthorized) {
    return <AdminLogin />;
  }

  if (!canAccessDiscipline) {
    return <Navigate to="/admin" replace />;
  }

  const updateParams = (
    nextAY: number,
    nextMonth: number,
    nextMode: DisciplineReportMode,
    nextSig: boolean
  ) => {
    const params = new URLSearchParams();
    params.set('ay', String(nextAY));
    params.set('m', String(nextMonth));
    params.set('mode', nextMode);
    params.set('sig', nextSig ? '1' : '0');
    setSearchParams(params, { replace: true });
  };

  const handleDownloadPdf = async () => {
    if (!activeMonthInfo) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      await downloadDisciplineReportPdf({
        settings,
        academicYearTH,
        month: activeMonthInfo.month,
        yearTH: activeMonthInfo.yearTH,
        records,
        mode,
        showSignatureBlock: showSignature,
      });
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      setErrorMsg('สร้างไฟล์ PDF ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หรือกดปุ่มสั่งพิมพ์แทน');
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
        academicYearTH,
        month: activeMonthInfo.month,
        yearTH: activeMonthInfo.yearTH,
        records,
        mode,
        showSignatureBlock: showSignature,
      });
    } catch (err) {
      console.error('Failed to generate Word file:', err);
      setErrorMsg('สร้างไฟล์ Word (.docx) ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setDownloadingWord(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-alt text-text font-sans discipline-report-print-wrapper">
      {/* แถบเครื่องมือด้านบน (ซ่อนอัตโนมัติตอนพิมพ์) */}
      <header className="print:hidden discipline-print-hide sticky top-0 z-20 bg-surface-elevated border-b border-gold-border/25 px-4 py-3 shadow-sm">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <Link
              to="/admin/discipline/report"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/30 text-text hover:bg-bg-alt rounded-sm transition-colors"
            >
              <ArrowLeft size={14} />
              <span>กลับหน้าแอดมิน</span>
            </Link>
            <div className="hidden md:block">
              <p className="font-semibold text-heading leading-tight">
                รายงานรายเดือน (TH Sarabun PSK · A4)
              </p>
              <p className="text-[11px] text-text-muted">
                เดือน{activeMonthInfo.label} · {records.length} รายการ
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="เลือกเดือน"
              value={activeMonthInfo.month}
              onChange={(e) =>
                updateParams(academicYearTH, Number(e.target.value), mode, showSignature)
              }
              className="border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm text-xs focus:outline-none focus:border-gold"
            >
              {monthsInYear.map((m) => (
                <option key={m.monthKey} value={m.month}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              aria-label="รูปแบบเอกสาร"
              value={mode}
              onChange={(e) =>
                updateParams(
                  academicYearTH,
                  activeMonthInfo.month,
                  e.target.value as DisciplineReportMode,
                  showSignature
                )
              }
              className="border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm text-xs focus:outline-none focus:border-gold"
            >
              <option value="standard">ตามตัวอย่าง (3 ช่อง)</option>
              <option value="detailed">แบบละเอียด (6 ช่อง)</option>
            </select>

            <label className="hidden lg:inline-flex items-center gap-1.5 px-2 py-1.5 text-[11px] text-text-muted cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSignature}
                onChange={(e) =>
                  updateParams(academicYearTH, activeMonthInfo.month, mode, e.target.checked)
                }
                className="accent-[var(--color-brand)]"
              />
              <span>ช่องลงนาม</span>
            </label>

            <button
              type="button"
              disabled={loadingData || downloadingPdf || downloadingWord}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-brand text-brand-contrast font-semibold rounded-sm hover:bg-brand-hover transition-colors shadow-sm cursor-pointer disabled:opacity-60"
            >
              <FilePdf size={16} weight="bold" />
              <span>{downloadingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}</span>
            </button>

            <button
              type="button"
              disabled={loadingData || downloadingWord || downloadingPdf}
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-gold-border/35 bg-surface text-heading font-medium rounded-sm hover:bg-brand-soft hover:text-accent transition-colors cursor-pointer disabled:opacity-60"
            >
              <FileDoc size={16} />
              <span>{downloadingWord ? 'กำลังสร้าง Word...' : 'ดาวน์โหลด Word'}</span>
            </button>

            <button
              type="button"
              disabled={loadingData}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-gold-border/35 bg-surface text-heading font-medium rounded-sm hover:bg-brand-soft hover:text-accent transition-colors cursor-pointer disabled:opacity-60"
            >
              <Printer size={15} />
              <span>สั่งพิมพ์</span>
            </button>
          </div>
        </div>
      </header>

      {/* พื้นที่แผ่นกระดาษ A4 */}
      <main className="p-3 sm:p-6 md:p-8 overflow-x-auto discipline-report-print-wrapper">
        {errorMsg && (
          <div
            role="alert"
            className="print:hidden max-w-[210mm] mx-auto mb-4 p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm"
          >
            {errorMsg}
          </div>
        )}

        {loadingData ? (
          <div className="print:hidden py-20 text-center text-xs text-text-muted">
            กำลังโหลดข้อมูลรายงาน...
          </div>
        ) : (
          <DisciplineReportSheet
            settings={settings}
            academicYearTH={academicYearTH}
            month={activeMonthInfo.month}
            yearTH={activeMonthInfo.yearTH}
            records={records}
            mode={mode}
            showOnScreenChips={false}
            showSignatureBlock={showSignature}
          />
        )}
      </main>
    </div>
  );
};
