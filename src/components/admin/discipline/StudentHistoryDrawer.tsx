/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  GitMerge,
  MagnifyingGlass,
  PencilSimple,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { DisciplineSettings, LateRecord, LateStudent } from '../../../types';
import {
  formatClassShort,
  formatThaiDisplayDate,
  levenshtein,
  resolveDisciplineRule,
  stripThaiToneMarks,
} from '../../../lib/disciplineUtils';
import {
  loadLateRecordsByStudent,
  mergeLateStudents,
} from '../../../lib/disciplineService';
import { OffenseChip } from './OffenseChip';

interface StudentHistoryDrawerProps {
  open: boolean;
  studentId: string | null;
  academicYearTH: number;
  students: LateStudent[];
  settings: DisciplineSettings;
  currentUserEmail: string;
  onClose: () => void;
  onEditRecord: (record: LateRecord) => void;
  onDeleteRecord: (record: LateRecord) => void;
  onMerged: (message: string) => Promise<void>;
  /** Bump this counter from parent whenever a record is edited/deleted to refresh list */
  refreshToken: number;
}

export const StudentHistoryDrawer: React.FC<StudentHistoryDrawerProps> = ({
  open,
  studentId,
  academicYearTH,
  students,
  settings,
  currentUserEmail,
  onClose,
  onEditRecord,
  onDeleteRecord,
  onMerged,
  refreshToken,
}) => {
  const [records, setRecords] = useState<LateRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Merge duplicate flow
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [selectedSource, setSelectedSource] = useState<LateStudent | null>(null);
  const [merging, setMerging] = useState(false);

  const student = useMemo(
    () => students.find((s) => s.id === studentId) || null,
    [students, studentId]
  );

  useEffect(() => {
    if (!open || !studentId) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    loadLateRecordsByStudent(studentId, academicYearTH)
      .then((list) => {
        if (active) setRecords(list);
      })
      .catch((err) => {
        console.error('Failed to load student history:', err);
        if (active) setErrorMsg('ไม่สามารถโหลดประวัติของนักเรียนคนนี้ได้');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, studentId, academicYearTH, refreshToken]);

  useEffect(() => {
    if (!open) {
      setMergeOpen(false);
      setMergeSearch('');
      setSelectedSource(null);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !merging) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, merging, onClose]);

  const mergeCandidates = useMemo(() => {
    if (!student || !mergeOpen) return [];
    const q = stripThaiToneMarks(mergeSearch.trim().toLowerCase());

    const others = students
      .filter((s) => s.id && s.id !== student.id)
      .map((s) => {
        const dist = levenshtein(student.nameKey, s.nameKey);
        return { student: s, distance: dist };
      });

    if (q) {
      return others
        .filter(({ student: s }) => {
          const hay = stripThaiToneMarks(
            `${s.prefix}${s.firstName} ${s.lastName} ม.${s.lastLevel}/${s.lastRoom}`.toLowerCase()
          );
          return hay.includes(q);
        })
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 12);
    }

    // Default: show similar names first (distance <= 3), then others
    return others
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 10);
  }, [student, students, mergeOpen, mergeSearch]);

  if (!open || !studentId) return null;

  const totalCount = records.length;
  const latestRule = totalCount > 0 ? resolveDisciplineRule(totalCount, settings.rules) : null;
  const totalPoints = records.reduce((sum, rec) => {
    const r = resolveDisciplineRule(rec.seq, settings.rules);
    return sum + (r?.points ?? 0);
  }, 0);

  const fallbackSnap = records[records.length - 1]?.studentSnapshot;
  const displayName = student
    ? `${student.prefix}${student.firstName} ${student.lastName}`
    : fallbackSnap
    ? `${fallbackSnap.prefix}${fallbackSnap.firstName} ${fallbackSnap.lastName}`
    : 'ไม่พบชื่อนักเรียน';
  const displayClass = student
    ? formatClassShort(student.lastLevel, student.lastRoom)
    : fallbackSnap
    ? formatClassShort(fallbackSnap.level, fallbackSnap.room)
    : '-';

  const handleConfirmMerge = async () => {
    if (!student || !selectedSource) return;
    setMerging(true);
    setErrorMsg(null);
    try {
      const res = await mergeLateStudents(selectedSource, student, currentUserEmail);
      setSelectedSource(null);
      setMergeOpen(false);
      setMergeSearch('');
      await onMerged(
        `รวมรายชื่อ "${selectedSource.prefix}${selectedSource.firstName} ${selectedSource.lastName}" เข้ากับ "${student.prefix}${student.firstName} ${student.lastName}" แล้ว (ย้าย ${res.movedCount} รายการ และคำนวณลำดับครั้งใหม่เรียบร้อย)`
      );
      const fresh = await loadLateRecordsByStudent(student.id!, academicYearTH);
      setRecords(fresh);
    } catch (err) {
      console.error('Merge failed:', err);
      setErrorMsg('รวมรายชื่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setMerging(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-drawer-title"
      className="fixed inset-0 z-[80] bg-overlay-backdrop backdrop-blur-sm flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget && !merging) onClose();
      }}
    >
      <div className="bg-surface-elevated border-l border-gold-border/30 w-full max-w-lg h-full flex flex-col shadow-editorial">
        {/* Drawer Header */}
        <div className="p-5 border-b border-gold-border/20 flex items-start justify-between gap-3 bg-surface shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] text-gold-text uppercase tracking-wider font-medium">
              ประวัติการเข้าแถวสาย · ปีการศึกษา {academicYearTH}
            </p>
            <h2
              id="student-drawer-title"
              className="font-serif text-xl font-semibold text-heading mt-1 leading-snug break-words flex flex-wrap items-center gap-2"
            >
              <span>{displayName}</span>
              <OffenseChip
                seq={totalCount}
                guardianMustAttend={Boolean(latestRule?.guardianMustAttend)}
              />
            </h2>
            <p className="text-xs text-accent font-medium mt-0.5">{displayClass}</p>
          </div>
          <button
            type="button"
            disabled={merging}
            onClick={onClose}
            aria-label="ปิดหน้าต่างประวัติ"
            className="text-text-muted hover:text-heading p-1.5 rounded-sm hover:bg-bg-alt cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div role="alert" className="p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm">
              {errorMsg}
            </div>
          )}

          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-surface border border-gold-border/20 rounded-sm p-3">
              <div className="text-[11px] text-text-muted">สะสมในปีการศึกษา {academicYearTH}</div>
              <div className="text-2xl font-bold text-heading tabular-nums mt-0.5">
                {totalCount} <span className="text-xs font-normal text-text-muted">ครั้ง</span>
              </div>
            </div>
            <div className="bg-surface border border-gold-border/20 rounded-sm p-3">
              <div className="text-[11px] text-text-muted">ตัดคะแนนสะสม</div>
              <div
                className={`text-2xl font-bold tabular-nums mt-0.5 ${
                  totalPoints > 0 ? 'text-error' : 'text-heading'
                }`}
              >
                {totalPoints > 0 ? `-${totalPoints}` : '0'}{' '}
                <span className="text-xs font-normal text-text-muted">คะแนน</span>
              </div>
            </div>
          </div>

          {/* Current Measure */}
          {latestRule && (
            <div className="bg-surface border border-gold-border/25 rounded-sm p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-heading">มาตรการปัจจุบัน (ครั้งที่ {totalCount})</span>
                <span className="text-[10px] text-gold-text">ข้อ ๒๐.๑</span>
              </div>
              <p className="text-text leading-relaxed">{latestRule.measureText}</p>
              {latestRule.guardianMustAttend && (
                <div className="flex items-center gap-1.5 text-[11px] text-error font-medium pt-1">
                  <WarningCircle size={14} weight="fill" aria-hidden="true" />
                  <span>ต้องเชิญผู้ปกครองมารับทราบตามระเบียบ</span>
                </div>
              )}
            </div>
          )}

          {/* Merge Duplicate Tool */}
          {student && students.length > 1 && (
            <div className="border border-gold-border/25 rounded-sm overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setMergeOpen((v) => !v);
                  setSelectedSource(null);
                }}
                className="w-full px-3.5 py-2.5 bg-surface hover:bg-bg-alt flex items-center justify-between text-xs font-medium text-heading transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <GitMerge size={15} className="text-accent" />
                  <span>รวมรายชื่อซ้ำเข้ากับนักเรียนคนนี้</span>
                </span>
                <span className="text-[11px] text-text-muted">
                  {mergeOpen ? 'ซ่อน' : 'เปิด'}
                </span>
              </button>

              {mergeOpen && (
                <div className="p-3.5 bg-surface-elevated border-t border-gold-border/15 space-y-3 text-xs">
                  <p className="text-[11px] text-text-muted leading-relaxed">
                    เลือกรายชื่อที่พิมพ์ผิดหรือซ้ำซ้อนเพื่อย้ายประวัติทั้งหมดมารวมไว้ที่{' '}
                    <strong className="text-heading">{displayName}</strong> ระบบจะคำนวณลำดับครั้งใหม่ทุกปีการศึกษาให้อัตโนมัติ
                  </p>

                  <div className="relative">
                    <MagnifyingGlass
                      size={14}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                    />
                    <input
                      type="text"
                      value={mergeSearch}
                      onChange={(e) => setMergeSearch(e.target.value)}
                      placeholder="ค้นหาชื่อรายชื่อซ้ำ..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-gold-border/30 bg-surface text-text rounded-sm focus:outline-none focus:border-gold"
                    />
                  </div>

                  {selectedSource ? (
                    <div className="p-3 bg-warning-bg border border-warning/40 rounded-sm space-y-2.5">
                      <p className="text-warning font-semibold text-xs">
                        ยืนยันการรวมรายชื่อซ้ำ
                      </p>
                      <p className="text-[11px] text-text leading-relaxed">
                        ย้ายประวัติทั้งหมดของ{' '}
                        <strong>
                          {selectedSource.prefix}
                          {selectedSource.firstName} {selectedSource.lastName}
                        </strong>{' '}
                        ({formatClassShort(selectedSource.lastLevel, selectedSource.lastRoom)}) →{' '}
                        <strong>{displayName}</strong> และลบรายชื่อต้นทางถาวร
                      </p>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={merging}
                          onClick={() => setSelectedSource(null)}
                          className="px-3 py-1.5 border border-gold-border/30 bg-surface text-text rounded-sm text-[11px] hover:bg-bg-alt cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          disabled={merging}
                          onClick={handleConfirmMerge}
                          className="px-3 py-1.5 bg-brand text-brand-contrast rounded-sm text-[11px] font-medium hover:bg-brand-hover cursor-pointer disabled:opacity-60"
                        >
                          {merging ? 'กำลังรวมรายชื่อ...' : 'ยืนยันรวมรายชื่อ'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto divide-y divide-gold-border/10 border border-gold-border/15 rounded-sm bg-surface">
                      {mergeCandidates.length === 0 ? (
                        <div className="p-3 text-center text-[11px] text-text-muted">
                          ไม่พบรายชื่ออื่นที่ตรงกับคำค้นหา
                        </div>
                      ) : (
                        mergeCandidates.map(({ student: cand, distance }) => (
                          <div
                            key={cand.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-bg-alt/60"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-text truncate">
                                {cand.prefix}
                                {cand.firstName} {cand.lastName}
                                {distance <= 2 && (
                                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 bg-warning-bg text-warning border border-warning/30 rounded-sm font-semibold">
                                    ชื่อคล้ายกัน
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-text-muted">
                                {formatClassShort(cand.lastLevel, cand.lastRoom)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedSource(cand)}
                              className="shrink-0 px-2.5 py-1 text-[11px] border border-gold-border/30 text-accent hover:bg-brand-soft rounded-sm transition-colors cursor-pointer"
                            >
                              เลือกรวม
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chronological Record List */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-heading border-b border-gold-border/15 pb-1.5">
              รายการทั้งหมด ({records.length})
            </h3>

            {loading ? (
              <div className="py-8 text-center text-xs text-text-muted">กำลังโหลดประวัติ...</div>
            ) : records.length === 0 ? (
              <div className="py-8 text-center text-xs text-text-muted bg-surface border border-gold-border/15 rounded-sm">
                ไม่มีรายการเข้าแถวสายในปีการศึกษา {academicYearTH}
              </div>
            ) : (
              <div className="space-y-2">
                {records.map((rec) => {
                  const r = resolveDisciplineRule(rec.seq, settings.rules);
                  return (
                    <div
                      key={rec.id}
                      className="p-3 bg-surface border border-gold-border/20 rounded-sm flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-bold bg-brand-soft text-accent rounded-sm tabular-nums">
                            ครั้งที่ {rec.seq}
                          </span>
                          <span className="font-semibold text-heading">
                            {formatThaiDisplayDate(rec.date)}
                          </span>
                          <span className="text-[11px] text-text-muted">
                            {formatClassShort(rec.studentSnapshot.level, rec.studentSnapshot.room)}
                          </span>
                        </div>
                        {r && (
                          <p className="text-[11px] text-text-muted leading-snug">
                            {r.measureText}
                            {r.points > 0 ? ` (-${r.points} คะแนน)` : ''}
                          </p>
                        )}
                        {rec.note && (
                          <p className="text-[11px] text-text">
                            <span className="text-text-muted">หมายเหตุ:</span> {rec.note}
                          </p>
                        )}
                        <p className="text-[10px] text-text-muted/80">
                          บันทึกโดย {rec.createdBy}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditRecord(rec)}
                          title="แก้ไขรายการนี้"
                          aria-label={`แก้ไขรายการวันที่ ${rec.date}`}
                          className="p-1.5 text-text-muted hover:text-accent hover:bg-bg-alt rounded-sm transition-colors cursor-pointer"
                        >
                          <PencilSimple size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec)}
                          title="ลบรายการนี้"
                          aria-label={`ลบรายการวันที่ ${rec.date}`}
                          className="p-1.5 text-text-muted hover:text-error hover:bg-error-bg rounded-sm transition-colors cursor-pointer"
                        >
                          <Trash size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
