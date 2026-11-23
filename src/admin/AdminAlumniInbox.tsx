/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle,
  Clock,
  EyeSlash,
  LockKey,
  ShieldWarning,
  Trash,
  UserCheck,
  XCircle,
} from '@phosphor-icons/react';
import { db, OperationType } from '../lib/firebase';
import {
  Alumni,
  AlumniPrivateSubmission,
  AlumniRequest,
  AlumniRequestStatus,
  AlumniRequestType,
  AlumniStatus,
  Cohort,
} from '../types';
import { formatThaiDate, formatThaiDateTime } from '../lib/format';
import { formatAlumniFullName, getAlumniDisplayRooms } from '../lib/alumniUtils';
import { pick } from '../lib/l10n';
import { invalidatePublicDataCache } from '../lib/publicDataService';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import { ALUMNI_REQUEST_SLA_DAYS } from '../config/site';
import {
  ALUMNI_REQUEST_STATUS_META,
  computeRequestSlaInfo,
  getAlumniRequestTypeLabel,
  logAndNormalizeFirestorePermission,
  syncCohortMemberCounts,
} from '../lib/alumniModeration';

type InboxTab = 'submissions' | 'requests';

const SUBMISSION_STATUS_BADGE: Record<AlumniStatus, { label: string; className: string }> = {
  pending: {
    label: 'รอตรวจสอบ',
    className: 'bg-warning-bg text-warning border border-warning/35',
  },
  approved: {
    label: 'อนุมัติแล้ว',
    className: 'bg-success-bg text-success border border-success/35',
  },
  rejected: {
    label: 'ไม่ผ่าน',
    className: 'bg-error-bg text-error border border-error/35',
  },
};

export const AdminAlumniInbox: React.FC = () => {
  const [activeTab, setActiveTab] = useState<InboxTab>('submissions');
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [alumniList, setAlumniList] = useState<Alumni[]>([]);
  const [requestsList, setRequestsList] = useState<AlumniRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [successModalTitle, setSuccessModalTitle] = useState('');

  // Submissions tab filters
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | AlumniStatus>('pending');
  const [subCohortFilter, setSubCohortFilter] = useState<string>('all');
  const [subSearch, setSubSearch] = useState('');

  // Requests tab filters
  const [reqStatusFilter, setReqStatusFilter] = useState<'active' | 'all' | AlumniRequestStatus>('active');
  const [reqTypeFilter, setReqTypeFilter] = useState<'all' | AlumniRequestType>('all');
  const [reqSearch, setReqSearch] = useState('');

  // Active submission inspection modal
  const [activeSubmission, setActiveSubmission] = useState<Alumni | null>(null);
  const [privateSubmission, setPrivateSubmission] = useState<AlumniPrivateSubmission | null>(null);
  const [loadingPrivateSub, setLoadingPrivateSub] = useState(false);

  // Active request inspection modal
  const [activeRequest, setActiveRequest] = useState<AlumniRequest | null>(null);
  const [targetAlumni, setTargetAlumni] = useState<Alumni | null>(null);
  const [targetPrivate, setTargetPrivate] = useState<AlumniPrivateSubmission | null>(null);
  const [loadingTargetAlumni, setLoadingTargetAlumni] = useState(false);
  const [reqEditStatus, setReqEditStatus] = useState<AlumniRequestStatus>('pending');
  const [reqAdminNote, setReqAdminNote] = useState('');

  // In-app destructive action confirmation modal
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { kind: 'delete_submission'; alumni: Alumni }
    | { kind: 'withdraw_consent_request'; req: AlumniRequest; target: Alumni }
    | { kind: 'delete_target_request'; req: AlumniRequest; target: Alumni }
  >(null);

  const fetchAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cohortsSnap, alumniSnap, reqSnap] = await Promise.all([
        getDocs(collection(db, 'cohorts')),
        getDocs(collection(db, 'alumni')),
        getDocs(collection(db, 'alumni_requests')),
      ]);

      const cList: Cohort[] = [];
      cohortsSnap.forEach((d) => cList.push({ id: d.id, ...d.data() } as Cohort));
      cList.sort((a, b) => (b.number || 0) - (a.number || 0));

      const aList: Alumni[] = [];
      alumniSnap.forEach((d) => aList.push({ id: d.id, ...d.data() } as Alumni));
      aList.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      const rList: AlumniRequest[] = [];
      reqSnap.forEach((d) => rList.push({ id: d.id, ...d.data() } as AlumniRequest));
      rList.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      setCohorts(cList);
      setAlumniList(aList);
      setRequestsList(rList);
    } catch (err) {
      console.error('Failed to load alumni inbox:', err);
      logAndNormalizeFirestorePermission(err, OperationType.LIST, 'alumni_inbox');
      setErrorMsg('ไม่สามารถโหลดข้อมูลกล่องรับศิษย์เก่าได้ กรุณาตรวจสอบสิทธิ์หรือลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAll();
  }, []);

  const cohortMap = useMemo(() => {
    const map = new Map<string, Cohort>();
    cohorts.forEach((c) => {
      if (c.id) map.set(c.id, c);
    });
    return map;
  }, [cohorts]);

  const pendingSubmissionCount = useMemo(
    () => alumniList.filter((a) => a.status === 'pending').length,
    [alumniList]
  );

  const activeRequestCount = useMemo(
    () => requestsList.filter((r) => r.status === 'pending' || r.status === 'in_review').length,
    [requestsList]
  );

  // Filtered submissions
  const filteredSubmissions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return alumniList.filter((item) => {
      if (subStatusFilter !== 'all' && item.status !== subStatusFilter) return false;
      if (subCohortFilter !== 'all' && item.cohortId !== subCohortFilter) return false;
      if (!q) return true;
      const nickStr =
        typeof item.nickname === 'string'
          ? item.nickname
          : `${item.nickname?.th || ''} ${item.nickname?.en || ''}`;
      const hay = [
        item.prefix?.th || '',
        item.firstName?.th || '',
        item.lastName?.th || '',
        item.firstName?.en || '',
        item.lastName?.en || '',
        nickStr,
        item.classroomM3 || '',
        item.classroom || '',
        item.referenceCode || '',
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [alumniList, subStatusFilter, subCohortFilter, subSearch]);

  // Filtered requests
  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return requestsList.filter((req) => {
      if (reqStatusFilter === 'active') {
        if (req.status !== 'pending' && req.status !== 'in_review') return false;
      } else if (reqStatusFilter !== 'all' && req.status !== reqStatusFilter) {
        return false;
      }
      if (reqTypeFilter !== 'all' && req.type !== reqTypeFilter) return false;
      if (!q) return true;
      const hay = [
        req.referenceCode || '',
        req.requesterName || '',
        req.requesterContact || '',
        req.details || '',
        req.targetAlumniId || '',
        req.cohortNumber ? String(req.cohortNumber) : '',
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [requestsList, reqStatusFilter, reqTypeFilter, reqSearch]);

  const handleOpenSubmission = async (item: Alumni) => {
    setActiveSubmission(item);
    setPrivateSubmission(null);
    if (!item.id) return;

    setLoadingPrivateSub(true);
    try {
      const privSnap = await getDoc(doc(db, 'alumni_private', item.id));
      if (privSnap.exists()) {
        setPrivateSubmission(privSnap.data() as AlumniPrivateSubmission);
      }
    } catch (err) {
      console.warn('Could not fetch private verification doc:', err);
      logAndNormalizeFirestorePermission(err, OperationType.GET, `alumni_private/${item.id}`);
    } finally {
      setLoadingPrivateSub(false);
    }
  };

  const handleModerateSubmission = async (
    item: Alumni,
    nextStatus: AlumniStatus,
    nextPublished: boolean
  ) => {
    if (!item.id) return;
    if (nextPublished && !item.consent?.publishProfile) {
      setErrorMsg('ไม่สามารถเผยแพร่ได้เนื่องจากเจ้าของข้อมูลยังไม่ได้ยินยอมเผยแพร่โปรไฟล์');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const nowISO = new Date().toISOString();
      await updateDoc(doc(db, 'alumni', item.id), {
        status: nextStatus,
        published: nextStatus === 'approved' ? nextPublished : false,
        updatedAt: nowISO,
      });

      await syncCohortMemberCounts([item.cohortId]);
      invalidatePublicDataCache('alumni');

      setActiveSubmission(null);
      await fetchAll();

      if (nextStatus === 'approved' && nextPublished) {
        setSuccessModalTitle('อนุมัติและเผยแพร่ข้อมูลศิษย์เก่าแล้ว');
      } else if (nextStatus === 'approved') {
        setSuccessModalTitle('อนุมัติรายการ (ยังไม่เผยแพร่สาธารณะ) แล้ว');
      } else {
        setSuccessModalTitle('ปฏิเสธรายการส่งข้อมูลแล้ว');
      }
    } catch (err) {
      console.error('Failed to moderate alumni submission:', err);
      logAndNormalizeFirestorePermission(err, OperationType.UPDATE, `alumni/${item.id}`);
      setErrorMsg('ไม่สามารถอัปเดตผลการพิจารณาได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRequest = async (req: AlumniRequest) => {
    setActiveRequest(req);
    setReqEditStatus(req.status);
    setReqAdminNote(req.adminNote || '');
    setTargetAlumni(null);
    setTargetPrivate(null);

    if (!req.targetAlumniId) return;

    setLoadingTargetAlumni(true);
    try {
      const [alumSnap, privSnap] = await Promise.all([
        getDoc(doc(db, 'alumni', req.targetAlumniId)),
        getDoc(doc(db, 'alumni_private', req.targetAlumniId)).catch(() => null),
      ]);
      if (alumSnap.exists()) {
        setTargetAlumni({ id: alumSnap.id, ...alumSnap.data() } as Alumni);
      }
      if (privSnap && privSnap.exists()) {
        setTargetPrivate(privSnap.data() as AlumniPrivateSubmission);
      }
    } catch (err) {
      console.warn('Could not fetch target alumni for request:', err);
    } finally {
      setLoadingTargetAlumni(false);
    }
  };

  const handleSaveRequestStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequest?.id) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      const nowISO = new Date().toISOString();
      await updateDoc(doc(db, 'alumni_requests', activeRequest.id), {
        status: reqEditStatus,
        adminNote: reqAdminNote.trim(),
        updatedAt: nowISO,
      });

      setActiveRequest(null);
      await fetchAll();
      setSuccessModalTitle('บันทึกสถานะและหมายเหตุคำร้องเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Failed to update alumni request:', err);
      logAndNormalizeFirestorePermission(err, OperationType.UPDATE, `alumni_requests/${activeRequest.id}`);
      setErrorMsg('ไม่สามารถบันทึกสถานะคำร้องได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    setSaving(true);
    setErrorMsg(null);

    try {
      const nowISO = new Date().toISOString();

      if (confirmAction.kind === 'delete_submission') {
        const target = confirmAction.alumni;
        if (target.id) {
          await deleteDoc(doc(db, 'alumni', target.id));
          await deleteDoc(doc(db, 'alumni_private', target.id)).catch(() => {});
          await syncCohortMemberCounts([target.cohortId]);
          invalidatePublicDataCache('alumni');
        }
        setConfirmAction(null);
        setActiveSubmission(null);
        await fetchAll();
        setSuccessModalTitle('ลบรายการข้อมูลศิษย์เก่าถาวรแล้ว');
        return;
      }

      if (confirmAction.kind === 'withdraw_consent_request') {
        const { req, target } = confirmAction;
        if (target.id) {
          await updateDoc(doc(db, 'alumni', target.id), {
            published: false,
            contacts: {},
            'consent.publishProfile': false,
            'consent.publishContacts': false,
            'consent.evidenceNote':
              reqAdminNote.trim() || `ถอนความยินยอมตามคำร้อง ${req.referenceCode}`,
            updatedAt: nowISO,
          });
          await syncCohortMemberCounts([target.cohortId]);
          invalidatePublicDataCache('alumni');
        }
        if (req.id) {
          await updateDoc(doc(db, 'alumni_requests', req.id), {
            status: 'completed',
            adminNote:
              reqAdminNote.trim() ||
              `ดำเนินการถอนความยินยอม ปิดการเผยแพร่และล้างช่องทางติดต่อสาธารณะแล้ว (${nowISO})`,
            updatedAt: nowISO,
          });
        }
        setConfirmAction(null);
        setActiveRequest(null);
        await fetchAll();
        setSuccessModalTitle('ถอนความยินยอม ซ่อนโปรไฟล์ และปิดคำร้องเรียบร้อยแล้ว');
        return;
      }

      if (confirmAction.kind === 'delete_target_request') {
        const { req, target } = confirmAction;
        if (target.id) {
          await deleteDoc(doc(db, 'alumni', target.id));
          await deleteDoc(doc(db, 'alumni_private', target.id)).catch(() => {});
          await syncCohortMemberCounts([target.cohortId]);
          invalidatePublicDataCache('alumni');
        }
        if (req.id) {
          await updateDoc(doc(db, 'alumni_requests', req.id), {
            status: 'completed',
            adminNote:
              reqAdminNote.trim() ||
              `ดำเนินการลบข้อมูลศิษย์เก่าออกจากระบบถาวรตามคำร้องแล้ว (${nowISO})`,
            updatedAt: nowISO,
          });
        }
        setConfirmAction(null);
        setActiveRequest(null);
        await fetchAll();
        setSuccessModalTitle('ลบข้อมูลศิษย์เก่าเป้าหมายและปิดคำร้องเรียบร้อยแล้ว');
      }
    } catch (err) {
      console.error('Failed executing confirmed moderation action:', err);
      setErrorMsg('เกิดข้อผิดพลาดระหว่างดำเนินการ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            กล่องรับตรวจสอบศิษย์เก่าและคำร้อง PDPA
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            พิจารณาข้อมูลที่ศิษย์เก่าส่งเข้ามาใหม่ และดำเนินการคำร้องขอแก้ไข ลบ หรือถอนความยินยอมภายใน {ALUMNI_REQUEST_SLA_DAYS} วัน
          </p>
        </div>

        <Link
          to="/admin/alumni"
          className="px-4 py-2 bg-surface-elevated border border-gold-border/35 text-xs font-medium text-heading hover:border-gold rounded-sm transition-colors self-start sm:self-auto"
        >
          ไปทะเบียนศิษย์เก่าทั้งหมด →
        </Link>
      </div>

      {errorMsg && (
        <div className="p-3 bg-error-bg border border-error/35 rounded-sm text-xs text-error flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold ml-4 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gold-border/20">
        <button
          type="button"
          onClick={() => setActiveTab('submissions')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'submissions'
              ? 'border-gold text-accent bg-brand-soft/45'
              : 'border-transparent text-text-muted hover:text-heading'
          }`}
        >
          <UserCheck size={16} weight="light" />
          <span>รายการส่งข้อมูลศิษย์เก่าใหม่</span>
          {pendingSubmissionCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-warning text-brand-contrast text-[10px] font-bold tabular-nums">
              {pendingSubmissionCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'requests'
              ? 'border-gold text-accent bg-brand-soft/45'
              : 'border-transparent text-text-muted hover:text-heading'
          }`}
        >
          <ShieldWarning size={16} weight="light" />
          <span>คำร้องแก้ไข / ลบ / ถอนความยินยอม</span>
          {activeRequestCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-error text-brand-contrast text-[10px] font-bold tabular-nums">
              {activeRequestCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: SUBMISSIONS */}
      {activeTab === 'submissions' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-surface border border-gold-border/20 rounded-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={subStatusFilter}
                onChange={(e) => setSubStatusFilter(e.target.value as 'all' | AlumniStatus)}
                className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
              >
                <option value="pending">รอตรวจสอบ ({pendingSubmissionCount})</option>
                <option value="approved">อนุมัติแล้ว</option>
                <option value="rejected">ไม่ผ่าน / ปฏิเสธ</option>
                <option value="all">ทั้งหมด</option>
              </select>

              <select
                value={subCohortFilter}
                onChange={(e) => setSubCohortFilter(e.target.value)}
                className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
              >
                <option value="all">ทุกรุ่น</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    รุ่นที่ {c.number} · {c.name?.th}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={subSearch}
              onChange={(e) => setSubSearch(e.target.value)}
              placeholder="ค้นหาชื่อ ชื่อเล่น หรือรหัส AL-..."
              className="w-full lg:w-72 border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
            />
          </div>

          {/* Table */}
          <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดรายการส่งข้อมูล...</div>
            ) : filteredSubmissions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                    <tr>
                      <th className="py-3 px-4">ภาพเปรียบเทียบ</th>
                      <th className="py-3 px-4">ชื่อ–นามสกุล / รหัส</th>
                      <th className="py-3 px-4">รุ่น / ห้อง</th>
                      <th className="py-3 px-4">ความยินยอม PDPA</th>
                      <th className="py-3 px-4">วันที่ส่ง</th>
                      <th className="py-3 px-4">สถานะ</th>
                      <th className="py-3 px-4 text-center">พิจารณา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold-border/10">
                    {filteredSubmissions.map((item) => {
                      const cohort = cohortMap.get(item.cohortId);
                      const fullName = formatAlumniFullName(item, 'th');
                      const nick = pick(item.nickname, 'th').text;
                      const badge = SUBMISSION_STATUS_BADGE[item.status] || SUBMISSION_STATUS_BADGE.pending;

                      return (
                        <tr key={item.id} className="hover:bg-bg-alt/60 transition-colors">
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-1.5">
                              <div className="w-9 h-11 bg-bg-alt border border-gold-border/20 rounded-sm overflow-hidden shrink-0">
                                {item.photoThen?.url && (
                                  <img
                                    src={item.photoThen.url}
                                    alt={`${fullName} สมัยเรียน`}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                              <div className="w-9 h-11 bg-bg-alt border border-gold-border/20 rounded-sm overflow-hidden shrink-0">
                                {item.photoNow?.url && (
                                  <img
                                    src={item.photoNow.url}
                                    alt={`${fullName} ปัจจุบัน`}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-heading">
                              {fullName}
                              {nick && <span className="text-gold-text font-normal ml-1">({nick})</span>}
                            </div>
                            <div className="text-[10px] font-mono text-text-muted mt-0.5">
                              {item.referenceCode} · {item.submittedBy === 'alumni' ? 'เจ้าตัวส่งเอง' : 'แอดมินบันทึก'}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-text">
                              {cohort ? `รุ่นที่ ${cohort.number}` : item.cohortId}
                            </div>
                            <div className="text-[11px] text-gold-text">
                              {getAlumniDisplayRooms(item).join(' · ') || '-'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[11px] space-y-0.5 whitespace-nowrap">
                            <div className={item.consent?.publishProfile ? 'text-success' : 'text-error'}>
                              โปรไฟล์: {item.consent?.publishProfile ? 'ยินยอม' : 'ไม่ยินยอม'}
                            </div>
                            <div className={item.consent?.publishContacts ? 'text-accent' : 'text-text-muted'}>
                              ติดต่อ: {item.consent?.publishContacts ? 'เปิดสาธารณะ' : 'ปิดไว้'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                            {formatThaiDate(item.createdAt, true)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-sm text-[10px] font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleOpenSubmission(item)}
                              className="px-3 py-1.5 bg-brand text-brand-contrast hover:bg-brand-hover rounded-sm text-xs font-medium transition-colors cursor-pointer"
                            >
                              ตรวจดู / พิจารณา
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-12 text-center text-xs text-text-muted">
                {subStatusFilter === 'pending'
                  ? 'ไม่มีรายการศิษย์เก่าที่รอตรวจสอบในขณะนี้'
                  : 'ไม่พบรายการศิษย์เก่าที่ตรงตามเงื่อนไข'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-surface border border-gold-border/20 rounded-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={reqStatusFilter}
                onChange={(e) =>
                  setReqStatusFilter(e.target.value as 'active' | 'all' | AlumniRequestStatus)
                }
                className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
              >
                <option value="active">รอดำเนินการ / กำลังตรวจสอบ ({activeRequestCount})</option>
                <option value="pending">รอดำเนินการเท่านั้น</option>
                <option value="in_review">กำลังตรวจสอบเท่านั้น</option>
                <option value="completed">ดำเนินการเสร็จสิ้นแล้ว</option>
                <option value="rejected">ไม่ผ่าน / ปฏิเสธ</option>
                <option value="all">ทั้งหมด</option>
              </select>

              <select
                value={reqTypeFilter}
                onChange={(e) => setReqTypeFilter(e.target.value as 'all' | AlumniRequestType)}
                className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
              >
                <option value="all">ทุกประเภทคำร้อง</option>
                <option value="withdraw_consent">ถอนความยินยอม PDPA</option>
                <option value="remove">ขอลบข้อมูลถาวร</option>
                <option value="edit">ขอแก้ไขข้อมูล</option>
                <option value="add_missing">แจ้งเพิ่มรายชื่อตกหล่น</option>
              </select>
            </div>

            <input
              type="text"
              value={reqSearch}
              onChange={(e) => setReqSearch(e.target.value)}
              placeholder="ค้นหารหัส REQ-... ชื่อผู้ยื่น หรือรายละเอียด..."
              className="w-full lg:w-72 border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
            />
          </div>

          {/* Requests Table */}
          <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดคำร้อง...</div>
            ) : filteredRequests.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                    <tr>
                      <th className="py-3 px-4">รหัสคำร้อง</th>
                      <th className="py-3 px-4">ประเภทคำร้อง</th>
                      <th className="py-3 px-4">ผู้ยื่นคำร้อง / รายละเอียด</th>
                      <th className="py-3 px-4">กรอบเวลา ({ALUMNI_REQUEST_SLA_DAYS} วัน)</th>
                      <th className="py-3 px-4">สถานะ</th>
                      <th className="py-3 px-4 text-center">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gold-border/10">
                    {filteredRequests.map((req) => {
                      const statusMeta =
                        ALUMNI_REQUEST_STATUS_META[req.status] || ALUMNI_REQUEST_STATUS_META.pending;
                      const sla = computeRequestSlaInfo(req.createdAt, req.status);

                      return (
                        <tr key={req.id} className="hover:bg-bg-alt/60 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-accent whitespace-nowrap">
                            {req.referenceCode}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-sm text-[10px] font-semibold border ${
                                req.type === 'remove' || req.type === 'withdraw_consent'
                                  ? 'bg-error-bg text-error border-error/30'
                                  : 'bg-brand-soft text-accent border-gold-border/35'
                              }`}
                            >
                              {getAlumniRequestTypeLabel(req.type)}
                            </span>
                            {req.cohortNumber && (
                              <div className="text-[10px] text-text-muted mt-1">
                                รุ่นที่ {req.cohortNumber}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 max-w-sm">
                            <div className="font-semibold text-heading">{req.requesterName}</div>
                            <div className="text-[11px] text-text-muted line-clamp-1 mt-0.5">
                              {req.details}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="text-[11px] text-text-muted">
                              {formatThaiDate(req.createdAt, true)}
                            </div>
                            <div
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold mt-0.5 ${
                                sla.isOverdue
                                  ? 'text-error'
                                  : sla.isUrgent
                                  ? 'text-warning'
                                  : 'text-text-muted'
                              }`}
                            >
                              <Clock size={12} weight="bold" />
                              <span>{sla.label}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-sm text-[10px] font-medium ${statusMeta.className}`}>
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleOpenRequest(req)}
                              className="px-3 py-1.5 bg-brand text-brand-contrast hover:bg-brand-hover rounded-sm text-xs font-medium transition-colors cursor-pointer"
                            >
                              ดำเนินการ
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-12 text-center text-xs text-text-muted">
                ไม่มีคำร้องแก้ไขหรือถอนความยินยอมตามเงื่อนไขที่เลือก
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: SUBMISSION INSPECTION */}
      {activeSubmission && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/45 max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 md:p-7 space-y-5 shadow-editorial my-8 text-xs">
            <div className="flex items-start justify-between gap-4 border-b border-gold-border/20 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-accent">
                    {activeSubmission.referenceCode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-sm text-[10px] font-medium ${
                      (SUBMISSION_STATUS_BADGE[activeSubmission.status] || SUBMISSION_STATUS_BADGE.pending)
                        .className
                    }`}
                  >
                    {(SUBMISSION_STATUS_BADGE[activeSubmission.status] || SUBMISSION_STATUS_BADGE.pending).label}
                  </span>
                </div>
                <h2 className="font-serif text-xl font-semibold text-heading mt-1">
                  {formatAlumniFullName(activeSubmission, 'th')}
                  {pick(activeSubmission.nickname, 'th').text && (
                    <span className="text-gold-text font-normal ml-2">
                      ({pick(activeSubmission.nickname, 'th').text})
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-text-muted mt-0.5">
                  {cohortMap.get(activeSubmission.cohortId)
                    ? `รุ่นที่ ${cohortMap.get(activeSubmission.cohortId)!.number} · ${
                        cohortMap.get(activeSubmission.cohortId)!.name?.th
                      }`
                    : activeSubmission.cohortId}{' '}
                  · ห้อง {getAlumniDisplayRooms(activeSubmission).join(' / ') || '-'} · ส่งเมื่อ{' '}
                  {formatThaiDateTime(activeSubmission.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubmission(null)}
                className="text-text-muted hover:text-heading text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Dual Photo Side-by-Side Comparison */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="font-semibold text-heading block">รูปสมัยเรียน (Then)</span>
                <div className="aspect-[3/4] w-full bg-bg-alt border border-gold-border/25 rounded-sm overflow-hidden">
                  {activeSubmission.photoThen?.url && (
                    <img
                      src={activeSubmission.photoThen.url}
                      alt={activeSubmission.photoThen.alt || 'รูปสมัยเรียน'}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="font-semibold text-heading block">รูปปัจจุบัน (Now)</span>
                <div className="aspect-[3/4] w-full bg-bg-alt border border-gold-border/25 rounded-sm overflow-hidden">
                  {activeSubmission.photoNow?.url && (
                    <img
                      src={activeSubmission.photoNow.url}
                      alt={activeSubmission.photoNow.alt || 'รูปปัจจุบัน'}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* English Names if provided */}
            {(activeSubmission.firstName?.en || activeSubmission.lastName?.en) && (
              <div className="p-3 bg-surface border border-gold-border/20 rounded-sm">
                <span className="text-[11px] text-gold-text font-semibold block">
                  ชื่อภาษาอังกฤษที่ส่งมา:
                </span>
                <p className="text-heading font-medium mt-0.5">
                  {formatAlumniFullName(activeSubmission, 'en')}
                  {pick(activeSubmission.nickname, 'en').text &&
                    ` (${pick(activeSubmission.nickname, 'en').text})`}
                </p>
              </div>
            )}

            {/* Confidential Verification Info (Admin Only) */}
            <div className="p-4 bg-brand-soft/45 border border-gold-border/35 rounded-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-heading">
                <LockKey size={15} weight="bold" className="text-accent" />
                <span>ข้อมูลยืนยันตัวตน (สำหรับผู้ดูแล):</span>
              </div>
              {loadingPrivateSub ? (
                <p className="text-text-muted">กำลังโหลดข้อมูลยืนยันตัวตน...</p>
              ) : privateSubmission ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-text">
                  <div>
                    <span className="text-[10px] text-text-muted block">เลขประจำตัวนักเรียน</span>
                    <span className="font-mono font-semibold">
                      {privateSubmission.studentId || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted block">เบอร์โทรศัพท์</span>
                    <span className="font-mono font-semibold">
                      {privateSubmission.phone || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted block">อีเมลติดต่อกลับ</span>
                    <span className="font-mono break-all">
                      {privateSubmission.email || '-'}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-text-muted italic">
                  ไม่พบข้อมูลยืนยันตัวตนในเอกสารลับ (อาจบันทึกโดยผู้ดูแลระบบโดยตรง)
                </p>
              )}
            </div>

            {/* Consent & Requested Contacts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 bg-surface border border-gold-border/20 rounded-sm space-y-1.5">
                <span className="font-semibold text-heading block">ความยินยอม PDPA</span>
                <p className={activeSubmission.consent?.publishProfile ? 'text-success' : 'text-error'}>
                  • เผยแพร่โปรไฟล์สาธารณะ: {activeSubmission.consent?.publishProfile ? 'ยินยอม' : 'ไม่ยินยอม'}
                </p>
                <p className={activeSubmission.consent?.publishContacts ? 'text-accent' : 'text-text-muted'}>
                  • เปิดเผยช่องทางติดต่อ: {activeSubmission.consent?.publishContacts ? 'ยินยอม' : 'ไม่ยินยอม'}
                </p>
                <p className="text-text-muted">
                  • ความยินยอมผู้ปกครอง (&lt;20 ปี): {activeSubmission.consent?.guardianConsent ? 'ระบุว่ายินยอม' : 'ไม่ได้ระบุ'}
                </p>
              </div>

              <div className="p-3.5 bg-surface border border-gold-border/20 rounded-sm space-y-1.5">
                <span className="font-semibold text-heading block">ช่องทางติดต่อที่จะเผยแพร่</span>
                {activeSubmission.consent?.publishContacts ? (
                  <div className="space-y-1 text-text">
                    <p>Instagram: {activeSubmission.contacts?.instagram || '-'}</p>
                    <p>Facebook: {activeSubmission.contacts?.facebook || '-'}</p>
                    <p>LINE: {activeSubmission.contacts?.line || '-'}</p>
                    <p>TikTok: {activeSubmission.contacts?.tiktok || '-'}</p>
                  </div>
                ) : (
                  <p className="text-text-muted italic">ผู้ส่งไม่ยินยอมเปิดเผยช่องทางติดต่อ</p>
                )}
              </div>
            </div>

            {/* Moderation Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gold-border/20">
              <div className="flex flex-wrap items-center gap-2">
                {activeSubmission.id && (
                  <Link
                    to={`/admin/alumni?edit=${encodeURIComponent(activeSubmission.id)}`}
                    className="px-3.5 py-2 border border-gold-border/35 bg-surface text-heading hover:border-gold rounded-sm font-medium transition-colors"
                  >
                    แก้ไขข้อมูลเพิ่มเติม ↗
                  </Link>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    setConfirmAction({ kind: 'delete_submission', alumni: activeSubmission })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-error/30 text-error hover:bg-error-bg rounded-sm font-medium transition-colors cursor-pointer"
                >
                  <Trash size={14} weight="bold" />
                  <span>ลบรายการ</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleModerateSubmission(activeSubmission, 'rejected', false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-error-bg text-error border border-error/30 hover:bg-error/15 rounded-sm font-semibold transition-colors cursor-pointer"
                >
                  <XCircle size={15} weight="bold" />
                  <span>ปฏิเสธ</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleModerateSubmission(activeSubmission, 'approved', false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-gold-border/35 bg-surface text-heading hover:bg-bg-alt rounded-sm font-semibold transition-colors cursor-pointer"
                >
                  <EyeSlash size={15} weight="bold" />
                  <span>อนุมัติ (ซ่อนไว้ก่อน)</span>
                </button>
                <button
                  type="button"
                  disabled={saving || !activeSubmission.consent?.publishProfile}
                  onClick={() => void handleModerateSubmission(activeSubmission, 'approved', true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-brand text-brand-contrast hover:bg-brand-hover disabled:opacity-50 rounded-sm font-semibold transition-colors cursor-pointer shadow-sm"
                >
                  <CheckCircle size={15} weight="bold" />
                  <span>อนุมัติและเผยแพร่ทันที</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: REQUEST RESOLUTION */}
      {activeRequest && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/45 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 md:p-7 space-y-5 shadow-editorial my-8 text-xs">
            <div className="flex items-start justify-between gap-4 border-b border-gold-border/20 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-accent">
                    {activeRequest.referenceCode}
                  </span>
                  <span className="px-2 py-0.5 rounded-sm text-[10px] font-semibold bg-brand-soft text-accent border border-gold-border/30">
                    {getAlumniRequestTypeLabel(activeRequest.type)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-sm text-[10px] font-medium ${
                      (
                        ALUMNI_REQUEST_STATUS_META[activeRequest.status] ||
                        ALUMNI_REQUEST_STATUS_META.pending
                      ).className
                    }`}
                  >
                    {(
                      ALUMNI_REQUEST_STATUS_META[activeRequest.status] ||
                      ALUMNI_REQUEST_STATUS_META.pending
                    ).label}
                  </span>
                </div>
                <h2 className="font-serif text-xl font-semibold text-heading mt-1">
                  คำร้องจาก: {activeRequest.requesterName}
                </h2>
                <p className="text-[11px] text-text-muted mt-0.5">
                  ยื่นเมื่อ {formatThaiDateTime(activeRequest.createdAt)} ·{' '}
                  {computeRequestSlaInfo(activeRequest.createdAt, activeRequest.status).label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRequest(null)}
                className="text-text-muted hover:text-heading text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Requester Details */}
            <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-text-muted block">ช่องทางติดต่อผู้ยื่นคำร้อง</span>
                  <span className="font-medium text-heading break-all">
                    {activeRequest.requesterContact}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-text-muted block">รุ่นที่ระบุ</span>
                  <span className="font-medium text-heading">
                    {activeRequest.cohortNumber ? `รุ่นที่ ${activeRequest.cohortNumber}` : '-'}
                  </span>
                </div>
              </div>
              <div className="pt-2 border-t border-gold-border/15">
                <span className="text-[10px] text-text-muted block mb-1">รายละเอียดคำร้อง:</span>
                <div className="p-3 bg-surface-elevated border border-gold-border/15 rounded-sm whitespace-pre-wrap text-text leading-relaxed">
                  {activeRequest.details}
                </div>
              </div>
            </div>

            {/* Target Profile Preview (if linked) */}
            {activeRequest.targetAlumniId && (
              <div className="p-4 bg-brand-soft/45 border border-gold-border/35 rounded-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-heading">
                    ข้อมูลศิษย์เก่าเป้าหมาย (ID: {activeRequest.targetAlumniId})
                  </span>
                  {targetAlumni?.id && (
                    <Link
                      to={`/admin/alumni?edit=${encodeURIComponent(targetAlumni.id)}`}
                      className="text-accent font-semibold hover:underline"
                    >
                      เปิดแก้ไขในทะเบียนศิษย์เก่า ↗
                    </Link>
                  )}
                </div>

                {loadingTargetAlumni ? (
                  <p className="text-text-muted">กำลังโหลดโปรไฟล์เป้าหมาย...</p>
                ) : targetAlumni ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-3 bg-surface p-3 rounded-sm border border-gold-border/20">
                      <div>
                        <p className="font-semibold text-heading">
                          {formatAlumniFullName(targetAlumni, 'th')}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {cohortMap.get(targetAlumni.cohortId)
                            ? `รุ่นที่ ${cohortMap.get(targetAlumni.cohortId)!.number}`
                            : targetAlumni.cohortId}{' '}
                          · ห้อง {targetAlumni.classroom} · {targetAlumni.referenceCode}
                        </p>
                      </div>
                      <div className="text-right text-[11px] space-y-0.5">
                        <div className={targetAlumni.published ? 'text-success font-semibold' : 'text-text-muted'}>
                          {targetAlumni.published ? 'เผยแพร่บนเว็บอยู่' : 'ซ่อนอยู่'}
                        </div>
                        <div className="text-text-muted">
                          ติดต่อ: {targetAlumni.consent?.publishContacts ? 'เปิด' : 'ปิด'}
                        </div>
                      </div>
                    </div>

                    {targetPrivate && (
                      <div className="text-[11px] text-text-muted bg-surface/80 p-2.5 rounded-sm border border-gold-border/15">
                        <strong className="text-heading">ข้อมูลยืนยันตัวตนเดิม:</strong>{' '}
                        รหัส นร. {targetPrivate.studentId || '-'} · โทร {targetPrivate.phone || '-'} · อีเมล{' '}
                        {targetPrivate.email || '-'}
                      </div>
                    )}

                    {/* One-click PDPA Enforcement Actions */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setConfirmAction({
                            kind: 'withdraw_consent_request',
                            req: activeRequest,
                            target: targetAlumni,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-warning-bg text-warning border border-warning/35 hover:opacity-90 rounded-sm font-semibold cursor-pointer"
                      >
                        <EyeSlash size={14} weight="bold" />
                        <span>ถอนความยินยอม &amp; ซ่อนโปรไฟล์ทันที</span>
                      </button>

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          setConfirmAction({
                            kind: 'delete_target_request',
                            req: activeRequest,
                            target: targetAlumni,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-error-bg text-error border border-error/35 hover:bg-error/15 rounded-sm font-semibold cursor-pointer"
                      >
                        <Trash size={14} weight="bold" />
                        <span>ลบข้อมูลเป้าหมายถาวร &amp; ปิดคำร้อง</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-text-muted italic">
                    ไม่พบโปรไฟล์เป้าหมายในระบบ (อาจถูกลบออกไปแล้ว)
                  </p>
                )}
              </div>
            )}

            {/* Status & Admin Note Form */}
            <form onSubmit={handleSaveRequestStatus} className="space-y-4 pt-2 border-t border-gold-border/20">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-heading mb-1">อัปเดตสถานะคำร้อง</label>
                  <select
                    value={reqEditStatus}
                    onChange={(e) => setReqEditStatus(e.target.value as AlumniRequestStatus)}
                    className="w-full border border-gold-border/35 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                  >
                    <option value="pending">รอดำเนินการ (Pending)</option>
                    <option value="in_review">กำลังตรวจสอบ (In Review)</option>
                    <option value="completed">ดำเนินการเสร็จสิ้น (Completed)</option>
                    <option value="rejected">ไม่ผ่าน / ปฏิเสธ (Rejected)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">
                  บันทึกการดำเนินการของผู้ดูแล (Admin Note)
                </label>
                <textarea
                  rows={3}
                  value={reqAdminNote}
                  onChange={(e) => setReqAdminNote(e.target.value)}
                  placeholder="ระบุหมายเหตุหรือหลักฐานการตรวจสอบ..."
                  className="w-full border border-gold-border/30 bg-surface text-text p-2.5 rounded-sm focus:outline-none focus:border-gold"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveRequest(null)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover font-semibold cursor-pointer"
                >
                  {saving ? 'กำลังบันทึก...' : 'บันทึกสถานะคำร้อง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IN-APP DESTRUCTIVE ACTION CONFIRMATION MODAL */}
      {confirmAction && (
        <div className="fixed inset-0 z-[60] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-gold-border/50 rounded-sm max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-serif text-lg font-semibold text-heading">
              {confirmAction.kind === 'withdraw_consent_request'
                ? 'ยืนยันการถอนความยินยอมและซ่อนโปรไฟล์'
                : 'ยืนยันการลบข้อมูลศิษย์เก่าถาวร'}
            </h3>
            <p className="text-xs text-text-muted leading-relaxed">
              {confirmAction.kind === 'delete_submission' && (
                <>
                  คุณต้องการลบรายการส่งข้อมูลของ{' '}
                  <span className="font-semibold text-heading">
                    {formatAlumniFullName(confirmAction.alumni, 'th')}
                  </span>{' '}
                  รวมถึงข้อมูลยืนยันตัวตนลับอย่างถาวรหรือไม่? การลบไม่สามารถกู้คืนได้
                </>
              )}
              {confirmAction.kind === 'withdraw_consent_request' && (
                <>
                  ระบบจะปิดการเผยแพร่โปรไฟล์ของ{' '}
                  <span className="font-semibold text-heading">
                    {formatAlumniFullName(confirmAction.target, 'th')}
                  </span>{' '}
                  ถอนความยินยอม PDPA ล้างช่องทางติดต่อสาธารณะทั้งหมด และปิดคำร้อง{' '}
                  <span className="font-mono font-bold text-accent">
                    {confirmAction.req.referenceCode}
                  </span>{' '}
                  เป็น "ดำเนินการแล้ว"
                </>
              )}
              {confirmAction.kind === 'delete_target_request' && (
                <>
                  ระบบจะลบโปรไฟล์และข้อมูลยืนยันตัวตนของ{' '}
                  <span className="font-semibold text-heading">
                    {formatAlumniFullName(confirmAction.target, 'th')}
                  </span>{' '}
                  ออกจากระบบอย่างถาวร และปิดคำร้อง{' '}
                  <span className="font-mono font-bold text-accent">
                    {confirmAction.req.referenceCode}
                  </span>{' '}
                  เป็น "ดำเนินการแล้ว" (ไม่สามารถกู้คืนได้)
                </>
              )}
            </p>
            <div className="flex justify-end gap-3 pt-3 border-t border-gold-border/20">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={saving}
                className="px-4 py-2 border border-gold-border/30 bg-surface-elevated text-xs text-text rounded-sm hover:bg-bg-alt cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void executeConfirmedAction()}
                className={`px-5 py-2 text-brand-contrast text-xs font-medium rounded-sm hover:opacity-90 disabled:opacity-60 cursor-pointer ${
                  confirmAction.kind === 'withdraw_consent_request' ? 'bg-warning' : 'bg-error'
                }`}
              >
                {saving ? 'กำลังดำเนินการ...' : 'ยืนยันดำเนินการ'}
              </button>
            </div>
          </div>
        </div>
      )}

      <SuccessFeedbackModal
        open={Boolean(successModalTitle)}
        title={successModalTitle}
        onClose={() => setSuccessModalTitle('')}
      />
    </div>
  );
};
