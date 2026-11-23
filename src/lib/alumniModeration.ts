/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { invalidatePublicDataCache } from './publicDataService';
import { ALUMNI_REQUEST_SLA_DAYS } from '../config/site';
import { Alumni, AlumniRequestStatus, AlumniRequestType } from '../types';

/**
 * Recompute published & consented alumni count for specific cohorts
 * and update `cohorts/{cohortId}.memberCount`.
 */
export async function syncCohortMemberCounts(targetCohortIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(targetCohortIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  try {
    const snap = await getDocs(collection(db, 'alumni'));
    const counts = new Map<string, number>();
    snap.forEach((d) => {
      const a = d.data() as Alumni;
      if (a.published && a.status === 'approved' && a.consent?.publishProfile && a.cohortId) {
        counts.set(a.cohortId, (counts.get(a.cohortId) || 0) + 1);
      }
    });

    const nowISO = new Date().toISOString();
    await Promise.all(
      uniqueIds.map(async (cid) => {
        const cohortRef = doc(db, 'cohorts', cid);
        const cohortSnap = await getDoc(cohortRef);
        if (!cohortSnap.exists()) return;
        const approvedCount = counts.get(cid) || 0;
        await updateDoc(cohortRef, {
          memberCount: approvedCount,
          updatedAt: nowISO,
        });
      })
    );
    invalidatePublicDataCache('cohorts');
  } catch (err) {
    console.warn('Could not sync cohort member count:', err);
  }
}

export const ALUMNI_REQUEST_TYPE_LABELS: Record<AlumniRequestType, string> = {
  edit: 'ขอแก้ไขข้อมูล',
  remove: 'ขอลบข้อมูลถาวร',
  withdraw_consent: 'ถอนความยินยอม PDPA',
  add_missing: 'แจ้งเพิ่มรายชื่อตกหล่น',
};

export function getAlumniRequestTypeLabel(type?: string): string {
  if (!type) return 'คำร้องทั่วไป';
  return ALUMNI_REQUEST_TYPE_LABELS[type as AlumniRequestType] || 'คำร้องทั่วไป';
}

export const ALUMNI_REQUEST_STATUS_META: Record<
  AlumniRequestStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'รอดำเนินการ',
    className: 'bg-warning-bg text-warning border border-warning/35',
  },
  in_review: {
    label: 'กำลังตรวจสอบ',
    className: 'bg-info-bg text-info border border-info/35',
  },
  completed: {
    label: 'ดำเนินการแล้ว',
    className: 'bg-success-bg text-success border border-success/35',
  },
  rejected: {
    label: 'ไม่ผ่าน / ปฏิเสธ',
    className: 'bg-error-bg text-error border border-error/35',
  },
};

export interface RequestSlaInfo {
  elapsedDays: number;
  remainingDays: number;
  isOverdue: boolean;
  isUrgent: boolean;
  label: string;
}

export function computeRequestSlaInfo(
  createdAtISO?: string,
  status?: AlumniRequestStatus
): RequestSlaInfo {
  if (status === 'completed' || status === 'rejected') {
    return {
      elapsedDays: 0,
      remainingDays: ALUMNI_REQUEST_SLA_DAYS,
      isOverdue: false,
      isUrgent: false,
      label: 'ปิดคำร้องแล้ว',
    };
  }

  const ts = createdAtISO ? new Date(createdAtISO).getTime() : NaN;
  if (Number.isNaN(ts)) {
    return {
      elapsedDays: 0,
      remainingDays: ALUMNI_REQUEST_SLA_DAYS,
      isOverdue: false,
      isUrgent: false,
      label: `กำหนด ${ALUMNI_REQUEST_SLA_DAYS} วัน`,
    };
  }

  const elapsedDays = Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
  const remainingDays = ALUMNI_REQUEST_SLA_DAYS - elapsedDays;
  const isOverdue = remainingDays < 0;
  const isUrgent = !isOverdue && remainingDays <= 2;

  let label = `เหลือเวลา ${remainingDays} วัน`;
  if (isOverdue) {
    label = `เกินกำหนด ${Math.abs(remainingDays)} วัน`;
  } else if (remainingDays === 0) {
    label = 'ครบกำหนดวันนี้';
  }

  return {
    elapsedDays,
    remainingDays,
    isOverdue,
    isUrgent,
    label,
  };
}

export function logAndNormalizeFirestorePermission(
  error: unknown,
  op: OperationType,
  path: string
): void {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
    try {
      handleFirestoreError(error, op, path);
    } catch {
      // Structured JSON already emitted to console.error by handleFirestoreError
    }
  }
}
