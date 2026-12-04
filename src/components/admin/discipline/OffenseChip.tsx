/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Warning, WarningCircle } from '@phosphor-icons/react';

interface OffenseChipProps {
  seq: number;
  guardianMustAttend?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * เครื่องหมายแจ้งเตือนต่อท้ายชื่อสำหรับนักเรียนที่เข้าแถวสายตั้งแต่ครั้งที่ 2 ขึ้นไป
 * แสดงเฉพาะบนหน้าจอ (ซ่อนอัตโนมัติเมื่อพิมพ์ด้วย print:hidden) · ครั้งแรกไม่แสดงเครื่องหมาย
 */
export const OffenseChip: React.FC<OffenseChipProps> = ({
  seq,
  guardianMustAttend = false,
  compact = false,
  className = '',
}) => {
  if (!seq || seq < 2) return null;

  const isSevere = seq >= 4 || guardianMustAttend;
  const isMid = seq === 3 && !isSevere;

  const toneClass = isSevere
    ? 'bg-error-bg text-error border-error/40'
    : isMid
    ? 'bg-warning-bg text-warning border-warning/50'
    : 'bg-warning-bg/80 text-warning border-warning/30';

  const label = `ครั้งที่ ${seq}`;
  const titleText = isSevere
    ? `เข้าแถวสายสะสมครั้งที่ ${seq} ในปีการศึกษานี้ (ควรแจ้ง/เชิญผู้ปกครองตามระเบียบ)`
    : `เข้าแถวสายสะสมครั้งที่ ${seq} ในปีการศึกษานี้`;

  return (
    <span
      title={titleText}
      aria-label={titleText}
      className={`print:hidden inline-flex items-center gap-1 border rounded-sm font-semibold tabular-nums whitespace-nowrap align-middle ${
        compact ? 'text-[10px] px-1.5 py-0.5 leading-none' : 'text-[11px] px-2 py-0.5 leading-tight'
      } ${toneClass} ${className}`}
    >
      {isSevere ? (
        <WarningCircle size={compact ? 11 : 12} weight="fill" aria-hidden="true" />
      ) : (
        <Warning size={compact ? 11 : 12} weight="fill" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
};
