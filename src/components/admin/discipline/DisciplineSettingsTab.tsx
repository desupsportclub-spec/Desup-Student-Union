/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowCounterClockwise,
  Database,
  FileDoc,
  FloppyDisk,
  Plus,
  Trash,
  Warning,
  WarningCircle,
} from '@phosphor-icons/react';
import { DisciplineRule, DisciplineSettings } from '../../../types';
import {
  DEFAULT_DISCIPLINE_SETTINGS,
  thaiMonthFull,
} from '../../../lib/disciplineUtils';
import {
  countSampleDisciplineData,
  loadLateRecordsByAcademicYear,
  purgeAcademicYearRecords,
  purgeSampleDisciplineData,
  saveDisciplineSettings,
  seedSampleDisciplineData,
} from '../../../lib/disciplineService';
import { DisciplineReportMode } from '../../../lib/disciplinePdf';
import { downloadAcademicYearWord } from '../../../lib/disciplineWord';

interface DisciplineSettingsTabProps {
  settings: DisciplineSettings;
  availableYears: number[];
  currentAcademicYear: number;
  currentUserEmail: string;
  onSettingsSaved: (next: DisciplineSettings) => void;
  onDataMutated: (message: string) => Promise<void>;
}

const ALL_LEVELS = [1, 2, 3, 4, 5, 6];
const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const DisciplineSettingsTab: React.FC<DisciplineSettingsTabProps> = ({
  settings,
  availableYears,
  currentAcademicYear,
  currentUserEmail,
  onSettingsSaved,
  onDataMutated,
}) => {
  const [reportTitle, setReportTitle] = useState(settings.reportTitle);
  const [cutoffTime, setCutoffTime] = useState(settings.cutoffTime);
  const [startMonth, setStartMonth] = useState(settings.academicYearStart.month);
  const [startDay, setStartDay] = useState(settings.academicYearStart.day);
  const [levels, setLevels] = useState<number[]>(settings.levels);
  const [maxRoom, setMaxRoom] = useState(String(settings.maxRoom));
  const [rules, setRules] = useState<DisciplineRule[]>(() =>
    settings.rules.map((r) => ({ ...r }))
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Word (.docx) Export
  const [exportYear, setExportYear] = useState<number>(currentAcademicYear);
  const [exportMode, setExportMode] = useState<DisciplineReportMode>('standard');
  const [exporting, setExporting] = useState(false);

  // Sample data status & actions
  const [sampleCounts, setSampleCounts] = useState<{
    studentCount: number;
    recordCount: number;
  } | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [confirmSampleAction, setConfirmSampleAction] = useState<'seed' | 'purge' | null>(null);

  // Danger Zone: Purge Academic Year
  const [purgeYear, setPurgeYear] = useState<number>(currentAcademicYear);
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purgingYear, setPurgingYear] = useState(false);

  useEffect(() => {
    setReportTitle(settings.reportTitle);
    setCutoffTime(settings.cutoffTime);
    setStartMonth(settings.academicYearStart.month);
    setStartDay(settings.academicYearStart.day);
    setLevels([...settings.levels]);
    setMaxRoom(String(settings.maxRoom));
    setRules(settings.rules.map((r) => ({ ...r })));
  }, [settings]);

  const refreshSampleCounts = async () => {
    try {
      const counts = await countSampleDisciplineData();
      setSampleCounts(counts);
    } catch (err) {
      console.warn('Could not count sample discipline data:', err);
    }
  };

  useEffect(() => {
    refreshSampleCounts();
  }, []);

  const toggleLevel = (lvl: number) => {
    setLevels((prev) => {
      if (prev.includes(lvl)) {
        if (prev.length <= 1) return prev; // keep at least 1 level
        return prev.filter((n) => n !== lvl);
      }
      return [...prev, lvl].sort((a, b) => a - b);
    });
  };

  const updateRule = (idx: number, patch: Partial<DisciplineRule>) => {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRule = () => {
    if (rules.length >= 20) return;
    const maxFrom = rules.reduce((m, r) => Math.max(m, r.fromNo), 0);
    setRules((prev) => [
      ...prev,
      {
        fromNo: Math.min(100, maxFrom + 1),
        measureText: '',
        points: 0,
        guardianMustAttend: false,
      },
    ]);
  };

  const removeRule = (idx: number) => {
    if (rules.length <= 1) return;
    setRules((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleResetDefaults = () => {
    setReportTitle(DEFAULT_DISCIPLINE_SETTINGS.reportTitle);
    setCutoffTime(DEFAULT_DISCIPLINE_SETTINGS.cutoffTime);
    setStartMonth(DEFAULT_DISCIPLINE_SETTINGS.academicYearStart.month);
    setStartDay(DEFAULT_DISCIPLINE_SETTINGS.academicYearStart.day);
    setLevels([...DEFAULT_DISCIPLINE_SETTINGS.levels]);
    setMaxRoom(String(DEFAULT_DISCIPLINE_SETTINGS.maxRoom));
    setRules(DEFAULT_DISCIPLINE_SETTINGS.rules.map((r) => ({ ...r })));
    setInfoMsg('โหลดค่าเริ่มต้นลงในแบบฟอร์มแล้ว (กด "บันทึกการตั้งค่า" เพื่อยืนยัน)');
    setErrorMsg(null);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedTitle = reportTitle.trim();
    const parsedMaxRoom = Number(maxRoom);

    if (!trimmedTitle || trimmedTitle.length > 100) {
      setErrorMsg('กรุณาระบุหัวข้อรายงาน (1–100 ตัวอักษร)');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cutoffTime)) {
      setErrorMsg('กรุณาระบุเวลาเริ่มนับสายในรูปแบบ HH:mm (เช่น 07:50)');
      return;
    }
    if (!Number.isInteger(parsedMaxRoom) || parsedMaxRoom < 1 || parsedMaxRoom > 50) {
      setErrorMsg('จำนวนห้องสูงสุดต้องอยู่ระหว่าง 1 ถึง 50');
      return;
    }
    if (levels.length === 0) {
      setErrorMsg('กรุณาเลือกระดับชั้นอย่างน้อย 1 ระดับ');
      return;
    }

    const cleanedRules: DisciplineRule[] = [];
    const seenFrom = new Set<number>();
    for (const r of rules) {
      const fromNo = Math.trunc(Number(r.fromNo));
      const points = Math.trunc(Number(r.points));
      const measureText = r.measureText.trim();
      if (!Number.isInteger(fromNo) || fromNo < 1 || fromNo > 100) {
        setErrorMsg('ลำดับ "ตั้งแต่ครั้งที่" ในตารางมาตรการต้องเป็นจำนวนเต็ม 1–100');
        return;
      }
      if (seenFrom.has(fromNo)) {
        setErrorMsg(`พบลำดับ "ตั้งแต่ครั้งที่ ${fromNo}" ซ้ำกันในตารางมาตรการ`);
        return;
      }
      seenFrom.add(fromNo);
      if (!measureText || measureText.length > 300) {
        setErrorMsg(`กรุณากรอกข้อความมาตรการสำหรับครั้งที่ ${fromNo} (ไม่เกิน 300 ตัวอักษร)`);
        return;
      }
      if (!Number.isInteger(points) || points < 0 || points > 100) {
        setErrorMsg(`คะแนนที่ตัดของครั้งที่ ${fromNo} ต้องอยู่ระหว่าง 0–100`);
        return;
      }
      cleanedRules.push({
        fromNo,
        measureText,
        points,
        guardianMustAttend: Boolean(r.guardianMustAttend),
      });
    }
    cleanedRules.sort((a, b) => a.fromNo - b.fromNo);

    setSaving(true);
    try {
      const saved = await saveDisciplineSettings(
        {
          reportTitle: trimmedTitle,
          cutoffTime,
          academicYearStart: {
            month: Math.min(12, Math.max(1, Math.trunc(startMonth))),
            day: Math.min(31, Math.max(1, Math.trunc(startDay))),
          },
          levels: [...levels].sort((a, b) => a - b),
          maxRoom: parsedMaxRoom,
          rules: cleanedRules,
        },
        currentUserEmail
      );
      onSettingsSaved(saved);
      setInfoMsg('บันทึกการตั้งค่าฝ่ายวินัยนักเรียนเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Failed to save discipline settings:', err);
      setErrorMsg('ไม่สามารถบันทึกการตั้งค่าได้ กรุณาตรวจสอบสิทธิ์ Super Admin');
    } finally {
      setSaving(false);
    }
  };

  const handleExportWord = async () => {
    setExporting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const recs = await loadLateRecordsByAcademicYear(exportYear);
      if (recs.length === 0) {
        setInfoMsg(`ไม่มีข้อมูลการเข้าแถวสายในปีการศึกษา ${exportYear} สำหรับส่งออก`);
        return;
      }
      await downloadAcademicYearWord({
        settings,
        academicYearTH: exportYear,
        records: recs,
        mode: exportMode,
        showSignatureBlock: false,
      });
      setInfoMsg(`ส่งออกไฟล์ Word (.docx) ปีการศึกษา ${exportYear} จำนวน ${recs.length} รายการเรียบร้อยแล้ว`);
    } catch (err) {
      console.error('Word export failed:', err);
      setErrorMsg('ส่งออกไฟล์ Word (.docx) ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExporting(false);
    }
  };

  const handleExecuteSampleAction = async () => {
    if (!confirmSampleAction) return;
    setSampleBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      if (confirmSampleAction === 'seed') {
        const res = await seedSampleDisciplineData(settings, currentUserEmail);
        await refreshSampleCounts();
        await onDataMutated(
          `สร้างข้อมูลตัวอย่างสมมติ ${res.studentCount} คน (${res.recordCount} รายการ) เรียบร้อยแล้ว`
        );
      } else {
        const res = await purgeSampleDisciplineData(currentUserEmail);
        await refreshSampleCounts();
        await onDataMutated(
          `ลบข้อมูลตัวอย่างแล้ว ${res.deletedStudents} คน และ ${res.deletedRecords} รายการ (ข้อมูลจริงไม่ได้รับผลกระทบ)`
        );
      }
      setConfirmSampleAction(null);
    } catch (err) {
      console.error('Sample data action failed:', err);
      setErrorMsg('ดำเนินการกับข้อมูลตัวอย่างไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      setConfirmSampleAction(null);
    } finally {
      setSampleBusy(false);
    }
  };

  const handleConfirmPurgeYear = async () => {
    if (purgeConfirmText.trim() !== String(purgeYear)) return;
    setPurgingYear(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const deletedCount = await purgeAcademicYearRecords(purgeYear, currentUserEmail);
      setPurgeModalOpen(false);
      setPurgeConfirmText('');
      await refreshSampleCounts();
      await onDataMutated(
        `ลบรายการเข้าแถวสายปีการศึกษา ${purgeYear} ทั้งหมด ${deletedCount} รายการเรียบร้อยแล้ว`
      );
    } catch (err) {
      console.error('Purge academic year failed:', err);
      setErrorMsg('ลบข้อมูลปีการศึกษาไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      setPurgeModalOpen(false);
    } finally {
      setPurgingYear(false);
    }
  };

  const hasSampleData =
    sampleCounts !== null &&
    (sampleCounts.studentCount > 0 || sampleCounts.recordCount > 0);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div role="alert" className="p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div role="status" className="p-3 bg-info-bg text-info text-xs border-l-2 border-info rounded-sm">
          {infoMsg}
        </div>
      )}

      {/* 1. General Settings & Rules Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-surface-elevated border border-gold-border/25 rounded-sm shadow-editorial-sm p-5 sm:p-6 space-y-6 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gold-border/15 pb-3.5">
          <div>
            <h2 className="font-serif text-lg font-semibold text-heading">
              ตั้งค่าระเบียบและค่าพื้นฐาน (เฉพาะ Super Admin)
            </h2>
            <p className="text-[11px] text-text-muted mt-0.5">
              ค่าเหล่านี้ใช้คำนวณปีการศึกษา หัวข้อรายงานพิมพ์ และมาตรการที่แสดงในป็อปอัพหลังบันทึก
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/30 text-text-muted hover:text-heading hover:bg-bg-alt rounded-sm self-start sm:self-auto cursor-pointer"
          >
            <ArrowCounterClockwise size={14} />
            <span>คืนค่าเริ่มต้น</span>
          </button>
        </div>

        {/* General fields */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label htmlFor="cfg-title" className="block font-semibold text-heading mb-1">
              หัวข้อรายงานพิมพ์ (18pt) *
            </label>
            <input
              id="cfg-title"
              type="text"
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              maxLength={100}
              required
              className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="cfg-cutoff" className="block font-semibold text-heading mb-1">
              เวลาเริ่มนับสาย (น.) *
            </label>
            <input
              id="cfg-cutoff"
              type="time"
              value={cutoffTime}
              onChange={(e) => setCutoffTime(e.target.value)}
              required
              className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="cfg-max-room" className="block font-semibold text-heading mb-1">
              จำนวนห้องสูงสุด (1–50) *
            </label>
            <input
              id="cfg-max-room"
              type="number"
              min={1}
              max={50}
              value={maxRoom}
              onChange={(e) => setMaxRoom(e.target.value)}
              required
              className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
            />
          </div>

          <div className="md:col-span-6">
            <label className="block font-semibold text-heading mb-1">
              วันเริ่มปีการศึกษา (ใช้ตัดรอบการนับสะสม) *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                aria-label="เดือนเริ่มปีการศึกษา"
                value={startMonth}
                onChange={(e) => setStartMonth(Number(e.target.value))}
                className="border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              >
                {ALL_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    เดือน{thaiMonthFull(m)}
                  </option>
                ))}
              </select>
              <input
                type="number"
                aria-label="วันที่เริ่มปีการศึกษา"
                min={1}
                max={31}
                value={startDay}
                onChange={(e) => setStartDay(Number(e.target.value))}
                className="border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
              />
            </div>
            <p className="text-[11px] text-text-muted mt-1">
              ค่าเริ่มต้น 16 พฤษภาคม (วันที่ก่อนวันเริ่มจะนับเป็นปีการศึกษาก่อนหน้า เช่น 10 มี.ค. 2570 → ปีการศึกษา 2569)
            </p>
          </div>

          <div className="md:col-span-6">
            <span className="block font-semibold text-heading mb-1">ระดับชั้นที่เปิดใช้ *</span>
            <div className="flex flex-wrap gap-2 pt-0.5">
              {ALL_LEVELS.map((lvl) => {
                const checked = levels.includes(lvl);
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => toggleLevel(lvl)}
                    aria-pressed={checked}
                    className={`px-3 py-1.5 rounded-sm border text-xs font-medium transition-colors cursor-pointer ${
                      checked
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-surface text-text-muted border-gold-border/30 hover:text-heading'
                    }`}
                  >
                    ม.{lvl}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rules Table */}
        <div className="space-y-3 pt-2 border-t border-gold-border/15">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-sm text-heading">
                ตารางมาตรการตามระเบียบ (ความผิดขั้นเบา ข้อ ๒๐.๑)
              </h3>
              <p className="text-[11px] text-warning flex items-center gap-1 mt-0.5">
                <Warning size={13} weight="fill" aria-hidden="true" />
                <span>ตรวจตัวเลขคะแนนความประพฤติกับระเบียบฉบับจริงก่อนใช้งาน</span>
              </p>
            </div>
            <button
              type="button"
              disabled={rules.length >= 20}
              onClick={addRule}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-gold-border/30 text-accent hover:bg-brand-soft rounded-sm text-xs font-medium self-start sm:self-auto cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} weight="bold" />
              <span>เพิ่มระดับมาตรการ</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-gold-border/20 rounded-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-2.5 px-3 w-24 text-center">ตั้งแต่ครั้งที่</th>
                  <th className="py-2.5 px-3">มาตรการตามระเบียบ</th>
                  <th className="py-2.5 px-3 w-28 text-center">ตัดคะแนน</th>
                  <th className="py-2.5 px-3 w-32 text-center">เชิญผู้ปกครอง</th>
                  <th className="py-2.5 px-3 w-12 text-center">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {rules.map((rule, idx) => (
                  <tr key={idx} className="bg-surface-elevated">
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={rule.fromNo}
                        onChange={(e) => updateRule(idx, { fromNo: Number(e.target.value) })}
                        required
                        className="w-full text-center border border-gold-border/30 bg-surface text-text px-2 py-1.5 rounded-sm tabular-nums focus:outline-none focus:border-gold"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        value={rule.measureText}
                        onChange={(e) => updateRule(idx, { measureText: e.target.value })}
                        maxLength={300}
                        required
                        placeholder="เช่น ว่ากล่าวตักเตือนและบันทึกประวัติ"
                        className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-gold"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={rule.points}
                        onChange={(e) => updateRule(idx, { points: Number(e.target.value) })}
                        required
                        className="w-full text-center border border-gold-border/30 bg-surface text-text px-2 py-1.5 rounded-sm tabular-nums focus:outline-none focus:border-gold"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`ต้องเชิญผู้ปกครองสำหรับครั้งที่ ${rule.fromNo}`}
                        checked={rule.guardianMustAttend}
                        onChange={(e) =>
                          updateRule(idx, { guardianMustAttend: e.target.checked })
                        }
                        className="w-4 h-4 accent-[var(--color-brand)] cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        disabled={rules.length <= 1}
                        onClick={() => removeRule(idx)}
                        aria-label={`ลบมาตรการครั้งที่ ${rule.fromNo}`}
                        className="p-1.5 text-text-muted hover:text-error hover:bg-error-bg rounded-sm cursor-pointer disabled:opacity-30"
                      >
                        <Trash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-gold-border/15">
          <span className="text-[11px] text-text-muted">
            {settings.updatedAt
              ? `อัปเดตล่าสุดโดย ${settings.updatedBy || '-'}`
              : 'กำลังใช้ค่าเริ่มต้นของระบบ'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand text-brand-contrast font-semibold rounded-sm hover:bg-brand-hover transition-colors shadow-sm cursor-pointer disabled:opacity-60"
          >
            <FloppyDisk size={16} weight="bold" />
            <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
          </button>
        </div>
      </form>

      {/* 2. Word (.docx) Export + Sample Data Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        {/* Word Export */}
        <section className="bg-surface-elevated border border-gold-border/25 rounded-sm shadow-editorial-sm p-5 space-y-3.5">
          <div>
            <h3 className="font-serif text-base font-semibold text-heading">
              ส่งออกข้อมูลเป็นไฟล์ Word (.docx)
            </h3>
            <p className="text-[11px] text-text-muted mt-0.5">
              รวมทุกเดือนที่มีการบันทึกในปีการศึกษา แยกหน้าอัตโนมัติ ฟอนต์ TH Sarabun PSK (18pt/16pt) ขอบกระดาษ บน 2.5 ซ้าย 3 ล่าง 2 ขวา 2 ซม. เปิดแก้ไขต่อใน Word ได้ทันที
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <select
              aria-label="เลือกปีการศึกษาที่ต้องการส่งออก"
              value={exportYear}
              onChange={(e) => setExportYear(Number(e.target.value))}
              className="border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm tabular-nums focus:outline-none focus:border-gold"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  ปีการศึกษา {y}
                </option>
              ))}
            </select>
            <select
              aria-label="เลือกรูปแบบเอกสาร Word"
              value={exportMode}
              onChange={(e) => setExportMode(e.target.value as DisciplineReportMode)}
              className="border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold"
            >
              <option value="standard">ตามตัวอย่าง (3 ช่อง)</option>
              <option value="detailed">แบบละเอียด (6 ช่อง)</option>
            </select>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportWord}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand text-brand-contrast font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer disabled:opacity-60"
            >
              <FileDoc size={16} weight="bold" />
              <span>{exporting ? 'กำลังสร้างไฟล์ Word...' : 'ดาวน์โหลด Word (.docx)'}</span>
            </button>
          </div>
        </section>

        {/* Sample Data Seeding / Cleanup */}
        <section className="bg-surface-elevated border border-gold-border/25 rounded-sm shadow-editorial-sm p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-serif text-base font-semibold text-heading">
                ข้อมูลตัวอย่างสำหรับทดสอบ (10 คนสมมติ)
              </h3>
              <p className="text-[11px] text-text-muted mt-0.5">
                ติดป้ายกำกับ <code className="font-mono">isSample: true</code> ครอบคลุมสายครั้งที่ 1–4+ และคู่ชื่อคล้ายกัน สามารถลบออกได้ทุกเมื่อโดยไม่กระทบข้อมูลจริง
              </p>
            </div>
            <Database size={20} className="text-gold-text shrink-0 mt-0.5" />
          </div>

          <p className="text-[11px] text-text-muted">
            สถานะปัจจุบัน:{' '}
            {sampleCounts === null ? (
              'กำลังตรวจสอบ...'
            ) : hasSampleData ? (
              <strong className="text-warning">
                มีข้อมูลตัวอย่าง {sampleCounts.studentCount} คน ({sampleCounts.recordCount} รายการ)
              </strong>
            ) : (
              <span className="text-success font-medium">ไม่มีข้อมูลตัวอย่างค้างในระบบ</span>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={sampleBusy}
              onClick={() => setConfirmSampleAction('seed')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-gold-border/35 bg-surface text-heading hover:bg-brand-soft hover:text-accent font-medium rounded-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <Plus size={14} weight="bold" />
              <span>สร้างข้อมูลตัวอย่าง 10 คน</span>
            </button>
            <button
              type="button"
              disabled={sampleBusy || !hasSampleData}
              onClick={() => setConfirmSampleAction('purge')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-error/40 bg-error-bg text-error hover:opacity-90 font-medium rounded-sm transition-colors cursor-pointer disabled:opacity-40"
            >
              <Trash size={14} />
              <span>ลบข้อมูลตัวอย่างทั้งหมด</span>
            </button>
          </div>
        </section>
      </div>

      {/* 3. Danger Zone: Purge Academic Year */}
      <section className="bg-error-bg/40 border border-error/35 rounded-sm p-5 space-y-3 text-xs">
        <div className="flex items-start gap-2.5">
          <WarningCircle size={20} weight="fill" className="text-error shrink-0 mt-0.5" />
          <div>
            <h3 className="font-serif text-base font-semibold text-error">
              ลบข้อมูลรายการเข้าแถวสายทั้งปีการศึกษา (Danger Zone)
            </h3>
            <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">
              การดำเนินการนี้จะลบรายการบันทึกสายทั้งหมดในปีการศึกษาที่เลือกอย่างถาวร (ไม่สามารถกู้คืนได้ — แนะนำให้ส่งออกไฟล์ Word สำรองก่อน)
              รายชื่อนักเรียนในทะเบียนกลางจะยังคงอยู่สำหรับปีการศึกษาอื่น
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <select
            aria-label="เลือกปีการศึกษาที่จะลบ"
            value={purgeYear}
            onChange={(e) => setPurgeYear(Number(e.target.value))}
            className="border border-error/40 bg-surface text-text px-3 py-2 rounded-sm tabular-nums focus:outline-none focus:border-error"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                ปีการศึกษา {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setPurgeConfirmText('');
              setPurgeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-error text-brand-contrast font-semibold rounded-sm hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Trash size={14} weight="bold" />
            <span>ลบข้อมูลปีการศึกษา {purgeYear}...</span>
          </button>
        </div>
      </section>

      {/* Confirm Sample Seed/Purge Modal */}
      {confirmSampleAction &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="sample-action-title"
            className="fixed inset-0 z-[95] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !sampleBusy) setConfirmSampleAction(null);
            }}
          >
            <div className="bg-surface-elevated border border-gold-border/40 rounded-sm max-w-sm w-full p-5 sm:p-6 space-y-4 shadow-editorial text-xs">
              <h3 id="sample-action-title" className="font-serif text-base font-semibold text-heading">
                {confirmSampleAction === 'seed'
                  ? 'ยืนยันสร้างข้อมูลตัวอย่าง 10 คน'
                  : 'ยืนยันลบข้อมูลตัวอย่างทั้งหมด'}
              </h3>
              <p className="text-text-muted leading-relaxed">
                {confirmSampleAction === 'seed'
                  ? `ระบบจะเพิ่มรายชื่อนักเรียนสมมติ 10 คน (ติดป้าย isSample: true) พร้อมรายการสายในเดือนปัจจุบันและเดือนก่อนหน้าของปีการศึกษา ${currentAcademicYear} เพื่อใช้ทดสอบระบบ`
                  : 'ระบบจะลบเฉพาะนักเรียนและรายการที่มี isSample: true เท่านั้น ข้อมูลนักเรียนจริงจะไม่ได้รับผลกระทบ'}
              </p>
              <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/15">
                <button
                  type="button"
                  disabled={sampleBusy}
                  onClick={() => setConfirmSampleAction(null)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={sampleBusy}
                  onClick={handleExecuteSampleAction}
                  className={`px-4 py-2 font-medium rounded-sm cursor-pointer disabled:opacity-60 ${
                    confirmSampleAction === 'purge'
                      ? 'bg-error text-brand-contrast hover:opacity-90'
                      : 'bg-brand text-brand-contrast hover:bg-brand-hover'
                  }`}
                >
                  {sampleBusy
                    ? 'กำลังดำเนินการ...'
                    : confirmSampleAction === 'seed'
                    ? 'สร้างข้อมูลตัวอย่าง'
                    : 'ลบข้อมูลตัวอย่าง'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirm Purge Academic Year Modal (type exact year) */}
      {purgeModalOpen &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="purge-year-title"
            className="fixed inset-0 z-[95] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !purgingYear) setPurgeModalOpen(false);
            }}
          >
            <div className="bg-surface-elevated border border-error/50 rounded-sm max-w-md w-full p-5 sm:p-6 space-y-4 shadow-editorial text-xs">
              <h3 id="purge-year-title" className="font-serif text-base font-semibold text-error flex items-center gap-2">
                <WarningCircle size={18} weight="fill" />
                <span>ยืนยันลบข้อมูลปีการศึกษา {purgeYear}</span>
              </h3>
              <p className="text-text-muted leading-relaxed">
                พิมพ์เลขปีการศึกษา <strong className="text-heading font-mono">{purgeYear}</strong>{' '}
                เพื่อยืนยันการลบรายการเข้าแถวสายทั้งหมดของปีการศึกษานี้อย่างถาวร
              </p>
              <input
                type="text"
                inputMode="numeric"
                value={purgeConfirmText}
                onChange={(e) => setPurgeConfirmText(e.target.value)}
                placeholder={`พิมพ์ ${purgeYear}`}
                autoFocus
                className="w-full border border-error/40 bg-surface text-text px-3 py-2 rounded-sm font-mono text-sm focus:outline-none focus:border-error"
              />
              <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/15">
                <button
                  type="button"
                  disabled={purgingYear}
                  onClick={() => setPurgeModalOpen(false)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={purgingYear || purgeConfirmText.trim() !== String(purgeYear)}
                  onClick={handleConfirmPurgeYear}
                  className="px-4 py-2 bg-error text-brand-contrast font-semibold rounded-sm hover:opacity-90 cursor-pointer disabled:opacity-40"
                >
                  {purgingYear ? 'กำลังลบ...' : `ลบปีการศึกษา ${purgeYear} ถาวร`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
