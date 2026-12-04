/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle, UserList, Warning, WarningCircle } from '@phosphor-icons/react';
import { DisciplineRule, LateRecord } from '../../../types';
import { formatClassShort, formatThaiDisplayDate } from '../../../lib/disciplineUtils';

interface LateRecordResultModalProps {
  open: boolean;
  record: LateRecord | null;
  rule: DisciplineRule | null;
  totalPointsInYear: number;
  onClose: () => void;
  onViewHistory?: (studentId: string) => void;
}

/**
 * ป็อปอัพ alertdialog หลังบันทึกนักเรียนเข้าแถวสายสำเร็จ
 * แจ้งลำดับครั้งสะสมในปีการศึกษาและมาตรการตามระเบียบโรงเรียน
 */
export const LateRecordResultModal: React.FC<LateRecordResultModalProps> = ({
  open,
  record,
  rule,
  totalPointsInYear,
  onClose,
  onViewHistory,
}) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || !record) return null;

  const snap = record.studentSnapshot;
  const seq = record.seq;
  const isFirst = seq === 1;
  const isSevere = seq >= 4 || Boolean(rule?.guardianMustAttend);
  const pointsThisTime = rule?.points ?? 0;

  const headerTone = isSevere
    ? 'bg-error-bg border-error/30 text-error'
    : !isFirst
    ? 'bg-warning-bg border-warning/30 text-warning'
    : 'bg-success-bg border-success/30 text-success';

  const countBoxTone = isSevere
    ? 'border-error/40 bg-error-bg/60 text-error'
    : !isFirst
    ? 'border-warning/40 bg-warning-bg/60 text-warning'
    : 'border-brand/30 bg-brand-soft text-accent';

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="late-result-title"
      aria-describedby="late-result-desc"
      className="fixed inset-0 z-[90] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-surface-elevated border border-gold-border/40 rounded-sm max-w-md w-full shadow-editorial overflow-hidden">
        {/* Top Status Bar */}
        <div className={`px-5 py-3 border-b flex items-center gap-2.5 text-xs font-semibold ${headerTone}`}>
          {isSevere ? (
            <WarningCircle size={18} weight="fill" className="shrink-0" aria-hidden="true" />
          ) : !isFirst ? (
            <Warning size={18} weight="fill" className="shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle size={18} weight="fill" className="shrink-0" aria-hidden="true" />
          )}
          <span>
            {isFirst
              ? 'บันทึกข้อมูลเรียบร้อย (ครั้งแรกในปีการศึกษา)'
              : isSevere
              ? `บันทึกเรียบร้อย · แจ้งเตือนสายซ้ำระดับสูง`
              : `บันทึกเรียบร้อย · นักเรียนเข้าแถวสายซ้ำ`}
          </span>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] text-text-muted">
                วันที่ {formatThaiDisplayDate(record.date)} · ปีการศึกษา {record.academicYearTH}
              </p>
              <h2
                id="late-result-title"
                className="font-serif text-lg sm:text-xl font-semibold text-heading mt-1 leading-snug break-words"
              >
                {snap.prefix}
                {snap.firstName} {snap.lastName}
              </h2>
              <p className="text-xs text-accent font-medium mt-0.5">
                {formatClassShort(snap.level, snap.room)}
              </p>
            </div>

            <div
              className={`shrink-0 px-3.5 py-2.5 rounded-sm border text-center min-w-[84px] ${countBoxTone}`}
            >
              <div className="text-[10px] font-medium uppercase tracking-wide opacity-90">
                ครั้งที่
              </div>
              <div className="text-3xl font-bold leading-none mt-0.5 tabular-nums">
                {seq}
              </div>
            </div>
          </div>

          {/* Rule & Measure Box */}
          <div
            id="late-result-desc"
            className="bg-surface border border-gold-border/25 rounded-sm p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2 border-b border-gold-border/15 pb-2">
              <span className="font-semibold text-heading">มาตรการตามระเบียบ</span>
              <span className="text-[10px] text-gold-text font-medium">
                ความผิดขั้นเบา ข้อ ๒๐.๑
              </span>
            </div>

            <p className="text-sm text-text leading-relaxed font-medium">
              {rule ? rule.measureText : 'ตักเตือนและบันทึกประวัติการเข้าแถวสาย'}
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="bg-surface-elevated border border-gold-border/15 rounded-sm px-3 py-2">
                <div className="text-[10px] text-text-muted">ตัดคะแนนครั้งนี้</div>
                <div
                  className={`text-sm font-bold tabular-nums mt-0.5 ${
                    pointsThisTime > 0 ? 'text-error' : 'text-heading'
                  }`}
                >
                  {pointsThisTime > 0 ? `-${pointsThisTime} คะแนน` : 'ไม่ตัดคะแนน'}
                </div>
              </div>
              <div className="bg-surface-elevated border border-gold-border/15 rounded-sm px-3 py-2">
                <div className="text-[10px] text-text-muted">ตัดคะแนนสะสมปีนี้</div>
                <div
                  className={`text-sm font-bold tabular-nums mt-0.5 ${
                    totalPointsInYear > 0 ? 'text-error' : 'text-heading'
                  }`}
                >
                  {totalPointsInYear > 0 ? `-${totalPointsInYear} คะแนน` : '0 คะแนน'}
                </div>
              </div>
            </div>

            {rule?.guardianMustAttend && (
              <div className="flex items-start gap-2 p-2.5 bg-error-bg border-l-2 border-error text-error rounded-sm text-[11px] font-medium">
                <WarningCircle size={15} weight="fill" className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>มาตรการนี้กำหนดให้แจ้ง/เชิญผู้ปกครองมารับทราบและดำเนินการร่วมกับโรงเรียน</span>
              </div>
            )}

            <p className="text-[10px] text-text-muted/85 pt-0.5">
              * ตรวจตัวเลขคะแนนความประพฤติกับระเบียบฉบับจริงก่อนใช้งาน (ปรับแก้ได้ในแท็บตั้งค่า)
            </p>
          </div>

          {record.note && (
            <p className="text-[11px] text-text-muted bg-bg-alt px-3 py-2 rounded-sm">
              <span className="font-semibold text-heading">หมายเหตุ:</span> {record.note}
            </p>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-gold-border/15">
            {onViewHistory && (
              <button
                type="button"
                onClick={() => {
                  const sid = record.studentId;
                  onClose();
                  onViewHistory(sid);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs border border-gold-border/30 text-text hover:bg-bg-alt rounded-sm transition-colors cursor-pointer"
              >
                <UserList size={14} weight="light" />
                <span>ดูประวัตินักเรียน</span>
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-medium bg-brand text-brand-contrast hover:bg-brand-hover rounded-sm transition-colors shadow-sm cursor-pointer"
            >
              รับทราบ / บันทึกคนต่อไป
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
