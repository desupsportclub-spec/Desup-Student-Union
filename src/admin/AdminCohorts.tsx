/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, deleteDoc, doc, getDocs, getDocsFromCache, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Alumni, Cohort, ImageAsset } from '../types';
import { ImageUploader } from '../components/common/ImageUploader';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import {
  getCachedCohortsSync,
  replaceCachedCohortsList,
} from '../lib/publicDataService';
import { estimateDocumentUtf8Bytes } from '../lib/imageService';
import { hasAnyEnTranslation } from '../lib/l10n';
import { normalizeClassroomTag, sortClassrooms } from '../lib/alumniUtils';
import { AdminLangTabs, AdminEnStatusBadge, AdminLangMode } from './AdminLangTabs';
import { LiteYouTubePlayer } from '../components/common/LiteYouTubePlayer';
import { extractStrictYouTubeId, isValidYouTubeId } from '../lib/songUtils';

function sortCohortItems(items: Cohort[]): Cohort[] {
  return [...items].sort((a, b) => (b.number || 0) - (a.number || 0));
}

function buildAlumniStatsMap(snap: { forEach: (cb: (d: { data: () => unknown }) => void) => void }) {
  const statsMap: Record<string, { total: number; approved: number }> = {};
  snap.forEach((d) => {
    const a = d.data() as Alumni;
    if (!a.cohortId) return;
    if (!statsMap[a.cohortId]) {
      statsMap[a.cohortId] = { total: 0, approved: 0 };
    }
    statsMap[a.cohortId].total += 1;
    if (a.published && a.status === 'approved' && a.consent?.publishProfile) {
      statsMap[a.cohortId].approved += 1;
    }
  });
  return statsMap;
}

export const AdminCohorts: React.FC = () => {
  const initialCohorts = getCachedCohortsSync();
  const [cohorts, setCohorts] = useState<Cohort[]>(() =>
    initialCohorts ? sortCohortItems(initialCohorts) : []
  );
  const [alumniStats, setAlumniStats] = useState<Record<string, { total: number; approved: number }>>({});
  const [loading, setLoading] = useState(!initialCohorts);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Cohort | null>(null);
  const [editLang, setEditLang] = useState<AdminLangMode>('th');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string; linkedCount: number } | null>(null);

  // Form Fields
  const [number, setNumber] = useState<number>(13);
  const [graduationYearTH, setGraduationYearTH] = useState('2569');
  const [nameTh, setNameTh] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [mottoTh, setMottoTh] = useState('');
  const [mottoEn, setMottoEn] = useState('');
  const [classrooms, setClassrooms] = useState<string[]>([
    'ม.3.1',
    'ม.3.2',
    'ม.3.3',
    'ม.6.1',
    'ม.6.2',
    'ม.6.3',
  ]);
  const [newRoomInput, setNewRoomInput] = useState('');
  const [roomFeedback, setRoomFeedback] = useState<string | null>(null);
  const newRoomInputRef = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState<ImageAsset>({ url: '', alt: '' });
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [videoTitleTh, setVideoTitleTh] = useState('');
  const [videoTitleEn, setVideoTitleEn] = useState('');
  const [memberCountInput, setMemberCountInput] = useState<string>('');
  const [published, setPublished] = useState<boolean>(true);

  const trimmedYoutubeUrl = youtubeUrl.trim();
  const parsedYoutubeId = useMemo(
    () => extractStrictYouTubeId(trimmedYoutubeUrl),
    [trimmedYoutubeUrl]
  );
  const youtubeUrlError = Boolean(trimmedYoutubeUrl && !parsedYoutubeId);

  const fetchData = async (showSpinnerIfEmpty = true) => {
    setLoadError(null);
    let hasShownCohorts = cohorts.length > 0;

    if (!hasShownCohorts) {
      try {
        const cachedCohortsSnap = await getDocsFromCache(collection(db, 'cohorts'));
        if (!cachedCohortsSnap.empty) {
          const cachedList: Cohort[] = [];
          cachedCohortsSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as Cohort));
          setCohorts(sortCohortItems(cachedList));
          setLoading(false);
          hasShownCohorts = true;
        }
      } catch {
        // Ignore cache miss
      }
    }

    if (!hasShownCohorts && showSpinnerIfEmpty) {
      setLoading(true);
    }

    // Hydrate alumni stats from cache immediately if available, then refresh in background without blocking cohorts UI
    void (async () => {
      try {
        const cachedAlumni = await getDocsFromCache(collection(db, 'alumni'));
        if (!cachedAlumni.empty) {
          setAlumniStats(buildAlumniStatsMap(cachedAlumni));
        }
      } catch {
        // Ignore cache miss
      }
      try {
        const freshAlumni = await getDocs(collection(db, 'alumni'));
        setAlumniStats(buildAlumniStatsMap(freshAlumni));
      } catch {
        // Stats refresh failure should not block cohort management
      }
    })();

    try {
      const cohortsSnap = await getDocs(collection(db, 'cohorts'));
      const cohortList: Cohort[] = [];
      cohortsSnap.forEach((d) => {
        cohortList.push({ id: d.id, ...d.data() } as Cohort);
      });
      const sorted = sortCohortItems(cohortList);
      setCohorts(sorted);
      replaceCachedCohortsList(sorted);
    } catch (err) {
      console.error('Could not fetch cohorts:', err);
      if (!hasShownCohorts) {
        setLoadError('ไม่สามารถโหลดข้อมูลรุ่นศิษย์เก่าได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData(true);
  }, []);

  const handleOpenCreate = () => {
    const nextNumber = cohorts.length > 0 ? Math.max(...cohorts.map((c) => c.number || 0)) + 1 : 1;
    setEditingItem(null);
    setEditLang('th');
    setFormError(null);
    setNumber(nextNumber);
    setGraduationYearTH('2569');
    setNameTh('');
    setNameEn('');
    setMottoTh('');
    setMottoEn('');
    setClassrooms(['ม.3.1', 'ม.3.2', 'ม.3.3', 'ม.6.1', 'ม.6.2', 'ม.6.3']);
    setNewRoomInput('');
    setRoomFeedback(null);
    setCover({ url: '', alt: '' });
    setYoutubeUrl('');
    setVideoTitleTh('');
    setVideoTitleEn('');
    setMemberCountInput('');
    setPublished(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: Cohort) => {
    setEditingItem(item);
    setEditLang('th');
    setFormError(null);
    setNumber(item.number || 1);
    setGraduationYearTH(item.graduationYearTH || '2569');
    setNameTh(item.name?.th || '');
    setNameEn(item.name?.en || '');
    setMottoTh(item.motto?.th || '');
    setMottoEn(item.motto?.en || '');
    setClassrooms(Array.isArray(item.classrooms) ? item.classrooms : []);
    setNewRoomInput('');
    setRoomFeedback(null);
    setCover(item.cover?.url ? item.cover : { url: '', alt: '' });
    setYoutubeUrl(
      item.youtubeUrl ||
        (isValidYouTubeId(item.youtubeId)
          ? `https://www.youtube.com/watch?v=${item.youtubeId}`
          : '')
    );
    setVideoTitleTh(item.videoTitle?.th || '');
    setVideoTitleEn(item.videoTitle?.en || '');
    setMemberCountInput(
      typeof item.memberCount === 'number' && item.memberCount > 0 ? String(item.memberCount) : ''
    );
    setPublished(Boolean(item.published));
    setIsModalOpen(true);
  };

  const handleAddClassroom = () => {
    const parts = newRoomInput
      .split(',')
      .map((s) => normalizeClassroomTag(s))
      .filter(Boolean);

    if (parts.length === 0) {
      setRoomFeedback('กรุณาพิมพ์ชื่อห้องในช่องด้านซ้ายก่อนกดเพิ่ม (เช่น ม.3.4 หรือ ม.6.4)');
      newRoomInputRef.current?.focus();
      return;
    }

    const toAdd = parts.filter((r) => !classrooms.includes(r));
    if (toAdd.length === 0) {
      setRoomFeedback(`มีห้อง ${parts.join(', ')} อยู่ในรายการแล้ว`);
      newRoomInputRef.current?.focus();
      return;
    }

    setClassrooms((prev) => sortClassrooms([...prev, ...toAdd]));
    setNewRoomInput('');
    setRoomFeedback(null);
    newRoomInputRef.current?.focus();
  };

  const handleRemoveClassroom = (room: string) => {
    setClassrooms((prev) => prev.filter((r) => r !== room));
    setRoomFeedback(null);
  };

  const handleAddPresetM3 = () => {
    const preset = ['ม.3.1', 'ม.3.2', 'ม.3.3'];
    setClassrooms((prev) => {
      const merged = [...prev];
      for (const r of preset) {
        if (!merged.includes(r)) merged.push(r);
      }
      return sortClassrooms(merged);
    });
    setRoomFeedback(null);
  };

  const handleAddPresetClassrooms = () => {
    const preset = ['ม.6.1', 'ม.6.2', 'ม.6.3'];
    setClassrooms((prev) => {
      const merged = [...prev];
      for (const r of preset) {
        if (!merged.includes(r)) merged.push(r);
      }
      return sortClassrooms(merged);
    });
    setRoomFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!Number.isFinite(number) || number < 1) {
      setFormError('กรุณาระบุเลขรุ่นเป็นตัวเลขตั้งแต่ 1 ขึ้นไป');
      return;
    }
    if (!nameTh.trim()) {
      setFormError('กรุณากรอกชื่อเฉพาะรุ่น (ภาษาไทย)');
      setEditLang('th');
      return;
    }
    if (!graduationYearTH.trim()) {
      setFormError('กรุณาระบุปีการศึกษาที่จบ (พ.ศ.)');
      return;
    }
    const pendingRooms = newRoomInput
      .split(',')
      .map((s) => normalizeClassroomTag(s))
      .filter((r) => r && !classrooms.includes(r));
    const finalClassrooms = sortClassrooms([...classrooms, ...pendingRooms]);

    if (finalClassrooms.length === 0) {
      setFormError('กรุณาระบุห้องเรียนในรุ่นอย่างน้อย 1 ห้อง');
      return;
    }
    if (youtubeUrlError) {
      setFormError('ลิงก์ YouTube สำหรับคลิปวิดีโอประจำรุ่นไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      return;
    }

    setSaving(true);
    try {
      const id = editingItem?.id || doc(collection(db, 'cohorts')).id;
      const nowISO = new Date().toISOString();

      const parsedMemberCount = memberCountInput.trim()
        ? Math.floor(Number(memberCountInput.trim()))
        : 0;

      const cohortPayload: Record<string, unknown> = {
        number: Math.floor(Number(number)),
        name: nameEn.trim()
          ? { th: nameTh.trim(), en: nameEn.trim() }
          : { th: nameTh.trim() },
        graduationYearTH: graduationYearTH.trim(),
        classrooms: finalClassrooms,
        youtubeUrl: trimmedYoutubeUrl,
        youtubeId: parsedYoutubeId || '',
        ...(Number.isFinite(parsedMemberCount) && parsedMemberCount > 0
          ? { memberCount: parsedMemberCount }
          : {}),
        published,
        createdAt: editingItem?.createdAt || nowISO,
        updatedAt: nowISO,
      };

      if (mottoTh.trim() || mottoEn.trim()) {
        const cleanTh = mottoTh.trim() || mottoEn.trim();
        cohortPayload.motto = mottoEn.trim()
          ? { th: cleanTh, en: mottoEn.trim() }
          : { th: cleanTh };
      }

      if (videoTitleTh.trim() || videoTitleEn.trim()) {
        const cleanVideoTh = videoTitleTh.trim() || videoTitleEn.trim();
        cohortPayload.videoTitle = videoTitleEn.trim()
          ? { th: cleanVideoTh, en: videoTitleEn.trim() }
          : { th: cleanVideoTh };
      }

      if (cover.url) {
        cohortPayload.cover = {
          url: cover.url,
          alt: cover.alt || `รุ่นที่ ${number} ${nameTh.trim()}`,
          ...(cover.width ? { width: cover.width } : {}),
          ...(cover.height ? { height: cover.height } : {}),
        };
      }

      if (estimateDocumentUtf8Bytes(cohortPayload) > 950_000) {
        setFormError('ขนาดภาพปกรุ่นใหญ่เกินกว่าที่ฐานข้อมูลรองรับ กรุณาเลือกรูปใหม่ที่มีขนาดเล็กลง');
        return;
      }

      await setDoc(doc(db, 'cohorts', id), cohortPayload);
      const savedCohort = { ...(cohortPayload as unknown as Cohort), id };
      const nextCohorts = sortCohortItems(
        editingItem
          ? cohorts.map((c) => (c.id === id ? savedCohort : c))
          : [...cohorts, savedCohort]
      );
      setCohorts(nextCohorts);
      replaceCachedCohortsList(nextCohorts);
      setIsModalOpen(false);
      setSuccessModalTitle(editingItem ? 'อัปเดตข้อมูลรุ่นเรียบร้อยแล้ว' : 'เพิ่มรุ่นศิษย์เก่าเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Save cohort failed:', err);
      setFormError('ไม่สามารถบันทึกข้อมูลรุ่นได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (item: Cohort) => {
    if (!item.id) return;
    const nowISO = new Date().toISOString();
    const nextPublished = !item.published;
    try {
      await updateDoc(doc(db, 'cohorts', item.id), {
        published: nextPublished,
        updatedAt: nowISO,
      });
      const nextCohorts = cohorts.map((c) =>
        c.id === item.id ? { ...c, published: nextPublished, updatedAt: nowISO } : c
      );
      setCohorts(nextCohorts);
      replaceCachedCohortsList(nextCohorts);
    } catch (err) {
      console.error('Toggle cohort publish failed:', err);
    }
  };

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'cohorts', id));
      const nextCohorts = cohorts.filter((c) => c.id !== id);
      setCohorts(nextCohorts);
      replaceCachedCohortsList(nextCohorts);
      setDeleteTarget(null);
      setSuccessModalTitle('ลบข้อมูลรุ่นเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete cohort failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const filteredCohorts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return cohorts;
    return cohorts.filter((c) => {
      const hay = [
        String(c.number),
        `รุ่นที่ ${c.number}`,
        c.name?.th || '',
        c.name?.en || '',
        c.graduationYearTH || '',
        ...(c.classrooms || []),
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [cohorts, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            จัดการรุ่นศิษย์เก่า
          </h1>
          <p className="text-xs text-text-muted">
            กำหนดเลขรุ่น ชื่อเฉพาะรุ่น ปีการศึกษาที่จบ และรายชื่อห้องเรียนในแต่ละรุ่น
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors shadow-sm self-start sm:self-auto cursor-pointer"
        >
          + เพิ่มรุ่นใหม่
        </button>
      </div>

      {/* Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="ค้นหาเลขรุ่น ชื่อรุ่น หรือปี พ.ศ...."
          className="w-full sm:w-80 border border-gold-border/30 bg-surface px-3 py-2 text-xs rounded-sm text-text focus:outline-none focus:border-gold"
        />
        <span className="text-xs text-text-muted">
          ทั้งหมด {cohorts.length} รุ่น (เผยแพร่ {cohorts.filter((c) => c.published).length} รุ่น)
        </span>
      </div>

      {/* Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดข้อมูลรุ่น...</div>
        ) : loadError && cohorts.length === 0 ? (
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
        ) : filteredCohorts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4">รุ่น</th>
                  <th className="py-3 px-4">ชื่อเฉพาะรุ่น</th>
                  <th className="py-3 px-4">ภาษา</th>
                  <th className="py-3 px-4">ปีที่จบ (พ.ศ.)</th>
                  <th className="py-3 px-4">ห้องเรียน</th>
                  <th className="py-3 px-4">จำนวนคนในรุ่น</th>
                  <th className="py-3 px-4">สถานะ</th>
                  <th className="py-3 px-4 text-center">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {filteredCohorts.map((item) => {
                  const st = item.id ? alumniStats[item.id] || { total: 0, approved: 0 } : { total: 0, approved: 0 };
                  return (
                    <tr key={item.id} className="hover:bg-bg-alt/60 transition-colors">
                      <td className="py-3 px-4 font-serif text-base font-bold text-gold-text whitespace-nowrap tabular-numbers">
                        รุ่นที่ {item.number}
                      </td>
                      <td className="py-3 px-4 font-medium text-heading">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{item.name?.th}</span>
                          {isValidYouTubeId(item.youtubeId) && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-brand-soft text-accent border border-gold-border/35 rounded-sm">
                              วิดีโอ YouTube
                            </span>
                          )}
                        </div>
                        {item.name?.en && (
                          <div className="text-[10px] text-text-muted mt-0.5">EN: {item.name.en}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AdminEnStatusBadge
                          translated={hasAnyEnTranslation(item.name?.en, item.motto?.en, item.videoTitle?.en)}
                        />
                      </td>
                      <td className="py-3 px-4 tabular-numbers text-text">
                        {item.graduationYearTH}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[220px]">
                          {(item.classrooms || []).map((room) => (
                            <span
                              key={room}
                              className="px-1.5 py-0.5 bg-surface border border-gold-border/25 rounded-sm text-[10px] text-text-muted"
                            >
                              {room}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap tabular-numbers">
                        {typeof item.memberCount === 'number' && item.memberCount > 0 ? (
                          <div className="font-semibold text-heading">
                            {item.memberCount.toLocaleString('th-TH')} คน
                          </div>
                        ) : (
                          <div className="text-text-muted italic">ไม่มีข้อมูล</div>
                        )}
                        <div className="text-[10px] text-text-muted">
                          ส่งข้อมูลในเว็บ: {st.approved} เผยแพร่ / {st.total} ทั้งหมด
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(item)}
                          className={`px-2.5 py-1 rounded-sm text-[11px] font-medium border cursor-pointer transition-colors ${
                            item.published
                              ? 'bg-success-bg text-success border-success/30 hover:opacity-85'
                              : 'bg-bg-alt text-text-muted border-gold-border/25 hover:text-heading'
                          }`}
                        >
                          {item.published ? 'เผยแพร่อยู่' : 'ซ่อนอยู่'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap space-x-2.5">
                        {item.published && item.id && (
                          <Link
                            to={`/alumni/${item.id}`}
                            target="_blank"
                            className="text-gold-text hover:underline"
                          >
                            ดูหน้าเว็บ ↗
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
                              label: `รุ่นที่ ${item.number} · ${item.name?.th}`,
                              linkedCount: st.total,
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
            ไม่พบข้อมูลรุ่นศิษย์เก่า กดปุ่ม &quot;+ เพิ่มรุ่นใหม่&quot; เพื่อสร้างรุ่นแรก
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/40 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-editorial my-8">
            <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
              <h2 className="font-serif text-lg font-semibold text-heading">
                {editingItem ? 'แก้ไขข้อมูลรุ่นศิษย์เก่า' : 'เพิ่มรุ่นศิษย์เก่าใหม่'}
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

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-heading mb-1">เลขรุ่น *</label>
                  <input
                    type="number"
                    min={1}
                    value={number}
                    onChange={(e) => setNumber(Number(e.target.value))}
                    className="w-full input-underline font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">ปีการศึกษาที่จบ (พ.ศ.) *</label>
                  <input
                    type="text"
                    value={graduationYearTH}
                    onChange={(e) => setGraduationYearTH(e.target.value)}
                    placeholder="เช่น 2569"
                    className="w-full input-underline font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    จำนวนคนในรุ่น (คน)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={memberCountInput}
                    onChange={(e) => setMemberCountInput(e.target.value)}
                    placeholder="เว้นว่าง = ไม่มีข้อมูล"
                    className="w-full input-underline font-mono"
                  />
                  <p className="text-[10px] text-text-muted mt-1">
                    แสดงเฉพาะจำนวนที่กรอกไว้ หากเว้นว่างหน้าเว็บจะแสดงว่า &quot;ไม่มีข้อมูล&quot;
                  </p>
                </div>
              </div>

              <AdminLangTabs
                value={editLang}
                onChange={setEditLang}
                enReady={hasAnyEnTranslation(nameEn, mottoEn, videoTitleEn)}
              />

              <div className={editLang === 'th' ? 'space-y-4' : 'hidden'}>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    ชื่อเฉพาะรุ่น (ภาษาไทย) *
                  </label>
                  <input
                    type="text"
                    value={nameTh}
                    onChange={(e) => setNameTh(e.target.value)}
                    placeholder="เช่น รุ่นกาสะลองคำ"
                    className="w-full input-underline"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    คำขวัญ / คติประจำรุ่น (ภาษาไทย — ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={mottoTh}
                    onChange={(e) => setMottoTh(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    ชื่อคลิปวิดีโอประจำรุ่น (ภาษาไทย — ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={videoTitleTh}
                    onChange={(e) => setVideoTitleTh(e.target.value)}
                    placeholder={`เช่น วิดีโอความทรงจำ รุ่นที่ ${number || 1}`}
                    className="w-full input-underline"
                  />
                </div>
              </div>

              <div className={editLang === 'en' ? 'space-y-4' : 'hidden'}>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    Cohort Name (English — Optional)
                  </label>
                  <input
                    type="text"
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="e.g., Kasalong Kham Generation"
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    Cohort Motto (English — Optional)
                  </label>
                  <input
                    type="text"
                    value={mottoEn}
                    onChange={(e) => setMottoEn(e.target.value)}
                    className="w-full input-underline"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    Cohort Video Title (English — Optional)
                  </label>
                  <input
                    type="text"
                    value={videoTitleEn}
                    onChange={(e) => setVideoTitleEn(e.target.value)}
                    placeholder={`e.g., Cohort ${number || 1} Commemorative Video`}
                    className="w-full input-underline"
                  />
                </div>
              </div>

              {/* Classrooms Tag Editor (M.3 & M.6) */}
              <div className="space-y-2 pt-2 border-t border-gold-border/15">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block font-semibold text-heading">ห้องเรียนในรุ่น (ม.3 และ ม.6) *</label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleAddPresetM3}
                      className="text-[11px] text-gold-text hover:underline cursor-pointer"
                    >
                      + เติมชุด ม.3.1–ม.3.3
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPresetClassrooms}
                      className="text-[11px] text-gold-text hover:underline cursor-pointer"
                    >
                      + เติมชุด ม.6.1–ม.6.3
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {classrooms.map((room) => (
                    <span
                      key={room}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface border border-gold-border/35 rounded-sm text-xs text-heading"
                    >
                      <span>{room}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveClassroom(room)}
                        aria-label={`ลบห้อง ${room}`}
                        className="text-text-muted hover:text-error cursor-pointer"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  {classrooms.length === 0 && (
                    <span className="text-[11px] text-text-muted">ยังไม่มีห้องเรียน</span>
                  )}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    ref={newRoomInputRef}
                    type="text"
                    value={newRoomInput}
                    onChange={(e) => {
                      setNewRoomInput(e.target.value);
                      if (roomFeedback) setRoomFeedback(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClassroom();
                      }
                    }}
                    placeholder="พิมพ์ชื่อห้อง เช่น ม.3.4 หรือ ม.6.4 แล้วกดเพิ่ม"
                    className="flex-1 border border-gold-border/35 bg-surface px-3 py-2 rounded-sm text-xs text-text focus:outline-none focus:border-gold"
                  />
                  <button
                    type="button"
                    onClick={handleAddClassroom}
                    className="px-4 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover active:scale-[0.98] transition-all cursor-pointer shrink-0"
                  >
                    + เพิ่มห้อง
                  </button>
                </div>
                {roomFeedback && (
                  <p className="text-[11px] text-error font-medium">{roomFeedback}</p>
                )}
              </div>

              {/* Cover Photo */}
              <div className="space-y-1.5 pt-2 border-t border-gold-border/15">
                <label className="block font-semibold text-heading">ภาพปกรุ่น (ไม่บังคับ)</label>
                <ImageUploader
                  value={cover}
                  onChange={setCover}
                  folder="cohort_covers"
                  maxDimension={1000}
                  maxSizeMB={0.22}
                  aspectRatioLabel="16:9 หรือ 4:3"
                  hideUrlTab
                  hideAltText
                />
              </div>

              {/* Cohort YouTube Video */}
              <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="block font-semibold text-heading">
                    คลิปวิดีโอประจำรุ่น · ลิงก์ YouTube (ไม่บังคับ)
                  </label>
                  {trimmedYoutubeUrl && (
                    <button
                      type="button"
                      onClick={() => setYoutubeUrl('')}
                      className="text-[11px] text-error hover:underline cursor-pointer"
                    >
                      ล้างลิงก์วิดีโอ
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="เช่น https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
                  className="w-full input-underline font-mono text-xs"
                />

                <p className="text-[11px] text-text-muted">
                  รองรับลิงก์ youtu.be, watch?v=, shorts, embed และ live หากระบุไว้ วิดีโอจะแสดงในหน้าทำเนียบรุ่นนี้ทันที
                </p>

                {youtubeUrlError && (
                  <p className="text-xs text-error font-semibold">
                    ลิงก์ YouTube ไม่ถูกต้อง กรุณาวางลิงก์วิดีโอ YouTube ที่สมบูรณ์
                  </p>
                )}

                {parsedYoutubeId && (
                  <div className="space-y-2 pt-2 border-t border-gold-border/15">
                    <div className="text-[11px] text-success font-medium">
                      ตรวจสอบรหัสวิดีโอสำเร็จ: <code className="font-mono">{parsedYoutubeId}</code>
                    </div>
                    <div className="max-w-md">
                      <LiteYouTubePlayer
                        youtubeId={parsedYoutubeId}
                        title={videoTitleTh || `วิดีโอประจำรุ่นที่ ${number || 1}`}
                        playAriaLabel="ทดสอบเล่นวิดีโอประจำรุ่น"
                        openOnYoutubeLabel="เปิดดูบน YouTube"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Published Toggle */}
              <div className="pt-2 border-t border-gold-border/15">
                <label className="flex items-center gap-2.5 cursor-pointer text-heading font-medium">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(e) => setPublished(e.target.checked)}
                    className="accent-brand"
                  />
                  <span>เผยแพร่รุ่นนี้บนหน้าเว็บไซต์สาธารณะ</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gold-border/20">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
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
            <h3 className="font-serif text-lg font-semibold text-heading">ยืนยันการลบรุ่น</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              คุณแน่ใจว่าต้องการลบ <span className="font-semibold text-heading">{deleteTarget.label}</span> หรือไม่?
              {deleteTarget.linkedCount > 0 && (
                <span className="block text-warning mt-2 font-medium">
                  คำเตือน: รุ่นนี้มีข้อมูลศิษย์เก่าอ้างอิงอยู่ {deleteTarget.linkedCount} รายการ
                </span>
              )}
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
                onClick={() => void handleDelete(deleteTarget.id)}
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
