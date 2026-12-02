/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collection, deleteDoc, doc, getDocs, getDocsFromCache, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  Alumni,
  AlumniConsentBasis,
  AlumniStatus,
  Cohort,
  ImageAsset,
  L10n,
} from '../types';
import { ImageUploader } from '../components/common/ImageUploader';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import { getCachedCohortsSync, invalidatePublicDataCache } from '../lib/publicDataService';
import { estimateDocumentUtf8Bytes, recompressDataUrl } from '../lib/imageService';
import { hasAnyEnTranslation, pick } from '../lib/l10n';
import { normalizeContactsByConsent } from '../lib/socialSanitize';
import {
  formatAlumniFullName,
  generateAlumniRefCode,
  getAlumniDisplayRooms,
  isM3Classroom,
  isM6Classroom,
  normalizeClassroomTag,
  sortClassrooms,
} from '../lib/alumniUtils';
import { AdminLangTabs, AdminEnStatusBadge, AdminLangMode } from './AdminLangTabs';

function sortAlumniItems(items: Alumni[]): Alumni[] {
  const collator = new Intl.Collator('th');
  return [...items].sort((a, b) => {
    const roomCmp = collator.compare(a.classroom || '', b.classroom || '');
    if (roomCmp !== 0) return roomCmp;
    return collator.compare(a.firstName?.th || '', b.firstName?.th || '');
  });
}

function isOversizedAlumniPhotos(item: Alumni): boolean {
  const thenUrl = item.photoThen?.url || '';
  const nowUrl = item.photoNow?.url || '';
  return (
    (thenUrl.startsWith('data:image/') && thenUrl.length > 240_000) ||
    (nowUrl.startsWith('data:image/') && nowUrl.length > 240_000)
  );
}

const STATUS_BADGE: Record<AlumniStatus, { label: string; className: string }> = {
  approved: {
    label: 'อนุมัติแล้ว',
    className: 'bg-success-bg text-success border border-success/30',
  },
  pending: {
    label: 'รอตรวจสอบ',
    className: 'bg-warning-bg text-warning border border-warning/30',
  },
  rejected: {
    label: 'ไม่ผ่าน',
    className: 'bg-error-bg text-error border border-error/30',
  },
};

export const AdminAlumni: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkedEditIdRef = useRef<string | null>(searchParams.get('edit'));
  const initialCohorts = getCachedCohortsSync();
  const [cohorts, setCohorts] = useState<Cohort[]>(() =>
    initialCohorts ? [...initialCohorts].sort((a, b) => (b.number || 0) - (a.number || 0)) : []
  );
  const [alumniList, setAlumniList] = useState<Alumni[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [optimizingImages, setOptimizingImages] = useState(false);

  // Filters
  const [filterCohortId, setFilterCohortId] = useState<string>('all');
  const [filterClassroom, setFilterClassroom] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | AlumniStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Alumni | null>(null);
  const [editLang, setEditLang] = useState<AdminLangMode>('th');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; cohortId: string; name: string } | null>(null);

  // Form Fields
  const [cohortId, setCohortId] = useState('');
  const [classroomM3, setClassroomM3] = useState('');
  const [customM3Mode, setCustomM3Mode] = useState(false);
  const [classroom, setClassroom] = useState('');
  const [customM6Mode, setCustomM6Mode] = useState(false);
  const [prefixTh, setPrefixTh] = useState('');
  const [prefixEn, setPrefixEn] = useState('');
  const [firstNameTh, setFirstNameTh] = useState('');
  const [firstNameEn, setFirstNameEn] = useState('');
  const [lastNameTh, setLastNameTh] = useState('');
  const [lastNameEn, setLastNameEn] = useState('');
  const [nicknameTh, setNicknameTh] = useState('');
  const [nicknameEn, setNicknameEn] = useState('');
  const [photoThen, setPhotoThen] = useState<ImageAsset>({ url: '', alt: '' });
  const [photoNow, setPhotoNow] = useState<ImageAsset>({ url: '', alt: '' });

  const [publishProfile, setPublishProfile] = useState(true);
  const [publishContacts, setPublishContacts] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [consentBasis, setConsentBasis] = useState<AlumniConsentBasis>('admin_recorded');
  const [evidenceNote, setEvidenceNote] = useState('');

  const [instagram, setInstagram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [line, setLine] = useState('');
  const [tiktok, setTiktok] = useState('');

  const [status, setStatus] = useState<AlumniStatus>('approved');
  const [published, setPublished] = useState(true);

  const fetchData = async (showSpinnerIfEmpty = true) => {
    setLoadError(null);
    let hasShownData = alumniList.length > 0;

    if (!hasShownData) {
      try {
        const [cachedCohortsSnap, cachedAlumniSnap] = await Promise.all([
          getDocsFromCache(collection(db, 'cohorts')),
          getDocsFromCache(collection(db, 'alumni')),
        ]);
        if (!cachedCohortsSnap.empty) {
          const cachedCohorts: Cohort[] = [];
          cachedCohortsSnap.forEach((d) => cachedCohorts.push({ id: d.id, ...d.data() } as Cohort));
          cachedCohorts.sort((a, b) => (b.number || 0) - (a.number || 0));
          setCohorts(cachedCohorts);
        }
        if (!cachedAlumniSnap.empty) {
          const cachedAlumni: Alumni[] = [];
          cachedAlumniSnap.forEach((d) => cachedAlumni.push({ id: d.id, ...d.data() } as Alumni));
          setAlumniList(sortAlumniItems(cachedAlumni));
          setLoading(false);
          hasShownData = true;
        }
      } catch {
        // Cache miss expected
      }
    }

    if (!hasShownData && showSpinnerIfEmpty) {
      setLoading(true);
    }

    try {
      const [cohortsSnap, alumniSnap] = await Promise.all([
        getDocs(collection(db, 'cohorts')),
        getDocs(collection(db, 'alumni')),
      ]);

      const cohortList: Cohort[] = [];
      cohortsSnap.forEach((d) => cohortList.push({ id: d.id, ...d.data() } as Cohort));
      cohortList.sort((a, b) => (b.number || 0) - (a.number || 0));

      const alumniItems: Alumni[] = [];
      alumniSnap.forEach((d) => alumniItems.push({ id: d.id, ...d.data() } as Alumni));

      setCohorts(cohortList);
      setAlumniList(sortAlumniItems(alumniItems));
    } catch (err) {
      console.error('Could not fetch alumni admin data:', err);
      if (!hasShownData) {
        setLoadError('ไม่สามารถโหลดข้อมูลศิษย์เก่าได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData(true);
  }, []);

  useEffect(() => {
    const targetEditId = deepLinkedEditIdRef.current;
    if (!loading && targetEditId && alumniList.length > 0) {
      const matched = alumniList.find((a) => a.id === targetEditId);
      if (matched) {
        deepLinkedEditIdRef.current = null;
        handleOpenEdit(matched);
        if (searchParams.has('edit')) {
          const next = new URLSearchParams(searchParams);
          next.delete('edit');
          setSearchParams(next, { replace: true });
        }
      }
    }
  }, [loading, alumniList, searchParams, setSearchParams]);

  const cohortMap = useMemo(() => {
    const map = new Map<string, Cohort>();
    cohorts.forEach((c) => {
      if (c.id) map.set(c.id, c);
    });
    return map;
  }, [cohorts]);

  const filterClassroomOptions = useMemo(() => {
    const rooms = new Set<string>();
    if (filterCohortId !== 'all') {
      const c = cohortMap.get(filterCohortId);
      c?.classrooms?.forEach((r) => rooms.add(r));
      alumniList
        .filter((a) => a.cohortId === filterCohortId)
        .forEach((a) => {
          if (a.classroom) rooms.add(a.classroom);
          if (a.classroomM3) rooms.add(a.classroomM3);
        });
    } else {
      cohorts.forEach((c) => c.classrooms?.forEach((r) => rooms.add(r)));
      alumniList.forEach((a) => {
        if (a.classroom) rooms.add(a.classroom);
        if (a.classroomM3) rooms.add(a.classroomM3);
      });
    }
    return sortClassrooms(Array.from(rooms));
  }, [filterCohortId, cohortMap, cohorts, alumniList]);

  useEffect(() => {
    if (filterClassroom !== 'all' && !filterClassroomOptions.includes(filterClassroom)) {
      setFilterClassroom('all');
    }
  }, [filterClassroom, filterClassroomOptions]);

  const filteredAlumni = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return alumniList.filter((item) => {
      if (filterCohortId !== 'all' && item.cohortId !== filterCohortId) return false;
      if (
        filterClassroom !== 'all' &&
        item.classroom !== filterClassroom &&
        item.classroomM3 !== filterClassroom
      ) {
        return false;
      }
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      if (!q) return true;

      const nickStr =
        typeof item.nickname === 'string'
          ? item.nickname
          : `${item.nickname?.th || ''} ${item.nickname?.en || ''}`;
      const hay = [
        item.prefix?.th || '',
        item.prefix?.en || '',
        item.firstName?.th || '',
        item.firstName?.en || '',
        item.lastName?.th || '',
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
  }, [alumniList, filterCohortId, filterClassroom, filterStatus, searchTerm]);

  const handleOpenCreate = () => {
    const defaultCohort =
      filterCohortId !== 'all'
        ? cohortMap.get(filterCohortId)
        : cohorts[0];
    setEditingItem(null);
    setEditLang('th');
    setFormError(null);
    setCohortId(defaultCohort?.id || '');
    const m3Rooms = (defaultCohort?.classrooms || []).filter(isM3Classroom);
    const m6Rooms = (defaultCohort?.classrooms || []).filter((r) => !isM3Classroom(r));
    setClassroomM3(m3Rooms[0] || '');
    setCustomM3Mode(false);
    setClassroom(m6Rooms[0] || '');
    setCustomM6Mode(false);
    setPrefixTh('');
    setPrefixEn('');
    setFirstNameTh('');
    setFirstNameEn('');
    setLastNameTh('');
    setLastNameEn('');
    setNicknameTh('');
    setNicknameEn('');
    setPhotoThen({ url: '', alt: '' });
    setPhotoNow({ url: '', alt: '' });
    setPublishProfile(true);
    setPublishContacts(false);
    setGuardianConsent(false);
    setConsentBasis('admin_recorded');
    setEvidenceNote('');
    setInstagram('');
    setFacebook('');
    setLine('');
    setTiktok('');
    setStatus('approved');
    setPublished(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: Alumni) => {
    setEditingItem(item);
    setEditLang('th');
    setFormError(null);
    setCohortId(item.cohortId || '');
    const targetC = cohortMap.get(item.cohortId || '');
    const cRooms = targetC?.classrooms || [];
    const inferredM3 = item.classroomM3 || (isM3Classroom(item.classroom || '') ? item.classroom : '');
    const inferredM6 = isM3Classroom(item.classroom || '') && !item.classroomM3 ? '' : item.classroom || '';
    setClassroomM3(inferredM3);
    setCustomM3Mode(Boolean(inferredM3 && !cRooms.includes(inferredM3)));
    setClassroom(inferredM6);
    setCustomM6Mode(Boolean(inferredM6 && !cRooms.includes(inferredM6)));
    setPrefixTh(item.prefix?.th || '');
    setPrefixEn(item.prefix?.en || '');
    setFirstNameTh(item.firstName?.th || '');
    setFirstNameEn(item.firstName?.en || '');
    setLastNameTh(item.lastName?.th || '');
    setLastNameEn(item.lastName?.en || '');

    if (typeof item.nickname === 'string') {
      setNicknameTh(item.nickname);
      setNicknameEn('');
    } else {
      setNicknameTh(item.nickname?.th || '');
      setNicknameEn(item.nickname?.en || '');
    }

    setPhotoThen(item.photoThen?.url ? item.photoThen : { url: '', alt: '' });
    setPhotoNow(item.photoNow?.url ? item.photoNow : { url: '', alt: '' });
    setPublishProfile(Boolean(item.consent?.publishProfile));
    setPublishContacts(Boolean(item.consent?.publishContacts));
    setGuardianConsent(Boolean(item.consent?.guardianConsent));
    setConsentBasis(item.consent?.basis || 'admin_recorded');
    setEvidenceNote(item.consent?.evidenceNote || '');
    setInstagram(item.contacts?.instagram || '');
    setFacebook(item.contacts?.facebook || '');
    setLine(item.contacts?.line || '');
    setTiktok(item.contacts?.tiktok || '');
    setStatus(item.status || 'pending');
    setPublished(Boolean(item.published));
    setIsModalOpen(true);
  };


  const buildL10n = (thVal: string, enVal?: string): L10n => {
    const cleanTh = thVal.trim();
    const cleanEn = (enVal || '').trim();
    return cleanEn ? { th: cleanTh, en: cleanEn } : { th: cleanTh };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanM3 = normalizeClassroomTag(classroomM3);
    const cleanM6 = normalizeClassroomTag(classroom);

    if (!cohortId) {
      setFormError('กรุณาเลือกรุ่นของศิษย์เก่า');
      return;
    }
    if (!cleanM3 && !cleanM6) {
      setFormError('กรุณาระบุห้องเรียน ม.3 หรือ ม.6 อย่างน้อย 1 ช่อง');
      return;
    }
    if (!firstNameTh.trim() || !lastNameTh.trim()) {
      setFormError('กรุณากรอกชื่อและนามสกุล (ภาษาไทย)');
      setEditLang('th');
      return;
    }

    const canPublish = status === 'approved' && publishProfile;
    const effectivePublished = published && canPublish;

    setSaving(true);
    try {
      const id = editingItem?.id || doc(collection(db, 'alumni')).id;
      const nowISO = new Date().toISOString();
      const targetCohort = cohortMap.get(cohortId);
      const refCode =
        editingItem?.referenceCode ||
        generateAlumniRefCode(targetCohort?.graduationYearTH || '2569', 'AL');

      const altName = `${prefixTh.trim()}${firstNameTh.trim()} ${lastNameTh.trim()}`.trim();

      const sanitizedContacts = normalizeContactsByConsent(
        {
          instagram,
          facebook,
          line,
          tiktok,
        },
        publishContacts
      );

      const consentPayload: Record<string, unknown> = {
        publishProfile,
        publishContacts,
        guardianConsent,
        basis: consentBasis,
        consentedAt: editingItem?.consent?.consentedAt || nowISO,
      };
      if (evidenceNote.trim()) {
        consentPayload.evidenceNote = evidenceNote.trim();
      }

      const payload: Record<string, unknown> = {
        cohortId,
        classroom: cleanM6 || cleanM3,
        prefix: buildL10n(prefixTh, prefixEn),
        firstName: buildL10n(firstNameTh, firstNameEn),
        lastName: buildL10n(lastNameTh, lastNameEn),
        contacts: sanitizedContacts,
        consent: consentPayload,
        status,
        published: effectivePublished,
        submittedBy: editingItem?.submittedBy || 'admin',
        referenceCode: refCode,
        createdAt: editingItem?.createdAt || nowISO,
        updatedAt: nowISO,
      };
      if (cleanM3) {
        payload.classroomM3 = cleanM3;
      }

      if (nicknameTh.trim() || nicknameEn.trim()) {
        payload.nickname = buildL10n(nicknameTh.trim() || nicknameEn.trim(), nicknameEn.trim());
      }
      if (photoThen.url) {
        payload.photoThen = {
          url: photoThen.url,
          alt: photoThen.alt || altName,
          ...(photoThen.width ? { width: photoThen.width } : {}),
          ...(photoThen.height ? { height: photoThen.height } : {}),
        };
      }
      if (photoNow.url) {
        payload.photoNow = {
          url: photoNow.url,
          alt: photoNow.alt || altName,
          ...(photoNow.width ? { width: photoNow.width } : {}),
          ...(photoNow.height ? { height: photoNow.height } : {}),
        };
      }

      if (estimateDocumentUtf8Bytes(payload) > 950_000) {
        setFormError('ขนาดรูปภาพรวมสองรูปใหญ่เกินกว่าที่ฐานข้อมูลรองรับ กรุณาอัปโหลดรูปที่เล็กลง');
        setSaving(false);
        return;
      }

      await setDoc(doc(db, 'alumni', id), payload);
      const savedItem = { ...(payload as unknown as Alumni), id };
      const nextAlumni = sortAlumniItems(
        editingItem
          ? alumniList.map((a) => (a.id === id ? savedItem : a))
          : [...alumniList, savedItem]
      );
      setAlumniList(nextAlumni);
      invalidatePublicDataCache('alumni');

      setIsModalOpen(false);
      setSuccessModalTitle(editingItem ? 'อัปเดตข้อมูลศิษย์เก่าเรียบร้อยแล้ว' : 'เพิ่มข้อมูลศิษย์เก่าเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Save alumni failed:', err);
      setFormError('ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickTogglePublish = async (item: Alumni) => {
    if (!item.id) return;
    if (!item.published && (item.status !== 'approved' || !item.consent?.publishProfile)) {
      return;
    }
    const nextPublished = !item.published;
    const nowISO = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'alumni', item.id), {
        published: nextPublished,
        updatedAt: nowISO,
      });
      const nextAlumni = alumniList.map((a) =>
        a.id === item.id ? { ...a, published: nextPublished, updatedAt: nowISO } : a
      );
      setAlumniList(nextAlumni);
      invalidatePublicDataCache('alumni');
    } catch (err) {
      console.error('Toggle alumni publish failed:', err);
    }
  };

  const handleDelete = async (target: { id: string; cohortId: string }) => {
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'alumni', target.id));
      void deleteDoc(doc(db, 'alumni_private', target.id)).catch(() => {});
      const nextAlumni = alumniList.filter((a) => a.id !== target.id);
      setAlumniList(nextAlumni);
      invalidatePublicDataCache('alumni');
      setDeleteTarget(null);
      setSuccessModalTitle('ลบข้อมูลศิษย์เก่าเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete alumni failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const oversizedAlumni = alumniList.filter((a) => a.id && isOversizedAlumniPhotos(a));

  const handleOptimizeOversizedAlumni = async () => {
    if (optimizingImages || oversizedAlumni.length === 0) return;
    setOptimizingImages(true);
    let updatedCount = 0;
    const nowISO = new Date().toISOString();
    const optimizedMap = new Map<string, { photoThen?: ImageAsset; photoNow?: ImageAsset }>();

    try {
      for (const item of oversizedAlumni) {
        if (!item.id) continue;
        const updates: Record<string, unknown> = { updatedAt: nowISO };
        const patch: { photoThen?: ImageAsset; photoNow?: ImageAsset } = {};

        if (item.photoThen?.url?.startsWith('data:image/') && item.photoThen.url.length > 240_000) {
          const nextThen = await recompressDataUrl(item.photoThen.url, {
            maxDimension: 720,
            maxSizeMB: 0.16,
            alt: item.photoThen.alt || '',
          });
          updates.photoThen = nextThen;
          patch.photoThen = nextThen;
        }
        if (item.photoNow?.url?.startsWith('data:image/') && item.photoNow.url.length > 240_000) {
          const nextNow = await recompressDataUrl(item.photoNow.url, {
            maxDimension: 720,
            maxSizeMB: 0.16,
            alt: item.photoNow.alt || '',
          });
          updates.photoNow = nextNow;
          patch.photoNow = nextNow;
        }

        await updateDoc(doc(db, 'alumni', item.id), updates);
        optimizedMap.set(item.id, patch);
        updatedCount += 1;
      }

      const nextAlumni = alumniList.map((a) =>
        a.id && optimizedMap.has(a.id) ? { ...a, ...optimizedMap.get(a.id)!, updatedAt: nowISO } : a
      );
      setAlumniList(nextAlumni);
      invalidatePublicDataCache('alumni');
      if (updatedCount > 0) {
        setSuccessModalTitle(`บีบอัดรูปภาพศิษย์เก่า ${updatedCount} รายการเรียบร้อยแล้ว`);
      }
    } catch (err) {
      console.error('Optimize alumni photos failed:', err);
      setLoadError('บีบอัดรูปภาพศิษย์เก่าบางรายการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setOptimizingImages(false);
    }
  };

  const selectedModalCohort = cohortMap.get(cohortId);
  const modalClassrooms = selectedModalCohort?.classrooms || [];
  const modalM3Rooms = useMemo(
    () => sortClassrooms(modalClassrooms.filter(isM3Classroom)),
    [modalClassrooms]
  );
  const modalM6Rooms = useMemo(
    () => sortClassrooms(modalClassrooms.filter((r) => isM6Classroom(r) || !isM3Classroom(r))),
    [modalClassrooms]
  );

  const summaryCounts = useMemo(() => {
    return {
      total: alumniList.length,
      live: alumniList.filter((a) => a.published && a.status === 'approved' && a.consent?.publishProfile).length,
      pending: alumniList.filter((a) => a.status === 'pending').length,
      rejected: alumniList.filter((a) => a.status === 'rejected').length,
    };
  }, [alumniList]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            ทำเนียบศิษย์เก่า
          </h1>
          <p className="text-xs text-text-muted">
            เพิ่ม แก้ไข อัปโหลดภาพสมัยเรียน–ปัจจุบัน และกำกับการยินยอมเปิดเผยข้อมูลศิษย์เก่า
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/admin/alumni-inbox"
            className="px-4 py-2.5 bg-surface-elevated border border-gold-border/35 text-heading hover:border-gold text-xs font-medium rounded-sm transition-colors"
          >
            กล่องรับตรวจสอบ / คำร้อง PDPA →
          </Link>
          <button
            type="button"
            onClick={handleOpenCreate}
            disabled={cohorts.length === 0}
            className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors shadow-sm cursor-pointer"
          >
            + เพิ่มศิษย์เก่า
          </button>
        </div>
      </div>

      {/* Warning if no cohorts exist yet */}
      {!loading && cohorts.length === 0 && (
        <div className="p-4 bg-warning-bg border-l-4 border-warning text-xs text-warning rounded-sm flex items-center justify-between gap-3">
          <span>ยังไม่มีรุ่นศิษย์เก่าในระบบ กรุณาสร้างรุ่นก่อนเพิ่มรายชื่อศิษย์เก่า</span>
          <Link to="/admin/cohorts" className="underline font-semibold whitespace-nowrap">
            ไปหน้าจัดการรุ่น →
          </Link>
        </div>
      )}

      {/* Summary Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-3 bg-surface border border-gold-border/20 rounded-sm">
          <div className="text-text-muted">ทั้งหมด</div>
          <div className="font-serif text-xl font-bold text-heading tabular-numbers mt-0.5">
            {summaryCounts.total}
          </div>
        </div>
        <div className="p-3 bg-surface border border-gold-border/20 rounded-sm">
          <div className="text-text-muted">เผยแพร่บนเว็บ</div>
          <div className="font-serif text-xl font-bold text-success tabular-numbers mt-0.5">
            {summaryCounts.live}
          </div>
        </div>
        <div className="p-3 bg-surface border border-gold-border/20 rounded-sm">
          <div className="text-text-muted">รอตรวจสอบ</div>
          <div className="font-serif text-xl font-bold text-warning tabular-numbers mt-0.5">
            {summaryCounts.pending}
          </div>
        </div>
        <div className="p-3 bg-surface border border-gold-border/20 rounded-sm">
          <div className="text-text-muted">ไม่ผ่าน</div>
          <div className="font-serif text-xl font-bold text-error tabular-numbers mt-0.5">
            {summaryCounts.rejected}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-surface border border-gold-border/20 rounded-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterCohortId}
            onChange={(e) => setFilterCohortId(e.target.value)}
            className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
          >
            <option value="all">ทุกรุ่น</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                รุ่นที่ {c.number} · {c.name?.th}
              </option>
            ))}
          </select>

          <select
            value={filterClassroom}
            onChange={(e) => setFilterClassroom(e.target.value)}
            className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
          >
            <option value="all">ทุกห้องเรียน</option>
            {filterClassroomOptions.map((room) => (
              <option key={room} value={room}>
                {room}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | AlumniStatus)}
            className="border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
          >
            <option value="all">ทุกสถานะ</option>
            <option value="approved">อนุมัติแล้ว</option>
            <option value="pending">รอตรวจสอบ</option>
            <option value="rejected">ไม่ผ่าน</option>
          </select>
        </div>

        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="ค้นหาชื่อ ชื่อเล่น หรือรหัสอ้างอิง..."
          className="w-full lg:w-72 border border-gold-border/30 bg-surface-elevated px-3 py-2 rounded-sm text-text focus:outline-none focus:border-gold"
        />
      </div>

      {oversizedAlumni.length > 0 && (
        <div className="p-3.5 bg-warning-bg border border-warning/35 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-heading">
            <span className="font-semibold">พบรูปภาพศิษย์เก่าขนาดใหญ่ {oversizedAlumni.length} รายการ</span>
            <span className="text-text-muted ml-1">
              (กดปุ่มเพื่อย่อขนาดภาพให้หน้าทำเนียบรุ่นโหลดไวขึ้นทันที)
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleOptimizeOversizedAlumni()}
            disabled={optimizingImages}
            className="px-4 py-1.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            {optimizingImages ? 'กำลังบีบอัดรูปภาพ...' : 'บีบอัดรูปศิษย์เก่าให้โหลดไวขึ้น'}
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดรายชื่อศิษย์เก่า...</div>
        ) : loadError && alumniList.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-xs">
            <p className="text-error font-medium">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchData(true)}
              className="px-4 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              ลองโหลดใหม่
            </button>
          </div>
        ) : filteredAlumni.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4">รูปสมัยเรียน / ปัจจุบัน</th>
                  <th className="py-3 px-4">ชื่อ–นามสกุล</th>
                  <th className="py-3 px-4">รุ่น / ห้อง</th>
                  <th className="py-3 px-4">ภาษา</th>
                  <th className="py-3 px-4">ความยินยอม</th>
                  <th className="py-3 px-4">สถานะ</th>
                  <th className="py-3 px-4">เผยแพร่</th>
                  <th className="py-3 px-4 text-center">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {filteredAlumni.map((item) => {
                  const cohort = cohortMap.get(item.cohortId);
                  const fullName = formatAlumniFullName(item, 'th');
                  const nick = pick(item.nickname, 'th').text;
                  const statusBadge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
                  const canQuickPublish = item.status === 'approved' && Boolean(item.consent?.publishProfile);

                  return (
                    <tr key={item.id} className="hover:bg-bg-alt/60 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <div className="w-9 h-11 bg-bg-alt border border-gold-border/20 rounded-sm overflow-hidden">
                            {item.photoThen?.url && (
                              <img
                                src={item.photoThen.url}
                                alt={`${fullName} สมัยเรียน`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="w-9 h-11 bg-bg-alt border border-gold-border/20 rounded-sm overflow-hidden">
                            {item.photoNow?.url && (
                              <img
                                src={item.photoNow.url}
                                alt={`${fullName} ปัจจุบัน`}
                                loading="lazy"
                                decoding="async"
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
                          {item.referenceCode || '-'} · {item.submittedBy === 'alumni' ? 'เจ้าตัวส่ง' : 'แอดมิน'}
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
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AdminEnStatusBadge
                          translated={hasAnyEnTranslation(item.firstName?.en, item.lastName?.en)}
                        />
                      </td>
                      <td className="py-3 px-4 text-[11px] space-y-0.5 whitespace-nowrap">
                        <div className={item.consent?.publishProfile ? 'text-success' : 'text-error'}>
                          โปรไฟล์: {item.consent?.publishProfile ? 'ยินยอม' : 'ไม่ยินยอม'}
                        </div>
                        <div className={item.consent?.publishContacts ? 'text-accent' : 'text-text-muted'}>
                          ติดต่อ: {item.consent?.publishContacts ? 'เปิดสาธารณะ' : 'ปิดไว้'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-sm text-[10px] font-medium ${statusBadge.className}`}>
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!item.published && !canQuickPublish}
                          onClick={() => void handleQuickTogglePublish(item)}
                          title={
                            !canQuickPublish
                              ? 'ต้องอนุมัติและมีคำยินยอมเผยแพร่โปรไฟล์ก่อน'
                              : undefined
                          }
                          className={`px-2.5 py-1 rounded-sm text-[11px] font-medium border transition-colors ${
                            item.published
                              ? 'bg-success-bg text-success border-success/30 cursor-pointer'
                              : canQuickPublish
                              ? 'bg-bg-alt text-text-muted border-gold-border/30 hover:text-heading cursor-pointer'
                              : 'bg-bg-alt/50 text-text-muted/60 border-gold-border/15 cursor-not-allowed'
                          }`}
                        >
                          {item.published ? 'เผยแพร่อยู่' : 'ซ่อนอยู่'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap space-x-2.5">
                        {item.published && item.status === 'approved' && item.consent?.publishProfile && item.id && (
                          <Link
                            to={`/alumni/${item.cohortId}/${item.id}`}
                            target="_blank"
                            className="text-gold-text hover:underline"
                          >
                            ดู ↗
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          แก้ไข
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              id: item.id!,
                              cohortId: item.cohortId,
                              name: fullName,
                            })
                          }
                          className="text-error hover:underline cursor-pointer"
                        >
                          ลบ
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
            ไม่พบข้อมูลศิษย์เก่าตามตัวกรองที่เลือก
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/40 max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-editorial my-8">
            <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
              <h2 className="font-serif text-lg font-semibold text-heading">
                {editingItem ? 'แก้ไขข้อมูลศิษย์เก่า' : 'เพิ่มข้อมูลศิษย์เก่าใหม่'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-text-muted hover:text-heading cursor-pointer"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-error-bg border-l-2 border-error text-xs text-error">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-5 text-xs">
              {/* Cohort & Classrooms (M.3 + M.6) */}
              <div className="space-y-4">
                <div>
                  <label className="block font-semibold text-heading mb-1">รุ่นศิษย์เก่า *</label>
                  <select
                    value={cohortId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCohortId(nextId);
                    }}
                    className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                    required
                  >
                    <option value="">เลือกรุ่น</option>
                    {cohorts.map((c) => (
                      <option key={c.id} value={c.id}>
                        รุ่นที่ {c.number} · {c.name?.th} ({c.graduationYearTH})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* M.3 Classroom */}
                  <div>
                    <label className="block font-semibold text-heading mb-1">ห้องเรียนตอน ม.3</label>
                    {modalM3Rooms.length > 0 && !customM3Mode ? (
                      <select
                        value={modalM3Rooms.includes(classroomM3) ? classroomM3 : ''}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setCustomM3Mode(true);
                            setClassroomM3('');
                          } else {
                            setClassroomM3(e.target.value);
                          }
                        }}
                        className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                      >
                        <option value="">ไม่มี / ไม่ระบุห้อง ม.3</option>
                        {modalM3Rooms.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                        <option value="__custom__">+ กำหนดห้อง ม.3 เอง...</option>
                      </select>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={classroomM3}
                          onChange={(e) => setClassroomM3(e.target.value)}
                          placeholder="เช่น ม.3.1 (เว้นว่างได้)"
                          className="flex-1 input-underline"
                        />
                        {modalM3Rooms.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomM3Mode(false);
                              setClassroomM3('');
                            }}
                            className="text-[11px] text-accent hover:underline shrink-0 cursor-pointer"
                          >
                            เลือกรายการ
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* M.6 Classroom */}
                  <div>
                    <label className="block font-semibold text-heading mb-1">ห้องเรียนตอน ม.6</label>
                    {modalM6Rooms.length > 0 && !customM6Mode ? (
                      <select
                        value={modalM6Rooms.includes(classroom) ? classroom : ''}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setCustomM6Mode(true);
                            setClassroom('');
                          } else {
                            setClassroom(e.target.value);
                          }
                        }}
                        className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                      >
                        <option value="">ไม่มี / จบ ม.3 ไม่ได้ต่อ ม.6</option>
                        {modalM6Rooms.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                        <option value="__custom__">+ กำหนดห้อง ม.6 เอง...</option>
                      </select>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={classroom}
                          onChange={(e) => setClassroom(e.target.value)}
                          placeholder="เช่น ม.6.1 (เว้นว่างได้หากจบ ม.3)"
                          className="flex-1 input-underline"
                        />
                        {modalM6Rooms.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomM6Mode(false);
                              setClassroom('');
                            }}
                            className="text-[11px] text-accent hover:underline shrink-0 cursor-pointer"
                          >
                            เลือกรายการ
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-text-muted">
                  * สามารถระบุห้องเรียนตอน ม.3 และ/หรือ ม.6 ได้อย่างน้อย 1 ช่อง
                </p>
              </div>

              {/* Bilingual Name Tabs */}
              <AdminLangTabs
                value={editLang}
                onChange={setEditLang}
                enReady={hasAnyEnTranslation(firstNameEn, lastNameEn, nicknameEn)}
              />

              <div className={editLang === 'th' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'hidden'}>
                <div>
                  <label className="block font-semibold text-heading mb-1">คำนำหน้า (ภาษาไทย)</label>
                  <input
                    type="text"
                    value={prefixTh}
                    onChange={(e) => setPrefixTh(e.target.value)}
                    placeholder="เช่น นาย, นางสาว"
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">ชื่อเล่น (ภาษาไทย)</label>
                  <input
                    type="text"
                    value={nicknameTh}
                    onChange={(e) => setNicknameTh(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">ชื่อจริง (ภาษาไทย) *</label>
                  <input
                    type="text"
                    value={firstNameTh}
                    onChange={(e) => setFirstNameTh(e.target.value)}
                    className="w-full input-underline"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">นามสกุล (ภาษาไทย) *</label>
                  <input
                    type="text"
                    value={lastNameTh}
                    onChange={(e) => setLastNameTh(e.target.value)}
                    className="w-full input-underline"
                    required
                  />
                </div>
              </div>

              <div className={editLang === 'en' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'hidden'}>
                <div>
                  <label className="block font-semibold text-heading mb-1">Prefix (English — Optional)</label>
                  <input
                    type="text"
                    value={prefixEn}
                    onChange={(e) => setPrefixEn(e.target.value)}
                    placeholder="e.g., Mr., Ms."
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">Nickname (English — Optional)</label>
                  <input
                    type="text"
                    value={nicknameEn}
                    onChange={(e) => setNicknameEn(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">First Name (English — Optional)</label>
                  <input
                    type="text"
                    value={firstNameEn}
                    onChange={(e) => setFirstNameEn(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">Last Name (English — Optional)</label>
                  <input
                    type="text"
                    value={lastNameEn}
                    onChange={(e) => setLastNameEn(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
              </div>

              {/* Dual Photos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-gold-border/15">
                <div className="space-y-1.5">
                  <label className="block font-semibold text-heading">รูปสมัยเรียน (Then)</label>
                  <ImageUploader
                    value={photoThen}
                    onChange={setPhotoThen}
                    folder="alumni_photos"
                    maxDimension={720}
                    maxSizeMB={0.16}
                    aspectRatioLabel="แนวตั้ง 3:4"
                    hideUrlTab
                    hideAltText
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-semibold text-heading">รูปปัจจุบัน (Now)</label>
                  <ImageUploader
                    value={photoNow}
                    onChange={setPhotoNow}
                    folder="alumni_photos"
                    maxDimension={720}
                    maxSizeMB={0.16}
                    aspectRatioLabel="แนวตั้ง 3:4"
                    hideUrlTab
                    hideAltText
                  />
                </div>
              </div>

              {/* PDPA Consent Controls */}
              <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                <h3 className="font-semibold text-heading">ฐานความยินยอมและสิทธิ์ความเป็นส่วนตัว (PDPA)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-heading mb-1">แหล่งที่มาความยินยอม</label>
                    <select
                      value={consentBasis}
                      onChange={(e) => setConsentBasis(e.target.value as AlumniConsentBasis)}
                      className="w-full border border-gold-border/30 bg-surface-elevated text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                    >
                      <option value="admin_recorded">แอดมินบันทึกให้ (ได้รับอนุญาต)</option>
                      <option value="self">เจ้าตัวส่งข้อมูลเอง (PDPA)</option>
                      <option value="school_record_pending_review">ข้อมูลทะเบียนโรงเรียน (รอตรวจสอบ)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-heading mb-1">บันทึกหลักฐาน / หมายเหตุ (ถ้ามี)</label>
                    <input
                      type="text"
                      value={evidenceNote}
                      onChange={(e) => setEvidenceNote(e.target.value)}
                      placeholder="เช่น เจ้าตัวแจ้งอนุญาตทางแชท..."
                      className="w-full input-underline"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-heading">
                    <input
                      type="checkbox"
                      checked={publishProfile}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPublishProfile(checked);
                        if (!checked) setPublished(false);
                      }}
                      className="accent-brand"
                    />
                    <span>ยินยอมเผยแพร่โปรไฟล์</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-heading">
                    <input
                      type="checkbox"
                      checked={publishContacts}
                      onChange={(e) => setPublishContacts(e.target.checked)}
                      className="accent-brand"
                    />
                    <span>ยินยอมเปิดเผยช่องทางติดต่อ</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-text-muted">
                    <input
                      type="checkbox"
                      checked={guardianConsent}
                      onChange={(e) => setGuardianConsent(e.target.checked)}
                      className="accent-brand"
                    />
                    <span>ผู้ปกครองอนุญาต (อายุต่ำกว่า 20 ปี)</span>
                  </label>
                </div>
              </div>

              {/* Contacts (Strict Consent Gate) */}
              <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-heading">ช่องทางติดต่อสาธารณะ</h3>
                  {!publishContacts && (
                    <span className="text-[11px] text-warning">
                      ปิดการเผยแพร่ติดต่ออยู่ — ระบบจะบันทึกเป็นค่าว่างอัตโนมัติ
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-text-muted mb-1">Instagram</label>
                    <input
                      type="text"
                      disabled={!publishContacts}
                      value={instagram}
                      onChange={(e) => setInstagram(e.target.value)}
                      placeholder="@username"
                      className="w-full input-underline disabled:opacity-45"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-text-muted mb-1">Facebook</label>
                    <input
                      type="text"
                      disabled={!publishContacts}
                      value={facebook}
                      onChange={(e) => setFacebook(e.target.value)}
                      placeholder="username / facebook.com/..."
                      className="w-full input-underline disabled:opacity-45"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-text-muted mb-1">LINE</label>
                    <input
                      type="text"
                      disabled={!publishContacts}
                      value={line}
                      onChange={(e) => setLine(e.target.value)}
                      placeholder="line_id / line.me/..."
                      className="w-full input-underline disabled:opacity-45"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-text-muted mb-1">TikTok</label>
                    <input
                      type="text"
                      disabled={!publishContacts}
                      value={tiktok}
                      onChange={(e) => setTiktok(e.target.value)}
                      placeholder="@username"
                      className="w-full input-underline disabled:opacity-45"
                    />
                  </div>
                </div>
              </div>

              {/* Moderation Status & Publication */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2 border-t border-gold-border/15">
                <div>
                  <label className="block font-semibold text-heading mb-1">สถานะการตรวจสอบ</label>
                  <select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as AlumniStatus;
                      setStatus(next);
                      if (next !== 'approved') setPublished(false);
                    }}
                    className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                  >
                    <option value="approved">อนุมัติแล้ว (Approved)</option>
                    <option value="pending">รอตรวจสอบ (Pending)</option>
                    <option value="rejected">ไม่ผ่าน (Rejected)</option>
                  </select>
                </div>

                <label
                  className={`flex items-center gap-2.5 pt-4 ${
                    status === 'approved' && publishProfile
                      ? 'cursor-pointer text-heading font-medium'
                      : 'cursor-not-allowed text-text-muted'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={status !== 'approved' || !publishProfile}
                    checked={published && status === 'approved' && publishProfile}
                    onChange={(e) => setPublished(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>เผยแพร่บนหน้าเว็บไซต์สาธารณะ</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gold-border/20">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover cursor-pointer"
                >
                  {saving ? 'กำลังบันทึก...' : editingItem ? 'ยืนยัน' : 'บันทึก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-gold-border/50 rounded-sm max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-serif text-lg font-semibold text-heading">ยืนยันการลบข้อมูลศิษย์เก่า</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              คุณแน่ใจว่าต้องการลบข้อมูลของ <span className="font-semibold text-heading">{deleteTarget.name}</span> ออกจากระบบหรือไม่? การลบไม่สามารถกู้คืนได้
            </p>
            <div className="flex justify-end gap-3 pt-3 border-t border-gold-border/20">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={saving}
                className="px-4 py-2 border border-gold-border/30 bg-surface-elevated text-xs text-text rounded-sm hover:bg-bg-alt cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete(deleteTarget)}
                className="px-5 py-2 bg-error text-brand-contrast text-xs font-medium rounded-sm hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'กำลังลบ...' : 'ยืนยันลบ'}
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
