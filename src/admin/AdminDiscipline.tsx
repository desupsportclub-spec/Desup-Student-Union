/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate } from 'react-router-dom';
import { CheckCircle, Clock, GearSix, Printer, UsersThree, X } from '@phosphor-icons/react';
import { useAdminAuth } from './AdminAuthContext';
import { DisciplineRule, DisciplineSettings, LateRecord, LateStudent } from '../types';
import {
  createLateRecord,
  CreateLateRecordInput,
  deleteLateRecord,
  getCachedDisciplineSettingsSync,
  getCachedLateStudentsSync,
  loadAllLateStudents,
  loadDisciplineSettings,
  loadLateRecordsByAcademicYear,
  loadLateRecordsByDate,
  updateLateRecord,
  UpdateLateRecordInput,
} from '../lib/disciplineService';
import {
  academicYearOf,
  DEFAULT_DISCIPLINE_SETTINGS,
  formatClassShort,
  formatThaiDisplayDate,
  getTodayISODate,
  resolveDisciplineRule,
} from '../lib/disciplineUtils';
import { DisciplineTodayTab } from '../components/admin/discipline/DisciplineTodayTab';
import { DisciplineSummaryTab } from '../components/admin/discipline/DisciplineSummaryTab';
import { DisciplineReportTab } from '../components/admin/discipline/DisciplineReportTab';
import { DisciplineSettingsTab } from '../components/admin/discipline/DisciplineSettingsTab';
import { LateRecordResultModal } from '../components/admin/discipline/LateRecordResultModal';
import { EditLateRecordModal } from '../components/admin/discipline/EditLateRecordModal';
import { StudentHistoryDrawer } from '../components/admin/discipline/StudentHistoryDrawer';

type DisciplineTab = 'today' | 'summary' | 'report' | 'settings';

interface PopupResultState {
  record: LateRecord;
  rule: DisciplineRule | null;
  totalPointsInYear: number;
}

export const AdminDiscipline: React.FC<{ initialTab?: DisciplineTab }> = ({
  initialTab = 'today',
}) => {
  const { user, canAccessDiscipline, isSuperAdmin } = useAdminAuth();
  const [activeTab, setActiveTab] = useState<DisciplineTab>(initialTab);

  const [settings, setSettings] = useState<DisciplineSettings>(
    () => getCachedDisciplineSettingsSync() || DEFAULT_DISCIPLINE_SETTINGS
  );
  const [students, setStudents] = useState<LateStudent[]>(
    () => getCachedLateStudentsSync() || []
  );

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISODate());
  const currentAcademicYear = useMemo(
    () => academicYearOf(getTodayISODate(), settings.academicYearStart),
    [settings.academicYearStart]
  );
  const selectedDateAY = useMemo(
    () => academicYearOf(selectedDate, settings.academicYearStart),
    [selectedDate, settings.academicYearStart]
  );
  const [summaryAcademicYear, setSummaryAcademicYear] = useState<number>(currentAcademicYear);

  const [dateRecords, setDateRecords] = useState<LateRecord[]>([]);
  const [loadingDateRecords, setLoadingDateRecords] = useState(true);

  const [yearRecords, setYearRecords] = useState<LateRecord[]>([]);
  const [loadingYearRecords, setLoadingYearRecords] = useState(true);
  const [loadedYearAY, setLoadedYearAY] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modals & Drawer
  const [popupResult, setPopupResult] = useState<PopupResultState | null>(null);
  const [editingRecord, setEditingRecord] = useState<LateRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<LateRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);
  const [drawerRefreshToken, setDrawerRefreshToken] = useState(0);

  const firstNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Load settings & student roster once per session (SWR cached)
  useEffect(() => {
    if (!canAccessDiscipline) return;
    let active = true;

    Promise.all([loadDisciplineSettings(), loadAllLateStudents()])
      .then(([loadedSettings, loadedStudents]) => {
        if (!active) return;
        setSettings(loadedSettings);
        setStudents(loadedStudents);
        const ay = academicYearOf(getTodayISODate(), loadedSettings.academicYearStart);
        setSummaryAcademicYear(ay);
      })
      .catch((err) => {
        console.warn('Could not initialize discipline data:', err);
        if (active) setErrorBanner('ไม่สามารถโหลดข้อมูลตั้งค่าหรือทะเบียนนักเรียนได้');
      });

    return () => {
      active = false;
    };
  }, [canAccessDiscipline]);

  const activeYearToLoad = activeTab === 'summary' ? summaryAcademicYear : selectedDateAY;

  const refreshDateRecords = useCallback(async (dateISO: string) => {
    setLoadingDateRecords(true);
    try {
      const list = await loadLateRecordsByDate(dateISO);
      setDateRecords(list);
    } catch (err) {
      console.error('Failed to load records by date:', err);
      setErrorBanner('ไม่สามารถโหลดรายการของวันที่เลือกได้');
    } finally {
      setLoadingDateRecords(false);
    }
  }, []);

  const refreshYearRecords = useCallback(async (ay: number) => {
    setLoadingYearRecords(true);
    try {
      const list = await loadLateRecordsByAcademicYear(ay);
      setYearRecords(list);
      setLoadedYearAY(ay);
    } catch (err) {
      console.error('Failed to load records by academic year:', err);
      setErrorBanner('ไม่สามารถโหลดข้อมูลสะสมรายปีการศึกษาได้');
    } finally {
      setLoadingYearRecords(false);
    }
  }, []);

  useEffect(() => {
    if (!canAccessDiscipline) return;
    refreshDateRecords(selectedDate);
  }, [canAccessDiscipline, selectedDate, refreshDateRecords]);

  useEffect(() => {
    if (!canAccessDiscipline) return;
    if (loadedYearAY === activeYearToLoad) return;
    refreshYearRecords(activeYearToLoad);
  }, [canAccessDiscipline, activeYearToLoad, loadedYearAY, refreshYearRecords]);

  // Build cumulative count map for selected date's academic year (powers autocomplete chips)
  const yearCountByStudentId = useMemo(() => {
    const map = new Map<string, number>();
    if (loadedYearAY !== selectedDateAY) return map;
    for (const r of yearRecords) {
      map.set(r.studentId, (map.get(r.studentId) || 0) + 1);
    }
    return map;
  }, [yearRecords, loadedYearAY, selectedDateAY]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([
      currentAcademicYear,
      currentAcademicYear - 1,
      currentAcademicYear - 2,
      selectedDateAY,
      summaryAcademicYear,
    ]);
    return Array.from(set).sort((a, b) => b - a);
  }, [currentAcademicYear, selectedDateAY, summaryAcademicYear]);

  if (!canAccessDiscipline) {
    return <Navigate to="/admin" replace />;
  }

  const userEmail = user?.email || 'discipline@school';

  const handleCreateRecord = async (input: CreateLateRecordInput): Promise<boolean> => {
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const { record, allYearRecords } = await createLateRecord(input, settings, userEmail);
      const cachedRoster = getCachedLateStudentsSync();
      if (cachedRoster) setStudents(cachedRoster);

      const rule = resolveDisciplineRule(record.seq, settings.rules);
      const totalPointsInYear = allYearRecords.reduce((sum, r) => {
        const matched = resolveDisciplineRule(r.seq, settings.rules);
        return sum + (matched?.points ?? 0);
      }, 0);

      setPopupResult({ record, rule, totalPointsInYear });

      // Refresh visible lists in background to keep seq values 100% authoritative
      await Promise.all([
        refreshDateRecords(selectedDate),
        refreshYearRecords(activeYearToLoad),
      ]);
      setDrawerRefreshToken((t) => t + 1);
      return true;
    } catch (err) {
      console.error('Create late record failed:', err);
      setErrorBanner(
        err instanceof Error && err.message
          ? `บันทึกไม่สำเร็จ: ${err.message}`
          : 'ไม่สามารถบันทึกข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่อและลองใหม่อีกครั้ง'
      );
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleClosePopup = () => {
    setPopupResult(null);
    window.setTimeout(() => {
      firstNameInputRef.current?.focus();
    }, 40);
  };

  const handleSaveEdit = async (record: LateRecord, updates: UpdateLateRecordInput) => {
    setErrorBanner(null);
    await updateLateRecord(record, updates, settings, userEmail);
    const cachedRoster = getCachedLateStudentsSync();
    if (cachedRoster) setStudents(cachedRoster);
    await Promise.all([
      refreshDateRecords(selectedDate),
      refreshYearRecords(activeYearToLoad),
    ]);
    setDrawerRefreshToken((t) => t + 1);
    setToastMsg('แก้ไขรายการและคำนวณลำดับครั้งใหม่เรียบร้อยแล้ว');
  };

  const handleConfirmDelete = async () => {
    if (!deletingRecord) return;
    setDeletingBusy(true);
    setErrorBanner(null);
    try {
      await deleteLateRecord(deletingRecord, userEmail);
      setDeletingRecord(null);
      await Promise.all([
        refreshDateRecords(selectedDate),
        refreshYearRecords(activeYearToLoad),
      ]);
      setDrawerRefreshToken((t) => t + 1);
      setToastMsg('ลบรายการและคำนวณลำดับครั้งใหม่เรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete late record failed:', err);
      setErrorBanner('ไม่สามารถลบรายการได้ กรุณาลองใหม่อีกครั้ง');
      setDeletingRecord(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleMergedStudents = async (message: string) => {
    const freshRoster = await loadAllLateStudents(true);
    setStudents(freshRoster);
    await Promise.all([
      refreshDateRecords(selectedDate),
      refreshYearRecords(activeYearToLoad),
    ]);
    setDrawerRefreshToken((t) => t + 1);
    setToastMsg(message);
  };

  const tabs: Array<{ id: DisciplineTab; label: string; icon: React.ReactNode }> = [
    { id: 'today', label: 'บันทึกวันนี้', icon: <Clock size={16} weight="light" /> },
    { id: 'summary', label: 'สรุปรายบุคคล', icon: <UsersThree size={16} weight="light" /> },
    { id: 'report', label: 'พิมพ์รายงาน', icon: <Printer size={16} weight="light" /> },
    ...(isSuperAdmin
      ? [{ id: 'settings' as const, label: 'ตั้งค่า', icon: <GearSix size={16} weight="light" /> }]
      : []),
  ];

  const drawerAY = activeTab === 'summary' ? summaryAcademicYear : selectedDateAY;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-gold-border/20 pb-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-gold-text font-medium">
            ฝ่ายวินัยนักเรียน · ปีการศึกษา {currentAcademicYear}
          </p>
          <h1 className="font-serif text-2xl font-semibold text-heading mt-1">
            บันทึกนักเรียนเข้าแถวสาย
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            เวลาเริ่มนับสาย {settings.cutoffTime} น. · ความผิดขั้นเบา ข้อ ๒๐.๑ (สะสมทั้งปีการศึกษา)
          </p>
        </div>
      </div>

      {/* Inline Toast & Error Banners */}
      {toastMsg && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 p-3 bg-success-bg text-success text-xs border-l-2 border-success rounded-sm"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle size={16} weight="fill" className="shrink-0" />
            <span>{toastMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="text-success/80 hover:text-success cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="ปิดข้อความผิดพลาด"
            className="text-error/80 hover:text-error cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Top Tabs */}
      <div className="flex items-center gap-2 sm:gap-5 border-b border-gold-border/15 overflow-x-auto text-xs font-medium">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3 py-2.5 whitespace-nowrap relative transition-colors cursor-pointer ${
                active ? 'text-accent font-semibold' : 'text-text-muted hover:text-heading'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {active && <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      {activeTab === 'today' && (
        <DisciplineTodayTab
          settings={settings}
          students={students}
          selectedDate={selectedDate}
          onChangeDate={setSelectedDate}
          dateRecords={dateRecords}
          loadingRecords={loadingDateRecords}
          yearCountByStudentId={yearCountByStudentId}
          submitting={submitting}
          onCreateRecord={handleCreateRecord}
          onOpenHistory={(sid) => setDrawerStudentId(sid)}
          onEditRecord={(rec) => setEditingRecord(rec)}
          onDeleteRecord={(rec) => setDeletingRecord(rec)}
          firstNameInputRef={firstNameInputRef}
        />
      )}

      {activeTab === 'summary' && (
        <DisciplineSummaryTab
          settings={settings}
          students={students}
          academicYearTH={summaryAcademicYear}
          availableYears={availableYears}
          onChangeAcademicYear={(y) => setSummaryAcademicYear(y)}
          yearRecords={loadedYearAY === summaryAcademicYear ? yearRecords : []}
          loading={loadingYearRecords || loadedYearAY !== summaryAcademicYear}
          onOpenHistory={(sid) => setDrawerStudentId(sid)}
        />
      )}

      {activeTab === 'report' && (
        <DisciplineReportTab
          settings={settings}
          currentAcademicYear={currentAcademicYear}
          availableYears={availableYears}
        />
      )}

      {activeTab === 'settings' && isSuperAdmin && (
        <DisciplineSettingsTab
          settings={settings}
          availableYears={availableYears}
          currentAcademicYear={currentAcademicYear}
          currentUserEmail={userEmail}
          onSettingsSaved={(next) => {
            setSettings(next);
            setToastMsg('บันทึกการตั้งค่าฝ่ายวินัยนักเรียนเรียบร้อยแล้ว');
          }}
          onDataMutated={handleMergedStudents}
        />
      )}

      {/* Post-Save Measure Popup (alertdialog) */}
      <LateRecordResultModal
        open={Boolean(popupResult)}
        record={popupResult?.record || null}
        rule={popupResult?.rule || null}
        totalPointsInYear={popupResult?.totalPointsInYear || 0}
        onClose={handleClosePopup}
        onViewHistory={(sid) => setDrawerStudentId(sid)}
      />

      {/* Edit Record Modal */}
      <EditLateRecordModal
        record={editingRecord}
        settings={settings}
        onClose={() => setEditingRecord(null)}
        onSave={handleSaveEdit}
      />

      {/* Delete Confirmation Modal (alertdialog) */}
      {deletingRecord &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-late-record-title"
            className="fixed inset-0 z-[95] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !deletingBusy) setDeletingRecord(null);
            }}
          >
            <div className="bg-surface-elevated border border-gold-border/40 rounded-sm max-w-sm w-full p-5 sm:p-6 space-y-4 shadow-editorial text-xs">
              <h2
                id="delete-late-record-title"
                className="font-serif text-base font-semibold text-heading"
              >
                ยืนยันการลบรายการเข้าแถวสาย
              </h2>
              <p className="text-text-muted leading-relaxed">
                ต้องการลบรายการของ{' '}
                <strong className="text-heading">
                  {deletingRecord.studentSnapshot.prefix}
                  {deletingRecord.studentSnapshot.firstName}{' '}
                  {deletingRecord.studentSnapshot.lastName}
                </strong>{' '}
                ({formatClassShort(
                  deletingRecord.studentSnapshot.level,
                  deletingRecord.studentSnapshot.room
                )}) วันที่ {formatThaiDisplayDate(deletingRecord.date)} (ครั้งที่{' '}
                {deletingRecord.seq}) ใช่หรือไม่? ระบบจะคำนวณลำดับครั้งที่เหลือใหม่ให้อัตโนมัติ
              </p>
              <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/15">
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={() => setDeletingRecord(null)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 bg-error text-brand-contrast font-medium rounded-sm hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  {deletingBusy ? 'กำลังลบ...' : 'ยืนยันลบ'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Student History & Merge Duplicate Drawer */}
      <StudentHistoryDrawer
        open={Boolean(drawerStudentId)}
        studentId={drawerStudentId}
        academicYearTH={drawerAY}
        students={students}
        settings={settings}
        currentUserEmail={userEmail}
        onClose={() => setDrawerStudentId(null)}
        onEditRecord={(rec) => setEditingRecord(rec)}
        onDeleteRecord={(rec) => setDeletingRecord(rec)}
        onMerged={handleMergedStudents}
        refreshToken={drawerRefreshToken}
      />
    </div>
  );
};
