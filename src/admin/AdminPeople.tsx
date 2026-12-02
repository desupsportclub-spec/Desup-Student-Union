/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  collection,
  getDocs,
  getDocsFromCache,
  getDoc,
  getDocFromCache,
  doc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Archive,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowCounterClockwise,
  Check,
  Eye,
  Images,
  Plus,
  Trash,
  ShieldCheck,
  Briefcase,
  Trophy,
  Warning,
  X,
} from '@phosphor-icons/react';
import { db } from '../lib/firebase';
import {
  PersonItem,
  PersonRole,
  AdvisorGroup,
  AdvisorType,
  ImageAsset,
  L10n,
  CareerEntry,
  Achievement,
  ProfileLevel,
  PersonProfile,
  PersonProfileConsentPrivate,
  PersonProfileMedia,
  AlumniContacts,
  AlumniContactPlatform,
} from '../types';
import { ImageUploader } from '../components/common/ImageUploader';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { resolveAdvisorGroup } from '../config/site';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import {
  getCachedPeopleSync,
  invalidatePublicDataCache,
  patchCachedPersonProfile,
  replaceCachedPeopleList,
} from '../lib/publicDataService';
import { estimateDocumentUtf8Bytes, recompressDataUrl, uploadImage } from '../lib/imageService';
import {
  deleteDraft,
  getDraft,
  listDraftTimestampsByPrefix,
  setDraft,
} from '../lib/draftStorage';
import { hasAnyEnTranslation } from '../lib/l10n';
import { AdminLangTabs, AdminEnStatusBadge, AdminLangMode } from './AdminLangTabs';
import { computeUniqueCareerYears, resolveAdvisorType } from '../lib/personProfileUtils';
import { normalizeContactsByConsent, sanitizeSocialContact } from '../lib/socialSanitize';
import { PersonProfileDrawer } from '../components/common/PersonProfileDrawer';

interface CareerFormItem {
  id: string;
  fromYearTH: string;
  toYearTH: string;
  roleTh: string;
  roleEn: string;
  orgTh: string;
  orgEn: string;
  descTh: string;
  descEn: string;
  highlightsTh: string;
  highlightsEn: string;
  photoMediaId?: string;
  photo?: ImageAsset;
}

const MAX_PROFILE_GALLERY_PHOTOS = 8;

type AdminPeopleTab = PersonRole | 'archive';
type ArchiveRoleFilter = 'all' | 'board' | 'advisor' | 'president';

interface ProfileGalleryPhotoItem {
  mediaId: string;
  asset: ImageAsset;
}

interface AchievementFormItem {
  id: string;
  titleTh: string;
  titleEn: string;
  yearTH: string;
  level: ProfileLevel;
  noteTh: string;
  noteEn: string;
  photoMediaId?: string;
  photo?: ImageAsset;
}

const ACHIEVEMENT_LEVEL_OPTIONS: { id: ProfileLevel; label: string }[] = [
  { id: 'school', label: 'ระดับโรงเรียน' },
  { id: 'district', label: 'ระดับอำเภอ / เขตพื้นที่' },
  { id: 'province', label: 'ระดับจังหวัด' },
  { id: 'region', label: 'ระดับภูมิภาค' },
  { id: 'national', label: 'ระดับชาติ' },
  { id: 'international', label: 'ระดับนานาชาติ' },
];

const CONTACT_PLATFORMS: { key: AlumniContactPlatform; label: string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', placeholder: '@username หรือ https://instagram.com/...' },
  { key: 'facebook', label: 'Facebook', placeholder: 'username หรือ https://facebook.com/...' },
  { key: 'line', label: 'LINE', placeholder: 'LINE ID หรือ https://line.me/ti/p/~...' },
  { key: 'tiktok', label: 'TikTok', placeholder: '@username หรือ https://tiktok.com/@...' },
];

function createLocalEntryId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function sortPeopleList(items: PersonItem[]): PersonItem[] {
  return [...items].sort((a, b) => (a.order || 999) - (b.order || 999));
}

function isOversizedPersonPhoto(item: PersonItem): boolean {
  const url = item.photo?.url || item.photoUrl || '';
  const hasDupDataUrl = Boolean(item.photoUrl && item.photoUrl.startsWith('data:'));
  const isTooLargeDataUrl = url.startsWith('data:image/') && url.length > 420_000;
  return hasDupDataUrl || isTooLargeDataUrl;
}

interface PeopleFormDraft {
  modalTab: 'basic' | 'profile';
  editLang: AdminLangMode;
  name: string;
  nameEn: string;
  role: PersonRole;
  advisorType: AdvisorType;
  advisorGroup: AdvisorGroup;
  position: string;
  positionEn: string;
  grade: string;
  gradeEn: string;
  headlineTh: string;
  headlineEn: string;
  yearTH: string;
  order: number;
  photo: ImageAsset;
  profileTouched: boolean;
  profilePublished: boolean;
  publishProfile: boolean;
  publishContacts: boolean;
  consentBasis: 'admin_recorded' | 'self';
  consentedAt: string;
  evidenceNote: string;
  sinceYearTH: string;
  bioTh: string;
  bioEn: string;
  profileQuoteTh: string;
  profileQuoteEn: string;
  galleryPhotosDraft: ProfileGalleryPhotoItem[];
  careerDraft: CareerFormItem[];
  achievementsDraft: AchievementFormItem[];
  adviseOnDraft: L10n[];
  skillsDraft: L10n[];
  contactsDraft: AlumniContacts;
}

const PEOPLE_DRAFT_PREFIX = 'people:';

function getPersonDraftKey(personId?: string | null): string {
  return `${PEOPLE_DRAFT_PREFIX}${personId || 'new'}`;
}

function formatDraftClock(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function sanitizePositiveDim(val?: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return undefined;
  return Math.round(val);
}

function buildL10nOptional(th: string, en: string): L10n | undefined {
  const t = th.trim();
  const e = en.trim();
  if (!t && !e) return undefined;
  return { th: t, ...(e ? { en: e } : {}) };
}

function parseHighlights(thText: string, enText: string): L10n[] {
  const thLines = thText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const enLines = enText
    .split('\n')
    .map((l) => l.trim());
  const total = Math.min(15, Math.max(thLines.length, enLines.filter(Boolean).length));
  const out: L10n[] = [];
  for (let i = 0; i < total; i++) {
    const thVal = (thLines[i] || enLines[i] || '').trim();
    const enVal = (enLines[i] || '').trim();
    if (!thVal) continue;
    out.push({
      th: thVal.slice(0, 300),
      ...(enVal ? { en: enVal.slice(0, 300) } : {}),
    });
  }
  return out;
}

function careerToFormItem(
  entry: CareerEntry,
  mediaMap?: Map<string, PersonProfileMedia>,
  fallbackByCareerId?: Map<string, { mediaId: string; photo: ImageAsset }>
): CareerFormItem {
  const mediaFromRef = entry.photoMediaId ? mediaMap?.get(entry.photoMediaId) : undefined;
  const fallback = entry.id ? fallbackByCareerId?.get(entry.id) : undefined;
  const resolvedMediaId =
    mediaFromRef?.photo?.url && entry.photoMediaId ? entry.photoMediaId : fallback?.mediaId;
  const resolvedPhoto = mediaFromRef?.photo?.url
    ? mediaFromRef.photo
    : fallback?.photo || entry.photo;

  return {
    id: entry.id || createLocalEntryId('career'),
    fromYearTH: String(entry.fromYearTH || ''),
    toYearTH: entry.toYearTH ? String(entry.toYearTH) : '',
    roleTh: entry.role?.th || '',
    roleEn: entry.role?.en || '',
    orgTh: entry.organization?.th || '',
    orgEn: entry.organization?.en || '',
    descTh: entry.description?.th || '',
    descEn: entry.description?.en || '',
    highlightsTh: (entry.highlights || []).map((h) => h.th || '').filter(Boolean).join('\n'),
    highlightsEn: (entry.highlights || []).map((h) => h.en || '').join('\n').trimEnd(),
    ...(resolvedMediaId && resolvedPhoto?.url
      ? { photoMediaId: resolvedMediaId, photo: resolvedPhoto }
      : {}),
  };
}

function achievementToFormItem(
  ach: Achievement,
  mediaMap?: Map<string, PersonProfileMedia>,
  fallbackByAchId?: Map<string, { mediaId: string; photo: ImageAsset }>
): AchievementFormItem {
  const mediaFromRef = ach.photoMediaId ? mediaMap?.get(ach.photoMediaId) : undefined;
  const fallback = ach.id ? fallbackByAchId?.get(ach.id) : undefined;
  const resolvedMediaId =
    mediaFromRef?.photo?.url && ach.photoMediaId ? ach.photoMediaId : fallback?.mediaId;
  const resolvedPhoto = mediaFromRef?.photo?.url
    ? mediaFromRef.photo
    : fallback?.photo || ach.photo;

  return {
    id: ach.id || createLocalEntryId('ach'),
    titleTh: ach.title?.th || '',
    titleEn: ach.title?.en || '',
    yearTH: String(ach.yearTH || ''),
    level: ach.level || 'school',
    noteTh: ach.note?.th || '',
    noteEn: ach.note?.en || '',
    ...(resolvedMediaId && resolvedPhoto?.url
      ? { photoMediaId: resolvedMediaId, photo: resolvedPhoto }
      : {}),
  };
}

export const AdminPeople: React.FC = () => {
  const { academicYearTH } = useSiteSettings();
  const initialCached = getCachedPeopleSync();
  const [people, setPeople] = useState<PersonItem[]>(() =>
    initialCached ? sortPeopleList(initialCached) : []
  );
  const [selectedTab, setSelectedTab] = useState<AdminPeopleTab>('board');
  const [loading, setLoading] = useState(!initialCached);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PersonItem | null>(null);
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [reordering, setReordering] = useState(false);
  const [optimizingImages, setOptimizingImages] = useState(false);
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  // Archive & Long-press selection state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [archivingProgress, setArchivingProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [archiveRoleFilter, setArchiveRoleFilter] = useState<ArchiveRoleFilter>('all');
  const [archiveYearFilter, setArchiveYearFilter] = useState<string>('all');
  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const justLongPressedIdRef = useRef<string | null>(null);

  // Modal Tabs & Language
  const [modalTab, setModalTab] = useState<'basic' | 'profile'>('basic');
  const [editLang, setEditLang] = useState<AdminLangMode>('th');

  // Basic Tab fields
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [role, setRole] = useState<PersonRole>('board');
  const [advisorType, setAdvisorType] = useState<AdvisorType>('teacher');
  const [advisorGroup, setAdvisorGroup] = useState<AdvisorGroup>('teacher');
  const [position, setPosition] = useState('');
  const [positionEn, setPositionEn] = useState('');
  const [grade, setGrade] = useState('');
  const [gradeEn, setGradeEn] = useState('');
  const [headlineTh, setHeadlineTh] = useState('');
  const [headlineEn, setHeadlineEn] = useState('');
  const [yearTH, setYearTH] = useState(academicYearTH);
  const [order, setOrder] = useState(1);
  const [photo, setPhoto] = useState<ImageAsset>({ url: '', alt: '' });

  // Detailed Profile Tab fields (Advisor)
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileExists, setProfileExists] = useState(false);
  const [profileTouched, setProfileTouched] = useState(false);
  const [profilePublished, setProfilePublished] = useState(false);
  const [publishProfile, setPublishProfile] = useState(false);
  const [publishContacts, setPublishContacts] = useState(false);
  const [consentBasis, setConsentBasis] = useState<'admin_recorded' | 'self'>('admin_recorded');
  const [consentedAt, setConsentedAt] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [sinceYearTH, setSinceYearTH] = useState('');
  const [bioTh, setBioTh] = useState('');
  const [bioEn, setBioEn] = useState('');
  const [profileQuoteTh, setProfileQuoteTh] = useState('');
  const [profileQuoteEn, setProfileQuoteEn] = useState('');
  const [careerDraft, setCareerDraft] = useState<CareerFormItem[]>([]);
  const [achievementsDraft, setAchievementsDraft] = useState<AchievementFormItem[]>([]);
  const [adviseOnDraft, setAdviseOnDraft] = useState<L10n[]>([]);
  const [newAdviseTh, setNewAdviseTh] = useState('');
  const [newAdviseEn, setNewAdviseEn] = useState('');
  const [skillsDraft, setSkillsDraft] = useState<L10n[]>([]);
  const [newSkillTh, setNewSkillTh] = useState('');
  const [newSkillEn, setNewSkillEn] = useState('');
  const [contactsDraft, setContactsDraft] = useState<AlumniContacts>({});
  const [showProfilePreview, setShowProfilePreview] = useState(false);

  const [galleryPhotosDraft, setGalleryPhotosDraft] = useState<ProfileGalleryPhotoItem[]>([]);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadingGalleryState, setUploadingGalleryState] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [galleryPhotoError, setGalleryPhotoError] = useState<string | null>(null);
  const [uploadingAchievementPhotoId, setUploadingAchievementPhotoId] = useState<string | null>(
    null
  );
  const [achievementPhotoError, setAchievementPhotoError] = useState<Record<string, string>>({});
  const [uploadingCareerPhotoId, setUploadingCareerPhotoId] = useState<string | null>(null);
  const [careerPhotoError, setCareerPhotoError] = useState<Record<string, string>>({});
  const profileFetchSeqRef = useRef(0);
  const loadedMediaIdsRef = useRef<string[]>([]);
  const loadedMediaSnapshotRef = useRef<
    Map<string, { sig: string; media: PersonProfileMedia }>
  >(new Map());
  const adminProfileCacheRef = useRef<
    Map<
      string,
      {
        profile: PersonProfile | null;
        evidenceNote: string;
        mediaMap: Map<string, PersonProfileMedia>;
        fetchedAt: number;
      }
    >
  >(new Map());
  const modalFormRef = useRef<HTMLFormElement>(null);

  // Auto-save progress states (IndexedDB-backed)
  const [draftTimestamps, setDraftTimestamps] = useState<Record<string, number>>({});
  const [draftDirty, setDraftDirty] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<number | null>(null);
  const [restoredDraftAt, setRestoredDraftAt] = useState<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const latestDraftPayloadRef = useRef<{ key: string; data: PeopleFormDraft } | null>(null);
  const draftDirtyRef = useRef(false);
  draftDirtyRef.current = draftDirty;

  const markFormDirty = () => {
    setDraftDirty(true);
  };

  const scrollFormTop = () => {
    window.requestAnimationFrame(() => {
      modalFormRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const resetProfileDraft = () => {
    setProfileLoading(false);
    setProfileExists(false);
    setProfileTouched(false);
    setProfilePublished(false);
    setPublishProfile(false);
    setPublishContacts(false);
    setConsentBasis('admin_recorded');
    setConsentedAt('');
    setEvidenceNote('');
    setSinceYearTH('');
    setBioTh('');
    setBioEn('');
    setProfileQuoteTh('');
    setProfileQuoteEn('');
    setGalleryPhotosDraft([]);
    setCareerDraft([]);
    setAchievementsDraft([]);
    setAdviseOnDraft([]);
    setNewAdviseTh('');
    setNewAdviseEn('');
    setSkillsDraft([]);
    setNewSkillTh('');
    setNewSkillEn('');
    setContactsDraft({});
    setShowProfilePreview(false);
    setUploadingGalleryState(null);
    setGalleryPhotoError(null);
    setUploadingAchievementPhotoId(null);
    setAchievementPhotoError({});
    setUploadingCareerPhotoId(null);
    setCareerPhotoError({});
    loadedMediaIdsRef.current = [];
  };

  const fetchPeople = async (showSpinnerIfEmpty = true) => {
    setLoadError(null);
    let hasShownData = people.length > 0;

    if (!hasShownData) {
      try {
        const cachedSnap = await getDocsFromCache(collection(db, 'people'));
        if (!cachedSnap.empty) {
          const cachedList: PersonItem[] = [];
          cachedSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as PersonItem));
          setPeople(sortPeopleList(cachedList));
          setLoading(false);
          hasShownData = true;
        }
      } catch {
        // Cache miss expected on first load
      }
    }

    if (!hasShownData && showSpinnerIfEmpty) {
      setLoading(true);
    }

    try {
      const snap = await getDocs(collection(db, 'people'));
      const list: PersonItem[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as PersonItem);
      });
      const sorted = sortPeopleList(list);
      setPeople(sorted);
      replaceCachedPeopleList(sorted);
    } catch (err) {
      console.warn('Could not fetch people:', err);
      if (!hasShownData) {
        setLoadError('ไม่สามารถโหลดข้อมูลบุคลากรได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
      }
    } finally {
      setLoading(false);
    }
  };

  const buildDraftPayload = (): PeopleFormDraft => ({
    modalTab,
    editLang,
    name,
    nameEn,
    role,
    advisorType,
    advisorGroup,
    position,
    positionEn,
    grade,
    gradeEn,
    headlineTh,
    headlineEn,
    yearTH,
    order: Number.isFinite(Number(order)) && Number(order) >= 1 ? Math.floor(Number(order)) : 1,
    photo,
    profileTouched,
    profilePublished,
    publishProfile,
    publishContacts,
    consentBasis,
    consentedAt,
    evidenceNote,
    sinceYearTH,
    bioTh,
    bioEn,
    profileQuoteTh,
    profileQuoteEn,
    galleryPhotosDraft,
    careerDraft,
    achievementsDraft,
    adviseOnDraft,
    skillsDraft,
    contactsDraft,
  });

  const activeDraftKey = getPersonDraftKey(editingItem?.id);
  latestDraftPayloadRef.current = isModalOpen
    ? { key: activeDraftKey, data: buildDraftPayload() }
    : null;

  const applyDraftPayload = (draft: PeopleFormDraft) => {
    setModalTab(draft.modalTab === 'profile' && draft.role === 'advisor' ? 'profile' : 'basic');
    setEditLang(draft.editLang === 'en' ? 'en' : 'th');
    setName(draft.name ?? '');
    setNameEn(draft.nameEn ?? '');
    setRole(draft.role || 'board');
    setAdvisorType(draft.advisorType === 'student' ? 'student' : 'teacher');
    setAdvisorGroup(draft.advisorGroup || 'teacher');
    setPosition(draft.position ?? '');
    setPositionEn(draft.positionEn ?? '');
    setGrade(draft.grade ?? '');
    setGradeEn(draft.gradeEn ?? '');
    setHeadlineTh(draft.headlineTh ?? '');
    setHeadlineEn(draft.headlineEn ?? '');
    setYearTH(draft.yearTH ?? academicYearTH);
    setOrder(typeof draft.order === 'number' && draft.order >= 1 ? draft.order : 1);
    setPhoto(draft.photo || { url: '', alt: '' });
    setProfileTouched(Boolean(draft.profileTouched));
    setProfilePublished(Boolean(draft.profilePublished));
    setPublishProfile(Boolean(draft.publishProfile));
    setPublishContacts(Boolean(draft.publishContacts));
    setConsentBasis(draft.consentBasis === 'self' ? 'self' : 'admin_recorded');
    setConsentedAt(draft.consentedAt ?? '');
    setEvidenceNote(draft.evidenceNote ?? '');
    setSinceYearTH(draft.sinceYearTH ?? '');
    setBioTh(draft.bioTh ?? '');
    setBioEn(draft.bioEn ?? '');
    setProfileQuoteTh(draft.profileQuoteTh ?? '');
    setProfileQuoteEn(draft.profileQuoteEn ?? '');
    setGalleryPhotosDraft(
      Array.isArray(draft.galleryPhotosDraft) ? draft.galleryPhotosDraft : []
    );
    setCareerDraft(Array.isArray(draft.careerDraft) ? draft.careerDraft : []);
    setAchievementsDraft(Array.isArray(draft.achievementsDraft) ? draft.achievementsDraft : []);
    setAdviseOnDraft(Array.isArray(draft.adviseOnDraft) ? draft.adviseOnDraft : []);
    setSkillsDraft(Array.isArray(draft.skillsDraft) ? draft.skillsDraft : []);
    setContactsDraft(draft.contactsDraft || {});
  };

  const flushAutoSaveDraft = async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const payload = latestDraftPayloadRef.current;
    if (!payload || !draftDirtyRef.current) return;
    try {
      setAutoSaveStatus('saving');
      const savedAt = await setDraft(payload.key, payload.data);
      setLastAutoSavedAt(savedAt);
      setAutoSaveStatus('saved');
      setDraftTimestamps((prev) => ({ ...prev, [payload.key]: savedAt }));
    } catch {
      setAutoSaveStatus('error');
    }
  };

  useEffect(() => {
    void fetchPeople(true);
    void listDraftTimestampsByPrefix(PEOPLE_DRAFT_PREFIX).then((map) => {
      setDraftTimestamps(map);
    });
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  // Debounced automatic progress save while editing inside modal
  useEffect(() => {
    if (!isModalOpen || !draftDirty || profileLoading) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    setAutoSaveStatus('saving');
    const targetKey = activeDraftKey;
    const snapshot = latestDraftPayloadRef.current?.data;
    if (!snapshot) return;

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void setDraft(targetKey, snapshot)
        .then((savedAt) => {
          setLastAutoSavedAt(savedAt);
          setAutoSaveStatus('saved');
          setDraftTimestamps((prev) => ({ ...prev, [targetKey]: savedAt }));
        })
        .catch(() => {
          setAutoSaveStatus('error');
        });
    }, 650);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    isModalOpen,
    draftDirty,
    profileLoading,
    activeDraftKey,
    modalTab,
    editLang,
    name,
    nameEn,
    role,
    advisorType,
    advisorGroup,
    position,
    positionEn,
    grade,
    gradeEn,
    headlineTh,
    headlineEn,
    yearTH,
    order,
    photo,
    profileTouched,
    profilePublished,
    publishProfile,
    publishContacts,
    consentBasis,
    consentedAt,
    evidenceNote,
    sinceYearTH,
    bioTh,
    bioEn,
    profileQuoteTh,
    profileQuoteEn,
    galleryPhotosDraft,
    careerDraft,
    achievementsDraft,
    adviseOnDraft,
    skillsDraft,
    contactsDraft,
  ]);

  // Flush unsaved draft immediately when Safari/browser hides tab or navigates away
  useEffect(() => {
    if (!isModalOpen) return;
    const handleVisibilityOrHide = () => {
      if (draftDirtyRef.current && latestDraftPayloadRef.current) {
        void setDraft(latestDraftPayloadRef.current.key, latestDraftPayloadRef.current.data);
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        handleVisibilityOrHide();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', handleVisibilityOrHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
    };
  }, [isModalOpen]);

  const handleCloseModal = () => {
    if (draftDirtyRef.current) {
      void flushAutoSaveDraft();
    }
    setIsModalOpen(false);
  };

  const resetCreateBaseline = (defaultRole: PersonRole) => {
    setEditingItem(null);
    setModalTab('basic');
    setEditLang('th');
    setFormError(null);
    setName('');
    setNameEn('');
    setRole(defaultRole);
    setAdvisorType('teacher');
    setAdvisorGroup('teacher');
    setPosition(defaultRole === 'president' ? 'นายกองค์การนักเรียน' : '');
    setPositionEn(defaultRole === 'president' ? 'Student Union President' : '');
    setGrade('');
    setGradeEn('');
    setHeadlineTh('');
    setHeadlineEn('');
    setYearTH(academicYearTH);
    setOrder(people.filter((p) => !p.archived && p.role === defaultRole).length + 1);
    setPhoto({ url: '', alt: '' });
    resetProfileDraft();
  };

  const handleOpenCreate = () => {
    const defaultRole: PersonRole = selectedTab === 'archive' ? 'board' : selectedTab;
    const reqSeq = ++profileFetchSeqRef.current;
    resetCreateBaseline(defaultRole);
    setDraftDirty(false);
    setAutoSaveStatus('idle');
    setLastAutoSavedAt(null);
    setRestoredDraftAt(null);
    setIsModalOpen(true);

    const draftKey = getPersonDraftKey(null);
    void getDraft<PeopleFormDraft>(draftKey).then((saved) => {
      if (profileFetchSeqRef.current !== reqSeq || !saved) return;
      applyDraftPayload(saved.data);
      setRestoredDraftAt(saved.updatedAt);
      setLastAutoSavedAt(saved.updatedAt);
      setAutoSaveStatus('saved');
    });
  };

  const handleOpenEdit = (item: PersonItem, skipLocalDraft = false) => {
    const reqSeq = ++profileFetchSeqRef.current;
    setEditingItem(item);
    setModalTab('basic');
    setEditLang('th');
    setFormError(null);
    setName(item.name);
    setNameEn(item.nameEn || '');
    setRole(item.role);
    const resolvedType = resolveAdvisorType(item);
    setAdvisorType(resolvedType);
    setAdvisorGroup(resolveAdvisorGroup(item));
    setPosition(item.position);
    setPositionEn(item.positionEn || '');
    setGrade(item.grade || '');
    setGradeEn(item.gradeEn || '');
    setHeadlineTh(item.headline?.th || '');
    setHeadlineEn(item.headline?.en || '');
    setYearTH(item.yearTH || academicYearTH);
    setOrder(item.order || 1);
    setPhoto(
      item.photo || (item.photoUrl ? { url: item.photoUrl, alt: item.name } : { url: '', alt: '' })
    );
    resetProfileDraft();
    if (item.quote) setProfileQuoteTh(item.quote);
    if (item.quoteEn) setProfileQuoteEn(item.quoteEn);
    setDraftDirty(false);
    setAutoSaveStatus('idle');
    setLastAutoSavedAt(null);
    setRestoredDraftAt(null);
    setIsModalOpen(true);

    const buildMediaFingerprint = (m: Omit<PersonProfileMedia, 'id'>): string => {
      const u = m.photo?.url || '';
      return `${u.length}:${u.slice(0, 48)}:${u.slice(-48)}:${m.photo?.alt || ''}:${m.order ?? 0}:${
        m.careerId ?? ''
      }:${m.achievementId ?? ''}`;
    };

    const hydrateAdvisorModalFromData = (
      profileData: PersonProfile | null,
      evidenceNoteText: string,
      mediaMap: Map<string, PersonProfileMedia>
    ) => {
      const mediaByAchievementId = new Map<string, { mediaId: string; photo: ImageAsset }>();
      const mediaByCareerId = new Map<string, { mediaId: string; photo: ImageAsset }>();
      const loadedIds: string[] = [];
      const nextSnapMap = new Map<string, { sig: string; media: PersonProfileMedia }>();

      mediaMap.forEach((mData, mId) => {
        loadedIds.push(mId);
        nextSnapMap.set(mId, {
          sig: buildMediaFingerprint(mData),
          media: mData,
        });
        if (mData.achievementId && mData.photo?.url) {
          mediaByAchievementId.set(mData.achievementId, {
            mediaId: mId,
            photo: mData.photo,
          });
        }
        if (mData.careerId && mData.photo?.url) {
          mediaByCareerId.set(mData.careerId, {
            mediaId: mId,
            photo: mData.photo,
          });
        }
      });

      loadedMediaIdsRef.current = loadedIds;
      loadedMediaSnapshotRef.current = nextSnapMap;

      if (profileData) {
        setProfileExists(true);
        setProfilePublished(Boolean(profileData.published));
        setPublishProfile(Boolean(profileData.consent?.publishProfile));
        setPublishContacts(Boolean(profileData.consent?.publishContacts));
        setConsentBasis(profileData.consent?.basis === 'self' ? 'self' : 'admin_recorded');
        setConsentedAt(
          typeof profileData.consent?.consentedAt === 'string'
            ? profileData.consent.consentedAt
            : ''
        );
        setSinceYearTH(profileData.sinceYearTH ? String(profileData.sinceYearTH) : '');
        setBioTh(profileData.bio?.th || '');
        setBioEn(profileData.bio?.en || '');
        setProfileQuoteTh(profileData.quote?.th || item.quote || '');
        setProfileQuoteEn(profileData.quote?.en || item.quoteEn || '');
        setCareerDraft(
          Array.isArray(profileData.career)
            ? profileData.career.map((entry) =>
                careerToFormItem(entry, mediaMap, mediaByCareerId)
              )
            : []
        );
        setAchievementsDraft(
          Array.isArray(profileData.achievements)
            ? profileData.achievements.map((ach) =>
                achievementToFormItem(ach, mediaMap, mediaByAchievementId)
              )
            : []
        );

        const hydratedGallery: ProfileGalleryPhotoItem[] = [];
        const seenGallery = new Set<string>();
        if (Array.isArray(profileData.galleryPhotoIds)) {
          for (const mId of profileData.galleryPhotoIds) {
            if (hydratedGallery.length >= MAX_PROFILE_GALLERY_PHOTOS) break;
            const docItem = mediaMap.get(mId);
            if (
              docItem?.photo?.url &&
              !docItem.achievementId &&
              !docItem.careerId &&
              !seenGallery.has(mId)
            ) {
              seenGallery.add(mId);
              hydratedGallery.push({ mediaId: mId, asset: docItem.photo });
            }
          }
        }
        if (hydratedGallery.length === 0 && mediaMap.size > 0) {
          const orderedFallback = Array.from(mediaMap.values())
            .filter(
              (m) => !m.achievementId && !m.careerId && Boolean(m.photo?.url) && Boolean(m.id)
            )
            .sort((a, b) => (a.order || 0) - (b.order || 0))
            .slice(0, MAX_PROFILE_GALLERY_PHOTOS);
          for (const m of orderedFallback) {
            if (m.id && !seenGallery.has(m.id)) {
              seenGallery.add(m.id);
              hydratedGallery.push({ mediaId: m.id, asset: m.photo });
            }
          }
        }
        setGalleryPhotosDraft(hydratedGallery);
        setAdviseOnDraft(Array.isArray(profileData.adviseOn) ? profileData.adviseOn : []);
        setSkillsDraft(Array.isArray(profileData.skills) ? profileData.skills : []);
        setContactsDraft(profileData.contacts || {});
      }

      setEvidenceNote(evidenceNoteText);
    };

    const draftKey = getPersonDraftKey(item.id);

    if (item.role === 'advisor' && item.id) {
      const personId = item.id;
      const profileRef = doc(db, 'peopleProfiles', personId);
      const consentRef = doc(db, 'peopleProfiles', personId, 'private', 'consent');
      const mediaCol = collection(db, 'peopleProfiles', personId, 'media');

      const sessionCached = adminProfileCacheRef.current.get(personId);
      const isSessionFresh =
        Boolean(sessionCached) && Date.now() - (sessionCached?.fetchedAt || 0) < 120_000;

      if (sessionCached && isSessionFresh) {
        hydrateAdvisorModalFromData(
          sessionCached.profile,
          sessionCached.evidenceNote,
          sessionCached.mediaMap
        );
        setProfileLoading(false);
        if (!skipLocalDraft) {
          void getDraft<PeopleFormDraft>(draftKey).then((saved) => {
            if (profileFetchSeqRef.current !== reqSeq || !saved) return;
            applyDraftPayload(saved.data);
            setRestoredDraftAt(saved.updatedAt);
            setLastAutoSavedAt(saved.updatedAt);
            setAutoSaveStatus('saved');
          });
        }
        return;
      }

      setProfileLoading(true);

      void (async () => {
        let hydratedFromCache = false;
        let hasRestoredDraft = false;

        // 1. Hydrate immediately from IndexedDB local cache + local auto-saved draft in parallel
        const [cachedProfileRes, cachedConsentRes, cachedMediaRes, draftRes] =
          await Promise.allSettled([
            getDocFromCache(profileRef),
            getDocFromCache(consentRef),
            getDocsFromCache(mediaCol),
            skipLocalDraft ? Promise.resolve(null) : getDraft<PeopleFormDraft>(draftKey),
          ]);

        if (profileFetchSeqRef.current !== reqSeq) return;

        if (
          cachedProfileRes.status === 'fulfilled' &&
          cachedProfileRes.value.exists()
        ) {
          const mediaMap = new Map<string, PersonProfileMedia>();
          if (cachedMediaRes.status === 'fulfilled') {
            cachedMediaRes.value.forEach((mDoc) => {
              mediaMap.set(mDoc.id, { id: mDoc.id, ...mDoc.data() } as PersonProfileMedia);
            });
          }
          const profileData = cachedProfileRes.value.data() as PersonProfile;
          const noteText =
            cachedConsentRes.status === 'fulfilled' && cachedConsentRes.value.exists()
              ? (cachedConsentRes.value.data() as PersonProfileConsentPrivate).evidenceNote || ''
              : '';
          hydrateAdvisorModalFromData(profileData, noteText, mediaMap);
          hydratedFromCache = true;
          setProfileLoading(false);
        }

        if (draftRes.status === 'fulfilled' && draftRes.value) {
          applyDraftPayload(draftRes.value.data);
          setRestoredDraftAt(draftRes.value.updatedAt);
          setLastAutoSavedAt(draftRes.value.updatedAt);
          setAutoSaveStatus('saved');
          hasRestoredDraft = true;
          setProfileLoading(false);
        }

        // 2. Fetch fresh from Firestore in parallel (blocking UI only on cold miss)
        const [profileRes, privateRes, mediaRes] = await Promise.allSettled([
          getDoc(profileRef),
          getDoc(consentRef),
          getDocs(mediaCol),
        ]);

        if (profileFetchSeqRef.current !== reqSeq) return;

        const freshMediaMap = new Map<string, PersonProfileMedia>();
        if (mediaRes.status === 'fulfilled') {
          mediaRes.value.forEach((mDoc) => {
            freshMediaMap.set(mDoc.id, { id: mDoc.id, ...mDoc.data() } as PersonProfileMedia);
          });
        }
        const freshProfileData =
          profileRes.status === 'fulfilled' && profileRes.value.exists()
            ? (profileRes.value.data() as PersonProfile)
            : null;
        const freshEvidence =
          privateRes.status === 'fulfilled' && privateRes.value.exists()
            ? (privateRes.value.data() as PersonProfileConsentPrivate).evidenceNote || ''
            : '';

        adminProfileCacheRef.current.set(personId, {
          profile: freshProfileData,
          evidenceNote: freshEvidence,
          mediaMap: freshMediaMap,
          fetchedAt: Date.now(),
        });

        // Do not overwrite user edits or a restored local draft if cache already opened the modal
        if (!draftDirtyRef.current && !hasRestoredDraft) {
          hydrateAdvisorModalFromData(freshProfileData, freshEvidence, freshMediaMap);
        } else if (freshMediaMap.size > 0 && loadedMediaIdsRef.current.length === 0) {
          loadedMediaIdsRef.current = Array.from(freshMediaMap.keys());
          const nextSnap = new Map<string, { sig: string; media: PersonProfileMedia }>();
          freshMediaMap.forEach((m, mId) => {
            nextSnap.set(mId, { sig: buildMediaFingerprint(m), media: m });
          });
          loadedMediaSnapshotRef.current = nextSnap;
        }

        setProfileLoading(false);
      })();
    } else if (!skipLocalDraft && item.id) {
      void getDraft<PeopleFormDraft>(draftKey).then((saved) => {
        if (profileFetchSeqRef.current !== reqSeq || !saved) return;
        applyDraftPayload(saved.data);
        setRestoredDraftAt(saved.updatedAt);
        setLastAutoSavedAt(saved.updatedAt);
        setAutoSaveStatus('saved');
      });
    }
  };

  const handleDiscardRestoredDraft = async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const targetKey = getPersonDraftKey(editingItem?.id);
    await deleteDraft(targetKey);
    setDraftTimestamps((prev) => {
      if (!(targetKey in prev)) return prev;
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setDraftDirty(false);
    setRestoredDraftAt(null);
    setLastAutoSavedAt(null);
    setAutoSaveStatus('idle');
    if (editingItem) {
      handleOpenEdit(editingItem, true);
    } else {
      const defaultRole: PersonRole = selectedTab === 'archive' ? 'board' : selectedTab;
      resetCreateBaseline(defaultRole);
    }
  };

  const buildCareerPayload = (): {
    entries: CareerEntry[];
    error?: string;
    requireLang?: AdminLangMode;
  } => {
    if (careerDraft.length > 40) {
      return { entries: [], error: 'ประวัติการทำงานต้องไม่เกิน 40 รายการ' };
    }
    const entries: CareerEntry[] = [];
    for (let i = 0; i < careerDraft.length; i++) {
      const c = careerDraft[i];
      const idxLabel = `เส้นทางการทำงาน ช่วงที่ ${i + 1}`;
      const fromY = parseInt(c.fromYearTH.trim(), 10);
      if (!Number.isFinite(fromY) || fromY < 2400 || fromY > 2700) {
        return { entries: [], error: `${idxLabel}: กรุณาระบุปีเริ่ม (พ.ศ.) ระหว่าง 2400–2700` };
      }
      const toTrim = c.toYearTH.trim();
      let toY: number | undefined;
      if (toTrim) {
        toY = parseInt(toTrim, 10);
        if (!Number.isFinite(toY) || toY < fromY || toY > 2700) {
          return {
            entries: [],
            error: `${idxLabel}: ปีสิ้นสุด (พ.ศ.) ต้องมากกว่าหรือเท่ากับปีเริ่ม และไม่เกิน 2700`,
          };
        }
      }
      if (!c.roleTh.trim()) {
        return {
          entries: [],
          error: `${idxLabel}: กรุณากรอกบทบาท / ตำแหน่ง (ภาษาไทย) ก่อนบันทึก`,
          requireLang: 'th',
        };
      }
      if (c.roleTh.trim().length > 200 || c.roleEn.trim().length > 200) {
        return { entries: [], error: `${idxLabel}: ชื่อบทบาทต้องไม่เกิน 200 ตัวอักษร` };
      }
      if (!c.orgTh.trim()) {
        return {
          entries: [],
          error: `${idxLabel}: กรุณากรอกหน่วยงาน / ฝ่าย (ภาษาไทย) ก่อนบันทึก`,
          requireLang: 'th',
        };
      }
      if (c.orgTh.trim().length > 200 || c.orgEn.trim().length > 200) {
        return { entries: [], error: `${idxLabel}: ชื่อหน่วยงานต้องไม่เกิน 200 ตัวอักษร` };
      }
      if (c.descTh.trim().length > 1500 || c.descEn.trim().length > 1500) {
        return { entries: [], error: `${idxLabel}: คำอธิบายต้องไม่เกิน 1,500 ตัวอักษร` };
      }
      const highlights = parseHighlights(c.highlightsTh, c.highlightsEn);
      const descObj = buildL10nOptional(c.descTh.slice(0, 1500), c.descEn.slice(0, 1500));

      entries.push({
        id: c.id || createLocalEntryId('career'),
        fromYearTH: fromY,
        ...(toY !== undefined ? { toYearTH: toY } : {}),
        role: {
          th: c.roleTh.trim().slice(0, 200),
          ...(c.roleEn.trim() ? { en: c.roleEn.trim().slice(0, 200) } : {}),
        },
        organization: {
          th: c.orgTh.trim().slice(0, 200),
          ...(c.orgEn.trim() ? { en: c.orgEn.trim().slice(0, 200) } : {}),
        },
        ...(descObj ? { description: descObj } : {}),
        ...(highlights.length > 0 ? { highlights } : {}),
        ...(c.photoMediaId && c.photo?.url ? { photoMediaId: c.photoMediaId } : {}),
      });
    }
    return { entries };
  };

  const buildAchievementsPayload = (): {
    entries: Achievement[];
    error?: string;
    requireLang?: AdminLangMode;
  } => {
    if (achievementsDraft.length > 50) {
      return { entries: [], error: 'รายการผลงานและรางวัลต้องไม่เกิน 50 รายการ' };
    }
    const entries: Achievement[] = [];
    for (let i = 0; i < achievementsDraft.length; i++) {
      const a = achievementsDraft[i];
      const idxLabel = `รางวัลที่ ${i + 1}`;
      if (!a.titleTh.trim()) {
        return {
          entries: [],
          error: `${idxLabel}: กรุณากรอกชื่อผลงาน / รางวัล (ภาษาไทย) ก่อนบันทึก`,
          requireLang: 'th',
        };
      }
      if (a.titleTh.trim().length > 300 || a.titleEn.trim().length > 300) {
        return { entries: [], error: `${idxLabel}: ชื่อผลงานต้องไม่เกิน 300 ตัวอักษร` };
      }
      const yearNum = parseInt(a.yearTH.trim(), 10);
      if (!Number.isFinite(yearNum) || yearNum < 2400 || yearNum > 2700) {
        return { entries: [], error: `${idxLabel}: กรุณาระบุปี พ.ศ. ระหว่าง 2400–2700` };
      }
      if (a.noteTh.trim().length > 500 || a.noteEn.trim().length > 500) {
        return { entries: [], error: `${idxLabel}: รายละเอียดเพิ่มเติมต้องไม่เกิน 500 ตัวอักษร` };
      }
      const noteObj = buildL10nOptional(a.noteTh.slice(0, 500), a.noteEn.slice(0, 500));

      entries.push({
        id: a.id || createLocalEntryId('ach'),
        title: {
          th: a.titleTh.trim().slice(0, 300),
          ...(a.titleEn.trim() ? { en: a.titleEn.trim().slice(0, 300) } : {}),
        },
        yearTH: yearNum,
        level: a.level,
        ...(noteObj ? { note: noteObj } : {}),
        ...(a.photoMediaId && a.photo?.url ? { photoMediaId: a.photoMediaId } : {}),
      });
    }
    return { entries };
  };

  const liveExperienceYears = useMemo(() => {
    const parsed: CareerEntry[] = careerDraft
      .map((c) => {
        const fromY = parseInt(c.fromYearTH.trim(), 10);
        const toY = c.toYearTH.trim() ? parseInt(c.toYearTH.trim(), 10) : undefined;
        return {
          id: c.id,
          fromYearTH: Number.isFinite(fromY) ? fromY : 0,
          ...(toY && Number.isFinite(toY) ? { toYearTH: toY } : {}),
          role: { th: c.roleTh },
          organization: { th: c.orgTh },
        };
      })
      .filter((c) => c.fromYearTH >= 2400);
    return computeUniqueCareerYears(parsed);
  }, [careerDraft]);

  const buildPreviewData = (): { person: PersonItem; profile: PersonProfile } => {
    const normalizedPhoto: ImageAsset = {
      url: photo.url,
      alt: name.trim() || 'Advisor',
      ...(photo.width ? { width: photo.width } : {}),
      ...(photo.height ? { height: photo.height } : {}),
    };
    const headlineObj = buildL10nOptional(headlineTh, headlineEn);
    const parsedCareer: CareerEntry[] = careerDraft
      .filter((c) => c.roleTh.trim() || c.orgTh.trim() || c.fromYearTH.trim())
      .map((c) => {
        const fromY = parseInt(c.fromYearTH.trim(), 10) || Number(academicYearTH) || 2569;
        const toY = c.toYearTH.trim() ? parseInt(c.toYearTH.trim(), 10) : undefined;
        const highlights = parseHighlights(c.highlightsTh, c.highlightsEn);
        return {
          id: c.id,
          fromYearTH: fromY,
          ...(toY && Number.isFinite(toY) ? { toYearTH: toY } : {}),
          role: { th: c.roleTh.trim() || '—', ...(c.roleEn.trim() ? { en: c.roleEn.trim() } : {}) },
          organization: {
            th: c.orgTh.trim() || '—',
            ...(c.orgEn.trim() ? { en: c.orgEn.trim() } : {}),
          },
          description: buildL10nOptional(c.descTh, c.descEn),
          ...(highlights.length > 0 ? { highlights } : {}),
          ...(c.photoMediaId && c.photo?.url
            ? { photoMediaId: c.photoMediaId, photo: c.photo }
            : {}),
        };
      });

    const parsedAchievements: Achievement[] = achievementsDraft
      .filter((a) => a.titleTh.trim())
      .map((a) => ({
        id: a.id,
        title: { th: a.titleTh.trim(), ...(a.titleEn.trim() ? { en: a.titleEn.trim() } : {}) },
        yearTH: parseInt(a.yearTH.trim(), 10) || Number(academicYearTH) || 2569,
        level: a.level,
        note: buildL10nOptional(a.noteTh, a.noteEn),
        ...(a.photoMediaId && a.photo?.url
          ? { photoMediaId: a.photoMediaId, photo: a.photo }
          : {}),
      }));

    const sinceNum = sinceYearTH.trim() ? parseInt(sinceYearTH.trim(), 10) : undefined;

    const previewPerson: PersonItem = {
      id: editingItem?.id || 'preview',
      name: name.trim() || 'ชื่อตัวอย่าง (รอระบุ)',
      nameEn: nameEn.trim(),
      role,
      advisorGroup,
      advisorType,
      ...(headlineObj ? { headline: headlineObj } : {}),
      hasProfile: true,
      experienceYears: computeUniqueCareerYears(parsedCareer),
      position: position.trim() || 'ตำแหน่งตัวอย่าง',
      positionEn: positionEn.trim(),
      grade: grade.trim(),
      gradeEn: gradeEn.trim(),
      yearTH: yearTH.trim() || academicYearTH,
      order: Number(order) || 1,
      photo: normalizedPhoto,
      quote: profileQuoteTh.trim(),
      quoteEn: profileQuoteEn.trim(),
    };

    const previewProfile: PersonProfile = {
      personId: previewPerson.id || 'preview',
      bio: buildL10nOptional(bioTh, bioEn),
      quote: buildL10nOptional(profileQuoteTh, profileQuoteEn),
      ...(sinceNum && Number.isFinite(sinceNum) ? { sinceYearTH: sinceNum } : {}),
      ...(galleryPhotosDraft.length > 0
        ? {
            galleryPhotoIds: galleryPhotosDraft.slice(0, MAX_PROFILE_GALLERY_PHOTOS).map((p) => p.mediaId),
            galleryPhotos: galleryPhotosDraft.slice(0, MAX_PROFILE_GALLERY_PHOTOS).map((p) => p.asset),
          }
        : {}),
      career: parsedCareer,
      achievements: parsedAchievements,
      adviseOn: adviseOnDraft,
      skills: skillsDraft,
      contacts: normalizeContactsByConsent(contactsDraft, publishContacts),
      consent: {
        publishProfile,
        publishContacts,
        basis: consentBasis,
        consentedAt: consentedAt || new Date().toISOString(),
      },
      published: profilePublished,
      updatedAt: new Date().toISOString(),
    };

    return { person: previewPerson, profile: previewProfile };
  };

  const performSave = async () => {
    if (profileLoading) {
      setFormError('กำลังโหลดข้อมูลประวัติเดิม กรุณารอสักครู่แล้วกดบันทึกอีกครั้ง');
      return;
    }
    if (uploadingGalleryState || uploadingAchievementPhotoId || uploadingCareerPhotoId) {
      setFormError('กำลังประมวลผลรูปภาพ กรุณารอสักครู่แล้วกดบันทึกอีกครั้ง');
      return;
    }

    if (!yearTH.trim()) {
      setModalTab('basic');
      setFormError('กรุณากรอกปีการศึกษา (พ.ศ.) ในแท็บ "ข้อมูลพื้นฐาน"');
      scrollFormTop();
      return;
    }
    if (!name.trim()) {
      setModalTab('basic');
      setEditLang('th');
      setFormError('กรุณากรอกชื่อ-นามสกุล (ภาษาไทย) ในแท็บ "ข้อมูลพื้นฐาน"');
      scrollFormTop();
      return;
    }
    if (!position.trim()) {
      setModalTab('basic');
      setEditLang('th');
      setFormError('กรุณากรอกตำแหน่ง (ภาษาไทย) ในแท็บ "ข้อมูลพื้นฐาน"');
      scrollFormTop();
      return;
    }

    setFormError(null);

    if (name.trim().length > 200 || nameEn.trim().length > 200) {
      setModalTab('basic');
      setFormError('ชื่อ-นามสกุลต้องไม่เกิน 200 ตัวอักษร');
      return;
    }
    if (position.trim().length > 200 || positionEn.trim().length > 200) {
      setModalTab('basic');
      setFormError('ตำแหน่งต้องไม่เกิน 200 ตัวอักษร');
      return;
    }

    const shouldPersistProfile =
      role === 'advisor' &&
      (profileExists ||
        profileTouched ||
        profilePublished ||
        publishProfile ||
        Boolean(bioTh.trim()) ||
        Boolean(bioEn.trim()) ||
        Boolean(sinceYearTH.trim()) ||
        galleryPhotosDraft.length > 0 ||
        careerDraft.length > 0 ||
        achievementsDraft.length > 0 ||
        adviseOnDraft.length > 0 ||
        skillsDraft.length > 0 ||
        Boolean(evidenceNote.trim()));

    let profilePayload: PersonProfile | null = null;
    let privateConsentPayload: PersonProfileConsentPrivate | null = null;
    let computedYears = editingItem?.experienceYears || 0;

    if (shouldPersistProfile) {
      if (profilePublished && !publishProfile) {
        setModalTab('profile');
        setFormError('กรุณายืนยันความยินยอมในการเผยแพร่ประวัติ (PDPA) ก่อนเปิดเผยแพร่สาธารณะ');
        scrollFormTop();
        return;
      }

      if (bioTh.trim().length > 5000 || bioEn.trim().length > 5000) {
        setModalTab('profile');
        setFormError('ประวัติย่อต้องไม่เกิน 5,000 ตัวอักษร');
        return;
      }

      if (profileQuoteTh.trim().length > 1000 || profileQuoteEn.trim().length > 1000) {
        setModalTab('profile');
        setFormError('คำคม / ปณิธานต้องไม่เกิน 1,000 ตัวอักษร');
        return;
      }

      if (evidenceNote.trim().length > 2000) {
        setModalTab('profile');
        setFormError('บันทึกหลักฐานความยินยอมต้องไม่เกิน 2,000 ตัวอักษร');
        return;
      }

      let parsedSinceYear: number | undefined;
      if (sinceYearTH.trim()) {
        const y = parseInt(sinceYearTH.trim(), 10);
        if (!Number.isFinite(y) || y < 2400 || y > 2700) {
          setModalTab('profile');
          setFormError('ปีที่เริ่มร่วมงาน (พ.ศ.) ต้องอยู่ระหว่าง 2400–2700');
          return;
        }
        parsedSinceYear = y;
      }

      const careerRes = buildCareerPayload();
      if (careerRes.error) {
        setModalTab('profile');
        if (careerRes.requireLang) setEditLang(careerRes.requireLang);
        setFormError(careerRes.error);
        return;
      }

      const achRes = buildAchievementsPayload();
      if (achRes.error) {
        setModalTab('profile');
        if (achRes.requireLang) setEditLang(achRes.requireLang);
        setFormError(achRes.error);
        return;
      }

      if (adviseOnDraft.length > 30) {
        setModalTab('profile');
        setFormError('หัวข้อที่ให้คำปรึกษาได้ต้องไม่เกิน 30 รายการ');
        return;
      }

      if (skillsDraft.length > 30) {
        setModalTab('profile');
        setFormError('ทักษะและความเชี่ยวชาญต้องไม่เกิน 30 รายการ');
        return;
      }

      if (publishContacts) {
        for (const p of CONTACT_PLATFORMS) {
          const val = contactsDraft[p.key]?.trim();
          if (val && !sanitizeSocialContact(p.key, val)) {
            setModalTab('profile');
            setFormError(
              `รูปแบบลิงก์หรือบัญชี ${p.label} ไม่ถูกต้อง กรุณาใส่ชื่อผู้ใช้หรือ URL จากโดเมนที่รองรับ`
            );
            return;
          }
          if (val && val.length > 250) {
            setModalTab('profile');
            setFormError(`ช่องทางติดต่อ ${p.label} ต้องไม่เกิน 250 ตัวอักษร`);
            return;
          }
        }
      }

      computedYears = computeUniqueCareerYears(careerRes.entries);
      const now = new Date().toISOString();
      const idPreview = editingItem?.id || 'pending';

      const bioObj = buildL10nOptional(bioTh.slice(0, 5000), bioEn.slice(0, 5000));
      const quoteObj = buildL10nOptional(
        profileQuoteTh.slice(0, 1000),
        profileQuoteEn.slice(0, 1000)
      );

      const galleryPhotoIds = galleryPhotosDraft
        .slice(0, MAX_PROFILE_GALLERY_PHOTOS)
        .map((p) => p.mediaId);

      profilePayload = {
        personId: idPreview,
        ...(bioObj ? { bio: bioObj } : {}),
        ...(quoteObj ? { quote: quoteObj } : {}),
        ...(parsedSinceYear !== undefined ? { sinceYearTH: parsedSinceYear } : {}),
        ...(galleryPhotoIds.length > 0 ? { galleryPhotoIds } : {}),
        career: careerRes.entries,
        achievements: achRes.entries,
        adviseOn: adviseOnDraft
          .filter((item) => item.th.trim().length > 0)
          .slice(0, 30)
          .map((item) => ({
            th: item.th.trim().slice(0, 150),
            ...(item.en?.trim() ? { en: item.en.trim().slice(0, 150) } : {}),
          })),
        skills: skillsDraft
          .filter((item) => item.th.trim().length > 0)
          .slice(0, 30)
          .map((item) => ({
            th: item.th.trim().slice(0, 150),
            ...(item.en?.trim() ? { en: item.en.trim().slice(0, 150) } : {}),
          })),
        contacts: normalizeContactsByConsent(contactsDraft, publishContacts),
        consent: {
          publishProfile,
          publishContacts,
          basis: consentBasis,
          consentedAt: consentedAt || now,
        },
        published: Boolean(profilePublished && publishProfile),
        updatedAt: now,
      };

      privateConsentPayload = {
        evidenceNote: evidenceNote.trim().slice(0, 2000),
        updatedAt: now,
      };
    }

    const safePhotoW = sanitizePositiveDim(photo.width);
    const safePhotoH = sanitizePositiveDim(photo.height);
    const normalizedPhoto: ImageAsset = {
      url: photo.url || '',
      alt: name.trim(),
      ...(safePhotoW ? { width: safePhotoW } : {}),
      ...(safePhotoH ? { height: safePhotoH } : {}),
    };
    const safeOrder =
      Number.isFinite(Number(order)) && Number(order) >= 1 ? Math.floor(Number(order)) : 1;
    const now = new Date().toISOString();
    const headlineObj = buildL10nOptional(headlineTh.slice(0, 300), headlineEn.slice(0, 300));
    const syncedAdvisorGroup: AdvisorGroup =
      advisorType === 'student'
        ? 'experienced_student'
        : advisorGroup === 'executive'
        ? 'executive'
        : 'teacher';

    const personDoc: PersonItem = {
      name: name.trim().slice(0, 200),
      nameEn: nameEn.trim().slice(0, 200),
      role,
      ...(role === 'advisor'
        ? {
            advisorGroup: syncedAdvisorGroup,
            advisorType,
            hasProfile: Boolean(profilePayload?.published && profilePayload?.consent.publishProfile),
            ...(computedYears > 0 ? { experienceYears: computedYears } : {}),
          }
        : {}),
      ...(headlineObj ? { headline: headlineObj } : {}),
      position: position.trim().slice(0, 200),
      positionEn: positionEn.trim().slice(0, 200),
      grade: grade.trim().slice(0, 50),
      gradeEn: gradeEn.trim().slice(0, 50),
      yearTH: (yearTH.trim() || academicYearTH).slice(0, 10),
      quote: profileQuoteTh.trim().slice(0, 1000),
      quoteEn: profileQuoteEn.trim().slice(0, 1000),
      order: safeOrder,
      photo: normalizedPhoto,
      // Only mirror external HTTP URLs so base64 payloads are never stored twice in Firestore
      photoUrl: normalizedPhoto.url.startsWith('http') ? normalizedPhoto.url : '',
      ...(editingItem?.archived
        ? {
            archived: true,
            ...(editingItem.archivedAt ? { archivedAt: editingItem.archivedAt } : {}),
          }
        : {}),
      createdAt: editingItem?.createdAt || now,
      updatedAt: now,
    };

    if (estimateDocumentUtf8Bytes(personDoc) > 950_000) {
      setModalTab('basic');
      setFormError('ขนาดรูปภาพบุคคลใหญ่เกินกว่าที่ฐานข้อมูลรองรับ กรุณาเลือกรูปใหม่ที่มีขนาดเล็กลง');
      return;
    }

    const id = editingItem?.id || doc(collection(db, 'people')).id;
    const savedItem: PersonItem = { ...personDoc, id };
    const isEditingArchived = Boolean(editingItem?.archived);
    const sameRoleOthers = people
      .filter(
        (p) =>
          p.role === role &&
          Boolean(p.archived) === isEditingArchived &&
          p.id !== id
      )
      .sort((a, b) => (a.order || 999) - (b.order || 999));
    const targetIndex = Math.max(0, Math.min(sameRoleOthers.length, safeOrder - 1));
    sameRoleOthers.splice(targetIndex, 0, savedItem);

    const updatedOrdersMap = new Map<string, number>();
    sameRoleOthers.forEach((p, index) => {
      if (p.id) updatedOrdersMap.set(p.id, index + 1);
    });

    const previousPeople = people;
    const optimisticList = sortPeopleList([
      ...people
        .filter((p) => p.id !== id)
        .map((p) =>
          p.id && updatedOrdersMap.has(p.id)
            ? { ...p, order: updatedOrdersMap.get(p.id)!, updatedAt: now }
            : p
        ),
      { ...savedItem, order: updatedOrdersMap.get(id) || savedItem.order },
    ]);

    setSaving(true);
    setPeople(optimisticList);

    try {
      // Phase 1: Commit core person + profile + consent documents first so parent exists
      const coreBatch = writeBatch(db);
      const finalPersonDoc: PersonItem = {
        ...personDoc,
        order: updatedOrdersMap.get(id) || personDoc.order,
      };
      coreBatch.set(doc(db, 'people', id), finalPersonDoc);

      sameRoleOthers.forEach((p, index) => {
        const expectedOrder = index + 1;
        if (p.id && p.id !== id && p.order !== expectedOrder) {
          coreBatch.update(doc(db, 'people', p.id), {
            order: expectedOrder,
            updatedAt: now,
          });
        }
      });

      if (role === 'advisor' && profilePayload && privateConsentPayload) {
        coreBatch.set(doc(db, 'peopleProfiles', id), {
          ...profilePayload,
          personId: id,
          updatedAt: now,
        });
        coreBatch.set(doc(db, 'peopleProfiles', id, 'private', 'consent'), {
          ...privateConsentPayload,
          updatedAt: now,
        });
      }

      await coreBatch.commit();

      // Phase 2: Diff-only media attachments committed in parallel byte-budgeted batches
      const savedMediaMap = new Map<string, PersonProfileMedia>();
      const buildMediaSig = (m: Omit<PersonProfileMedia, 'id'>): string => {
        const u = m.photo?.url || '';
        return `${u.length}:${u.slice(0, 48)}:${u.slice(-48)}:${m.photo?.alt || ''}:${
          m.order ?? 0
        }:${m.careerId ?? ''}:${m.achievementId ?? ''}`;
      };

      if (role === 'advisor' && profilePayload) {
        const activeMediaIds = new Set<string>();
        const mediaOps: Array<{
          type: 'set' | 'delete';
          mediaId: string;
          payload?: Omit<PersonProfileMedia, 'id'>;
          approxBytes: number;
        }> = [];

        const pushMediaOpIfChanged = (
          mediaId: string,
          payload: Omit<PersonProfileMedia, 'id'>,
          approxBytes: number
        ) => {
          savedMediaMap.set(mediaId, { id: mediaId, ...payload });
          const nextSig = buildMediaSig(payload);
          const prevEntry = editingItem ? loadedMediaSnapshotRef.current.get(mediaId) : undefined;
          if (prevEntry && prevEntry.sig === nextSig) {
            return; // Unchanged photo already stored in Firestore
          }
          mediaOps.push({
            type: 'set',
            mediaId,
            payload,
            approxBytes,
          });
        };

        galleryPhotosDraft.slice(0, MAX_PROFILE_GALLERY_PHOTOS).forEach((p, pIdx) => {
          if (!p.asset?.url) return;
          activeMediaIds.add(p.mediaId);
          const w = sanitizePositiveDim(p.asset.width);
          const h = sanitizePositiveDim(p.asset.height);
          const cleanPhoto: ImageAsset = {
            url: p.asset.url,
            alt: (p.asset.alt || name.trim() || 'ภาพประกอบประวัติ').slice(0, 300),
            ...(w ? { width: w } : {}),
            ...(h ? { height: h } : {}),
          };
          const mediaDocPayload: Omit<PersonProfileMedia, 'id'> = {
            personId: id,
            photo: cleanPhoto,
            order: pIdx,
            updatedAt: now,
          };
          pushMediaOpIfChanged(p.mediaId, mediaDocPayload, cleanPhoto.url.length + 512);
        });

        careerDraft.forEach((careerItem) => {
          if (!careerItem.photoMediaId || !careerItem.photo?.url) return;
          activeMediaIds.add(careerItem.photoMediaId);
          const w = sanitizePositiveDim(careerItem.photo.width);
          const h = sanitizePositiveDim(careerItem.photo.height);
          const cleanPhoto: ImageAsset = {
            url: careerItem.photo.url,
            alt: (
              careerItem.photo.alt ||
              careerItem.roleTh.trim() ||
              name.trim() ||
              'ภาพประกอบเส้นทางการทำงาน'
            ).slice(0, 300),
            ...(w ? { width: w } : {}),
            ...(h ? { height: h } : {}),
          };
          const mediaDocPayload: Omit<PersonProfileMedia, 'id'> = {
            personId: id,
            careerId: careerItem.id,
            photo: cleanPhoto,
            order: 0,
            updatedAt: now,
          };
          pushMediaOpIfChanged(
            careerItem.photoMediaId,
            mediaDocPayload,
            cleanPhoto.url.length + 512
          );
        });

        achievementsDraft.forEach((ach) => {
          if (!ach.photoMediaId || !ach.photo?.url) return;
          activeMediaIds.add(ach.photoMediaId);
          const w = sanitizePositiveDim(ach.photo.width);
          const h = sanitizePositiveDim(ach.photo.height);
          const cleanPhoto: ImageAsset = {
            url: ach.photo.url,
            alt: (
              ach.photo.alt ||
              ach.titleTh.trim() ||
              name.trim() ||
              'ภาพประกอบรางวัล'
            ).slice(0, 300),
            ...(w ? { width: w } : {}),
            ...(h ? { height: h } : {}),
          };
          const mediaDocPayload: Omit<PersonProfileMedia, 'id'> = {
            personId: id,
            achievementId: ach.id,
            photo: cleanPhoto,
            order: 0,
            updatedAt: now,
          };
          pushMediaOpIfChanged(ach.photoMediaId, mediaDocPayload, cleanPhoto.url.length + 512);
        });

        for (const oldMediaId of loadedMediaIdsRef.current) {
          if (!activeMediaIds.has(oldMediaId)) {
            mediaOps.push({
              type: 'delete',
              mediaId: oldMediaId,
              approxBytes: 128,
            });
          }
        }

        if (mediaOps.length > 0) {
          const MAX_MEDIA_BATCH_OPS = 6;
          const MAX_MEDIA_BATCH_BYTES = 1_500_000;
          const commitPromises: Array<Promise<void>> = [];
          let mediaBatch = writeBatch(db);
          let opsInBatch = 0;
          let bytesInBatch = 0;

          for (const op of mediaOps) {
            if (
              opsInBatch >= MAX_MEDIA_BATCH_OPS ||
              (opsInBatch > 0 && bytesInBatch + op.approxBytes > MAX_MEDIA_BATCH_BYTES)
            ) {
              commitPromises.push(mediaBatch.commit());
              mediaBatch = writeBatch(db);
              opsInBatch = 0;
              bytesInBatch = 0;
            }

            const ref = doc(db, 'peopleProfiles', id, 'media', op.mediaId);
            if (op.type === 'set' && op.payload) {
              mediaBatch.set(ref, op.payload);
            } else {
              mediaBatch.delete(ref);
            }
            opsInBatch += 1;
            bytesInBatch += op.approxBytes;
          }

          if (opsInBatch > 0) {
            commitPromises.push(mediaBatch.commit());
          }

          await Promise.all(commitPromises);
        }
      }

      // Clear saved local draft once committed to Firestore
      const savedDraftKey = getPersonDraftKey(editingItem?.id);
      void deleteDraft(savedDraftKey);
      setDraftTimestamps((prev) => {
        if (!(savedDraftKey in prev)) return prev;
        const next = { ...prev };
        delete next[savedDraftKey];
        return next;
      });
      setDraftDirty(false);
      setRestoredDraftAt(null);

      // Update public & admin caches immediately without re-downloading entire collection
      replaceCachedPeopleList(optimisticList);
      if (role === 'advisor' && profilePayload) {
        const finalProfileDoc: PersonProfile = {
          ...profilePayload,
          personId: id,
          updatedAt: now,
        };
        adminProfileCacheRef.current.set(id, {
          profile: finalProfileDoc,
          evidenceNote: privateConsentPayload?.evidenceNote || '',
          mediaMap: savedMediaMap,
          fetchedAt: Date.now(),
        });

        const hydratedGallery = galleryPhotosDraft
          .slice(0, MAX_PROFILE_GALLERY_PHOTOS)
          .map((g) => g.asset)
          .filter((img): img is ImageAsset => Boolean(img?.url));
        const hydratedCareer = finalProfileDoc.career.map((entry) => {
          const m = entry.photoMediaId ? savedMediaMap.get(entry.photoMediaId) : undefined;
          return m?.photo?.url ? { ...entry, photo: m.photo } : entry;
        });
        const hydratedAchievements = finalProfileDoc.achievements.map((ach) => {
          const m = ach.photoMediaId ? savedMediaMap.get(ach.photoMediaId) : undefined;
          return m?.photo?.url ? { ...ach, photo: m.photo } : ach;
        });
        patchCachedPersonProfile(id, {
          ...finalProfileDoc,
          ...(hydratedGallery.length > 0 ? { galleryPhotos: hydratedGallery } : {}),
          career: hydratedCareer,
          achievements: hydratedAchievements,
        });
      } else {
        invalidatePublicDataCache('peopleProfiles', id);
      }

      setIsModalOpen(false);
      setSuccessModalTitle(
        editingItem ? 'อัปเดตข้อมูลบุคลากรเรียบร้อยแล้ว' : 'เพิ่มข้อมูลบุคลากรเรียบร้อยแล้ว'
      );
    } catch (err) {
      console.error('Save person failed:', err);
      setPeople(previousPeople);
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code.toLowerCase()
          : '';
      const rawMsg = err instanceof Error ? err.message.toLowerCase() : '';

      if (code === 'permission-denied' || rawMsg.includes('permission')) {
        setFormError(
          'ไม่มีสิทธิ์บันทึก หรือข้อมูลบางช่องไม่ตรงเงื่อนไขความปลอดภัย (กรุณาตรวจสอบแท็บพื้นฐานและ PDPA หรือเข้าสู่ระบบผู้ดูแลใหม่)'
        );
      } else if (
        rawMsg.includes('exceeds the maximum allowed size') ||
        code === 'resource-exhausted' ||
        rawMsg.includes('resource-exhausted')
      ) {
        setFormError(
          'ข้อมูลหรือรูปภาพมีขนาดใหญ่เกินขีดจำกัด กรุณาลดจำนวนหรือเลือกอัปโหลดรูปใหม่อีกครั้ง'
        );
      } else if (
        code === 'unavailable' ||
        rawMsg.includes('offline') ||
        rawMsg.includes('network')
      ) {
        setFormError(
          'การเชื่อมต่อเซิร์ฟเวอร์ขาดช่วงชั่วคราว ความคืบหน้าของคุณถูกบันทึกไว้ในเครื่องแล้ว กรุณากดบันทึกอีกครั้ง'
        );
      } else {
        setFormError(
          'ไม่สามารถบันทึกข้อมูลได้ กรุณาตรวจสอบข้อมูลที่กรอกหรือลองกดบันทึกอีกครั้ง (ความคืบหน้าถูกเซฟไว้ในเครื่องแล้ว)'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void performSave();
  };

  const performDelete = async (id: string) => {
    setSaving(true);
    const previousPeople = people;
    setPeople((prev) => prev.filter((p) => p.id !== id));
    try {
      let mediaIds: string[] = [];
      try {
        const mediaSnap = await getDocs(collection(db, 'peopleProfiles', id, 'media'));
        mediaIds = mediaSnap.docs.map((d) => d.id);
      } catch {
        // Ignore if no media subcollection exists
      }

      const BATCH_LIMIT = 400;
      let batch = writeBatch(db);
      let opCount = 0;

      for (const mId of mediaIds) {
        if (opCount >= BATCH_LIMIT) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
        batch.delete(doc(db, 'peopleProfiles', id, 'media', mId));
        opCount += 1;
      }

      if (opCount >= BATCH_LIMIT - 3) {
        await batch.commit();
        batch = writeBatch(db);
      }

      batch.delete(doc(db, 'people', id));
      batch.delete(doc(db, 'peopleProfiles', id));
      batch.delete(doc(db, 'peopleProfiles', id, 'private', 'consent'));
      await batch.commit();
      adminProfileCacheRef.current.delete(id);
      const nextAfterDelete = previousPeople.filter((p) => p.id !== id);
      replaceCachedPeopleList(nextAfterDelete);
      invalidatePublicDataCache('peopleProfiles', id);
      setDeleteTarget(null);
      setSuccessModalTitle('ลบข้อมูลบุคลากรเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete person failed:', err);
      setPeople(previousPeople);
      setLoadError('ไม่สามารถลบข้อมูลได้ กรุณาตรวจสอบสิทธิ์ผู้ดูแลแล้วลองใหม่');
    } finally {
      setSaving(false);
    }
  };

  const oversizedPeople = people.filter((p) => p.id && isOversizedPersonPhoto(p));

  const handleOptimizeOversizedPeople = async () => {
    if (optimizingImages || oversizedPeople.length === 0) return;
    setOptimizingImages(true);
    let updatedCount = 0;
    const now = new Date().toISOString();
    const optimizedMap = new Map<string, { photo: ImageAsset; photoUrl: string }>();

    try {
      for (const person of oversizedPeople) {
        if (!person.id) continue;
        const srcUrl = person.photo?.url || person.photoUrl || '';
        if (!srcUrl) continue;

        let nextAsset: ImageAsset = {
          url: srcUrl,
          alt: person.name,
        };
        if (srcUrl.startsWith('data:image/')) {
          nextAsset = await recompressDataUrl(srcUrl, {
            maxDimension: 1080,
            maxSizeMB: 0.28,
            alt: person.name,
          });
        }

        const nextUrl = nextAsset.url.startsWith('http') ? nextAsset.url : '';
        await updateDoc(doc(db, 'people', person.id), {
          photo: nextAsset,
          photoUrl: nextUrl,
          updatedAt: now,
        });
        optimizedMap.set(person.id, { photo: nextAsset, photoUrl: nextUrl });
        updatedCount += 1;
      }

      const nextList = people.map((p) =>
        p.id && optimizedMap.has(p.id)
          ? { ...p, ...optimizedMap.get(p.id)!, updatedAt: now }
          : p
      );
      setPeople(nextList);
      replaceCachedPeopleList(nextList);
      if (updatedCount > 0) {
        setSuccessModalTitle(`บีบอัดรูปภาพบุคลากร ${updatedCount} รายการเรียบร้อยแล้ว`);
      }
    } catch (err) {
      console.error('Optimize people photos failed:', err);
      setLoadError('บีบอัดรูปภาพบางรายการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setOptimizingImages(false);
    }
  };

  const handleDelete = (id: string, personName: string) => {
    setDeleteTarget({ id, name: personName });
  };

  const canSelectTab = selectedTab === 'board' || selectedTab === 'advisor';

  const activeBoardCount = useMemo(
    () => people.filter((p) => !p.archived && p.role === 'board').length,
    [people]
  );
  const activeAdvisorCount = useMemo(
    () => people.filter((p) => !p.archived && p.role === 'advisor').length,
    [people]
  );
  const activePresidentCount = useMemo(
    () => people.filter((p) => !p.archived && p.role === 'president').length,
    [people]
  );

  const archivedPeopleAll = useMemo(() => {
    return people
      .filter((p) => Boolean(p.archived))
      .sort((a, b) => {
        const yearDiff = (b.yearTH || '').localeCompare(a.yearTH || '');
        if (yearDiff !== 0) return yearDiff;
        const archDiff = (b.archivedAt || '').localeCompare(a.archivedAt || '');
        if (archDiff !== 0) return archDiff;
        return (a.order || 999) - (b.order || 999);
      });
  }, [people]);

  const archiveAvailableYears = useMemo(() => {
    const years = new Set<string>();
    archivedPeopleAll.forEach((p) => {
      if (p.yearTH) years.add(p.yearTH);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [archivedPeopleAll]);

  const filteredPeople = useMemo(() => {
    if (selectedTab === 'archive') {
      return archivedPeopleAll.filter((p) => {
        if (archiveRoleFilter !== 'all' && p.role !== archiveRoleFilter) return false;
        if (archiveYearFilter !== 'all' && p.yearTH !== archiveYearFilter) return false;
        return true;
      });
    }
    return people.filter((p) => !p.archived && p.role === selectedTab);
  }, [people, selectedTab, archivedPeopleAll, archiveRoleFilter, archiveYearFilter]);

  const selectableVisibleIds = useMemo(
    () =>
      canSelectTab
        ? filteredPeople.map((p) => p.id).filter((id): id is string => Boolean(id))
        : [],
    [canSelectTab, filteredPeople]
  );

  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.includes(id));

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  };

  const handleRowPointerDown = (
    e: React.PointerEvent<HTMLTableRowElement>,
    personId?: string
  ) => {
    if (!canSelectTab || !personId || archivingProgress) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, select, textarea, label')) return;

    clearLongPressTimer();
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      justLongPressedIdRef.current = personId;
      setSelectionMode(true);
      setOrderDrafts({});
      setSelectedIds((prev) => (prev.includes(personId) ? prev : [...prev, personId]));
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore vibrate failure on unsupported browsers
        }
      }
    }, 450);
  };

  const handleRowPointerMove = (e: React.PointerEvent<HTMLTableRowElement>) => {
    if (!pointerStartRef.current || longPressTimerRef.current === null) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > 8 || dy > 8) {
      clearLongPressTimer();
    }
  };

  const togglePersonSelection = (personId: string) => {
    setSelectedIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  };

  const handleRowClick = (
    e: React.MouseEvent<HTMLTableRowElement>,
    personId?: string
  ) => {
    if (!canSelectTab || !personId || archivingProgress) return;
    if (justLongPressedIdRef.current === personId) {
      justLongPressedIdRef.current = null;
      return;
    }
    if (!selectionMode) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, select, textarea, label')) return;
    togglePersonSelection(personId);
  };

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !selectableVisibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectableVisibleIds])));
    }
  };

  const handleExitSelectionMode = () => {
    clearLongPressTimer();
    setSelectionMode(false);
    setSelectedIds([]);
  };

  const handleArchiveSelected = async () => {
    if (archivingProgress || selectedIds.length === 0) return;
    const targets = people.filter(
      (p) => p.id && selectedIds.includes(p.id) && !p.archived
    );
    if (targets.length === 0) return;

    setLoadError(null);
    setArchivingProgress({ current: 0, total: targets.length });
    const now = new Date().toISOString();

    try {
      const BATCH_LIMIT = 400;
      let batch = writeBatch(db);
      let opCount = 0;

      const flushBatch = async () => {
        if (opCount >= BATCH_LIMIT) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      };

      const archivedAdvisorIds: string[] = [];
      const archivedUpdates = new Map<string, { photo: ImageAsset; photoUrl: string }>();

      for (let i = 0; i < targets.length; i++) {
        const person = targets[i];
        if (!person.id) continue;
        setArchivingProgress({ current: i + 1, total: targets.length });

        const srcUrl = person.photo?.url || person.photoUrl || '';
        let compressedPhoto: ImageAsset = {
          url: srcUrl,
          alt: person.photo?.alt || person.name,
          ...(typeof person.photo?.width === 'number' ? { width: person.photo.width } : {}),
          ...(typeof person.photo?.height === 'number' ? { height: person.photo.height } : {}),
        };

        if (srcUrl.startsWith('data:image/')) {
          try {
            compressedPhoto = await recompressDataUrl(srcUrl, {
              maxDimension: 600,
              maxSizeMB: 0.08,
              alt: person.name,
            });
          } catch (compressErr) {
            console.warn('Could not recompress portrait during archive:', compressErr);
          }
        }

        const nextArchivedPhotoUrl = compressedPhoto.url.startsWith('http')
          ? compressedPhoto.url
          : '';
        archivedUpdates.set(person.id, {
          photo: compressedPhoto,
          photoUrl: nextArchivedPhotoUrl,
        });

        await flushBatch();
        batch.update(doc(db, 'people', person.id), {
          archived: true,
          archivedAt: now,
          photo: compressedPhoto,
          photoUrl: nextArchivedPhotoUrl,
          updatedAt: now,
        });
        opCount += 1;

        if (person.role === 'advisor') {
          archivedAdvisorIds.push(person.id);
          try {
            const mediaSnap = await getDocs(
              collection(db, 'peopleProfiles', person.id, 'media')
            );
            for (const mediaDoc of mediaSnap.docs) {
              const mData = mediaDoc.data() as PersonProfileMedia;
              const mUrl = mData.photo?.url || '';
              if (mUrl.startsWith('data:image/')) {
                try {
                  const compressedMedia = await recompressDataUrl(mUrl, {
                    maxDimension: 720,
                    maxSizeMB: 0.1,
                    alt: mData.photo?.alt || person.name,
                  });
                  const cleanMedia: Omit<PersonProfileMedia, 'id'> = {
                    personId: mData.personId || person.id,
                    ...(mData.achievementId ? { achievementId: mData.achievementId } : {}),
                    ...(mData.careerId ? { careerId: mData.careerId } : {}),
                    photo: {
                      url: compressedMedia.url,
                      alt: (mData.photo?.alt || person.name || 'ภาพประกอบประวัติ').slice(0, 300),
                      ...(typeof compressedMedia.width === 'number'
                        ? { width: compressedMedia.width }
                        : {}),
                      ...(typeof compressedMedia.height === 'number'
                        ? { height: compressedMedia.height }
                        : {}),
                    },
                    order: typeof mData.order === 'number' ? mData.order : 0,
                    updatedAt: now,
                  };
                  await flushBatch();
                  batch.set(
                    doc(db, 'peopleProfiles', person.id, 'media', mediaDoc.id),
                    cleanMedia
                  );
                  opCount += 1;
                } catch (mediaCompressErr) {
                  console.warn('Could not recompress advisor gallery photo:', mediaCompressErr);
                }
              }
            }
          } catch (mediaFetchErr) {
            console.warn('Could not fetch advisor media for archive compression:', mediaFetchErr);
          }
        }
      }

      if (opCount > 0) {
        await batch.commit();
      }

      const nextArchivedPeople = sortPeopleList(
        people.map((p) =>
          p.id && archivedUpdates.has(p.id)
            ? { ...p, ...archivedUpdates.get(p.id)!, archived: true, archivedAt: now, updatedAt: now }
            : p
        )
      );
      setPeople(nextArchivedPeople);
      replaceCachedPeopleList(nextArchivedPeople);
      archivedAdvisorIds.forEach((advId) => {
        adminProfileCacheRef.current.delete(advId);
        invalidatePublicDataCache('peopleProfiles', advId);
      });

      handleExitSelectionMode();
      setOrderDrafts({});
      setSuccessModalTitle(
        `จัดเก็บ ${targets.length} รายชื่อลงทำเนียบบุคลากร พร้อมบีบอัดรูปภาพเรียบร้อยแล้ว`
      );
    } catch (err) {
      console.error('Archive selected personnel failed:', err);
      setLoadError('ไม่สามารถจัดเก็บข้อมูลลงคลังได้ กรุณาตรวจสอบสิทธิ์ผู้ดูแลแล้วลองใหม่');
    } finally {
      setArchivingProgress(null);
    }
  };

  const handleRestorePerson = async (item: PersonItem) => {
    if (!item.id || restoringId) return;
    setRestoringId(item.id);
    setLoadError(null);
    const now = new Date().toISOString();
    const nextOrder = people.filter((p) => !p.archived && p.role === item.role).length + 1;

    try {
      await updateDoc(doc(db, 'people', item.id), {
        archived: false,
        archivedAt: '',
        order: nextOrder,
        updatedAt: now,
      });
      const nextList = sortPeopleList(
        people.map((p) =>
          p.id === item.id
            ? { ...p, archived: false, archivedAt: '', order: nextOrder, updatedAt: now }
            : p
        )
      );
      setPeople(nextList);
      replaceCachedPeopleList(nextList);
      if (item.role === 'advisor') {
        adminProfileCacheRef.current.delete(item.id);
        invalidatePublicDataCache('peopleProfiles', item.id);
      }
      setSuccessModalTitle(`กู้คืน ${item.name} กลับสู่รายชื่อปัจจุบันเรียบร้อยแล้ว`);
    } catch (err) {
      console.error('Restore person failed:', err);
      setLoadError('ไม่สามารถกู้คืนข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setRestoringId(null);
    }
  };

  const persistReorderedList = async (reorderedRoleList: PersonItem[]) => {
    const now = new Date().toISOString();
    const updatedRoleList = reorderedRoleList.map((item, index) => ({
      ...item,
      order: index + 1,
      updatedAt: now,
    }));

    const orderMap = new Map<string, PersonItem>();
    updatedRoleList.forEach((item) => {
      if (item.id) orderMap.set(item.id, item);
    });

    const previousPeople = people;
    const nextAll = people
      .map((item) => (item.id && orderMap.has(item.id) ? orderMap.get(item.id)! : item))
      .sort((a, b) => (a.order || 999) - (b.order || 999));
    setPeople(nextAll);

    setReordering(true);
    try {
      const batch = writeBatch(db);
      updatedRoleList.forEach((item) => {
        if (item.id) {
          batch.update(doc(db, 'people', item.id), {
            order: item.order,
            updatedAt: now,
          });
        }
      });
      await batch.commit();
      invalidatePublicDataCache('people');
      setOrderDrafts({});
    } catch (err) {
      console.error('Reorder people failed:', err);
      setPeople(previousPeople);
    } finally {
      setReordering(false);
    }
  };

  const computeReorderedList = (
    currentList: PersonItem[],
    drafts: Record<string, string>
  ): { nextList: PersonItem[]; changedCount: number; hasInvalidDraft: boolean } => {
    const unchanged: PersonItem[] = [];
    const changed: { item: PersonItem; targetOrder: number; originalIndex: number }[] = [];
    let hasInvalidDraft = false;

    currentList.forEach((item, index) => {
      const currentOrder = item.order || index + 1;
      const raw = item.id ? drafts[item.id] : undefined;
      if (raw === undefined) {
        unchanged.push(item);
        return;
      }
      if (raw.trim() === '') {
        hasInvalidDraft = true;
        unchanged.push(item);
        return;
      }
      const parsed = Math.floor(Number(raw));
      if (!Number.isFinite(parsed) || parsed < 1) {
        hasInvalidDraft = true;
        unchanged.push(item);
        return;
      }
      const clampedTarget = Math.max(1, Math.min(currentList.length, parsed));
      if (clampedTarget === currentOrder) {
        unchanged.push(item);
        return;
      }
      changed.push({ item, targetOrder: clampedTarget, originalIndex: index });
    });

    if (changed.length === 0) {
      return { nextList: currentList, changedCount: 0, hasInvalidDraft };
    }

    changed.sort((a, b) => a.targetOrder - b.targetOrder || a.originalIndex - b.originalIndex);
    const nextList = [...unchanged];
    changed.forEach(({ item, targetOrder }) => {
      const insertIdx = Math.max(0, Math.min(nextList.length, targetOrder - 1));
      nextList.splice(insertIdx, 0, item);
    });

    return { nextList, changedCount: changed.length, hasInvalidDraft };
  };

  const orderRecompute = computeReorderedList(filteredPeople, orderDrafts);
  const hasOrderDrafts = Object.keys(orderDrafts).length > 0;

  const handleCancelOrderDrafts = (targetId?: string) => {
    if (!targetId) {
      setOrderDrafts({});
      return;
    }
    setOrderDrafts((prev) => {
      if (!(targetId in prev)) return prev;
      const next = { ...prev };
      delete next[targetId];
      return next;
    });
  };

  const handleConfirmOrderDrafts = () => {
    if (reordering || orderRecompute.changedCount === 0) return;
    void persistReorderedList(orderRecompute.nextList);
  };

  // Career helpers
  const handleAddCareerEntry = () => {
    if (careerDraft.length >= 40) return;
    setProfileTouched(true);
    markFormDirty();
    setCareerDraft((prev) => [
      {
        id: createLocalEntryId('career'),
        fromYearTH: yearTH.trim() || academicYearTH,
        toYearTH: '',
        roleTh: '',
        roleEn: '',
        orgTh: '',
        orgEn: '',
        descTh: '',
        descEn: '',
        highlightsTh: '',
        highlightsEn: '',
      },
      ...prev,
    ]);
  };

  const handleUpdateCareerField = (
    idx: number,
    field: keyof CareerFormItem,
    val: string
  ) => {
    setProfileTouched(true);
    markFormDirty();
    setCareerDraft((prev) =>
      prev.map((entry, i) => (i === idx ? { ...entry, [field]: val } : entry))
    );
  };

  const handleMoveCareer = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= careerDraft.length) return;
    setProfileTouched(true);
    markFormDirty();
    setCareerDraft((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleRemoveCareer = (idx: number) => {
    const removedId = careerDraft[idx]?.id;
    setProfileTouched(true);
    markFormDirty();
    setCareerDraft((prev) => prev.filter((_, i) => i !== idx));
    if (removedId) {
      setCareerPhotoError((prev) => {
        if (!(removedId in prev)) return prev;
        const next = { ...prev };
        delete next[removedId];
        return next;
      });
    }
  };

  const handleSetCareerPhoto = async (careerIdx: number, fileList: FileList | null) => {
    const file = fileList?.[0];
    const targetCareer = careerDraft[careerIdx];
    if (!file || !targetCareer) return;

    const careerId = targetCareer.id;
    setCareerPhotoError((prev) => {
      if (!(careerId in prev)) return prev;
      const next = { ...prev };
      delete next[careerId];
      return next;
    });
    setUploadingCareerPhotoId(careerId);

    try {
      const asset = await uploadImage(file, {
        folder: 'career_photos',
        maxDimension: 1200,
        maxSizeMB: 0.22,
        alt: (
          targetCareer.roleTh.trim() ||
          name.trim() ||
          'ภาพประกอบเส้นทางการทำงาน'
        ).slice(0, 200),
      });
      const mediaId = targetCareer.photoMediaId || createLocalEntryId('careermedia');
      setProfileTouched(true);
      markFormDirty();
      setCareerDraft((prev) =>
        prev.map((item) =>
          item.id === careerId ? { ...item, photoMediaId: mediaId, photo: asset } : item
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองเลือกไฟล์ JPG, PNG หรือ WebP';
      setCareerPhotoError((prev) => ({ ...prev, [careerId]: msg }));
    } finally {
      setUploadingCareerPhotoId((curr) => (curr === careerId ? null : curr));
    }
  };

  const handleRemoveCareerPhoto = (careerIdx: number) => {
    const targetCareer = careerDraft[careerIdx];
    if (!targetCareer) return;
    setProfileTouched(true);
    markFormDirty();
    setCareerDraft((prev) =>
      prev.map((item, i) =>
        i === careerIdx ? { ...item, photoMediaId: undefined, photo: undefined } : item
      )
    );
    setCareerPhotoError((prev) => {
      if (!(targetCareer.id in prev)) return prev;
      const next = { ...prev };
      delete next[targetCareer.id];
      return next;
    });
  };

  // Profile gallery helpers (up to 8 photos below About/Bio)
  const handleAddGalleryPhotos = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_PROFILE_GALLERY_PHOTOS - galleryPhotosDraft.length;
    if (remaining <= 0) {
      setGalleryPhotoError(`เพิ่มรูปภาพได้สูงสุด ${MAX_PROFILE_GALLERY_PHOTOS} รูป`);
      return;
    }

    const allFiles = Array.from(fileList);
    const filesToProcess = allFiles.slice(0, remaining);
    const truncatedNotice =
      allFiles.length > remaining
        ? `เพิ่มรูปได้สูงสุด ${MAX_PROFILE_GALLERY_PHOTOS} รูป (นำเข้า ${remaining} รูปแรกให้แล้ว)`
        : null;

    setGalleryPhotoError(truncatedNotice);
    setUploadingGalleryState({ current: 0, total: filesToProcess.length });
    const addedPhotos: ProfileGalleryPhotoItem[] = [];
    const altBase = (name.trim() || 'ภาพประกอบประวัติ').slice(0, 200);

    try {
      for (let i = 0; i < filesToProcess.length; i++) {
        setUploadingGalleryState({ current: i + 1, total: filesToProcess.length });
        const file = filesToProcess[i];
        const asset = await uploadImage(file, {
          folder: 'profile_gallery_photos',
          maxDimension: 1200,
          maxSizeMB: 0.22,
          alt: altBase,
        });
        addedPhotos.push({
          mediaId: createLocalEntryId('media'),
          asset,
        });
      }

      if (addedPhotos.length > 0) {
        setProfileTouched(true);
        markFormDirty();
        setGalleryPhotosDraft((prev) =>
          [...prev, ...addedPhotos].slice(0, MAX_PROFILE_GALLERY_PHOTOS)
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองเลือกไฟล์ JPG, PNG หรือ WebP';
      setGalleryPhotoError(msg);
    } finally {
      setUploadingGalleryState(null);
    }
  };

  const handleMoveGalleryPhoto = (photoIdx: number, dir: -1 | 1) => {
    const nextIdx = photoIdx + dir;
    if (nextIdx < 0 || nextIdx >= galleryPhotosDraft.length) return;
    setProfileTouched(true);
    markFormDirty();
    setGalleryPhotosDraft((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(photoIdx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleRemoveGalleryPhoto = (photoIdx: number) => {
    setProfileTouched(true);
    markFormDirty();
    setGalleryPhotoError(null);
    setGalleryPhotosDraft((prev) => prev.filter((_, i) => i !== photoIdx));
  };

  // Achievement helpers
  const handleAddAchievement = () => {
    if (achievementsDraft.length >= 50) return;
    setProfileTouched(true);
    markFormDirty();
    setAchievementsDraft((prev) => [
      {
        id: createLocalEntryId('ach'),
        titleTh: '',
        titleEn: '',
        yearTH: yearTH.trim() || academicYearTH,
        level: 'school',
        noteTh: '',
        noteEn: '',
      },
      ...prev,
    ]);
  };

  const handleUpdateAchievementField = (
    idx: number,
    field: keyof AchievementFormItem,
    val: string
  ) => {
    setProfileTouched(true);
    markFormDirty();
    setAchievementsDraft((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item))
    );
  };

  const handleRemoveAchievement = (idx: number) => {
    const removedId = achievementsDraft[idx]?.id;
    setProfileTouched(true);
    markFormDirty();
    setAchievementsDraft((prev) => prev.filter((_, i) => i !== idx));
    if (removedId) {
      setAchievementPhotoError((prev) => {
        if (!(removedId in prev)) return prev;
        const next = { ...prev };
        delete next[removedId];
        return next;
      });
    }
  };

  const handleSetAchievementPhoto = async (achIdx: number, fileList: FileList | null) => {
    const file = fileList?.[0];
    const targetAch = achievementsDraft[achIdx];
    if (!file || !targetAch) return;

    const achId = targetAch.id;
    setAchievementPhotoError((prev) => {
      if (!(achId in prev)) return prev;
      const next = { ...prev };
      delete next[achId];
      return next;
    });
    setUploadingAchievementPhotoId(achId);

    try {
      const asset = await uploadImage(file, {
        folder: 'achievement_photos',
        maxDimension: 1200,
        maxSizeMB: 0.22,
        alt: (targetAch.titleTh.trim() || name.trim() || 'ภาพประกอบรางวัล').slice(0, 200),
      });
      const mediaId = targetAch.photoMediaId || createLocalEntryId('achmedia');
      setProfileTouched(true);
      markFormDirty();
      setAchievementsDraft((prev) =>
        prev.map((item) =>
          item.id === achId ? { ...item, photoMediaId: mediaId, photo: asset } : item
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองเลือกไฟล์ JPG, PNG หรือ WebP';
      setAchievementPhotoError((prev) => ({ ...prev, [achId]: msg }));
    } finally {
      setUploadingAchievementPhotoId((curr) => (curr === achId ? null : curr));
    }
  };

  const handleRemoveAchievementPhoto = (achIdx: number) => {
    const targetAch = achievementsDraft[achIdx];
    if (!targetAch) return;
    setProfileTouched(true);
    markFormDirty();
    setAchievementsDraft((prev) =>
      prev.map((item, i) =>
        i === achIdx ? { ...item, photoMediaId: undefined, photo: undefined } : item
      )
    );
    setAchievementPhotoError((prev) => {
      if (!(targetAch.id in prev)) return prev;
      const next = { ...prev };
      delete next[targetAch.id];
      return next;
    });
  };

  // Tag helpers
  const handleAddTag = (target: 'adviseOn' | 'skills') => {
    if (target === 'adviseOn') {
      const th = newAdviseTh.trim().slice(0, 150);
      if (!th || adviseOnDraft.length >= 30) return;
      const en = newAdviseEn.trim().slice(0, 150);
      setProfileTouched(true);
      markFormDirty();
      setAdviseOnDraft((prev) => [...prev, { th, ...(en ? { en } : {}) }]);
      setNewAdviseTh('');
      setNewAdviseEn('');
    } else {
      const th = newSkillTh.trim().slice(0, 150);
      if (!th || skillsDraft.length >= 30) return;
      const en = newSkillEn.trim().slice(0, 150);
      setProfileTouched(true);
      markFormDirty();
      setSkillsDraft((prev) => [...prev, { th, ...(en ? { en } : {}) }]);
      setNewSkillTh('');
      setNewSkillEn('');
    }
  };

  const handleRemoveTag = (target: 'adviseOn' | 'skills', idx: number) => {
    setProfileTouched(true);
    markFormDirty();
    if (target === 'adviseOn') {
      setAdviseOnDraft((prev) => prev.filter((_, i) => i !== idx));
    } else {
      setSkillsDraft((prev) => prev.filter((_, i) => i !== idx));
    }
  };

  const previewData = showProfilePreview ? buildPreviewData() : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            จัดการบุคลากรและทำเนียบ
          </h1>
          <p className="text-xs text-text-muted">
            คณะกรรมการองค์การนักเรียน คณะกรรมการที่ปรึกษา และทำเนียบนายกองค์การนักเรียน
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors shadow-sm self-start sm:self-auto"
        >
          <span>+ เพิ่มข้อมูลบุคคล</span>
          {Boolean(draftTimestamps[getPersonDraftKey(null)]) && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-sm bg-gold text-anchor-bg font-semibold">
              มีแบบร่าง
            </span>
          )}
        </button>
      </div>

      {/* Role Tabs */}
      <div className="flex flex-wrap items-center gap-4 sm:gap-6 border-b border-gold-border/15 text-xs font-medium pb-2">
        {(
          [
            { id: 'board', label: 'คณะกรรมการองค์การนักเรียน', count: activeBoardCount },
            { id: 'advisor', label: 'คณะกรรมการที่ปรึกษา', count: activeAdvisorCount },
            { id: 'president', label: 'ทำเนียบนายกองค์การนักเรียน', count: activePresidentCount },
            { id: 'archive', label: 'ทำเนียบบุคลากร (คลัง)', count: archivedPeopleAll.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSelectedTab(tab.id);
              setOrderDrafts({});
              handleExitSelectionMode();
            }}
            className={`pb-2 whitespace-nowrap transition-colors relative inline-flex items-center gap-1.5 cursor-pointer ${
              selectedTab === tab.id
                ? 'text-accent font-semibold'
                : 'text-text-muted hover:text-heading'
            }`}
          >
            {tab.id === 'archive' && <Archive size={14} weight="light" />}
            <span>{tab.label}</span>
            {tab.count > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-sm tabular-numbers ${
                  selectedTab === tab.id
                    ? 'bg-brand-soft text-accent'
                    : 'bg-surface border border-gold-border/20 text-text-muted'
                }`}
              >
                {tab.count}
              </span>
            )}
            {selectedTab === tab.id && (
              <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />
            )}
          </button>
        ))}
      </div>

      {/* Contextual optimizer notice when legacy oversized/duplicated base64 photos exist */}
      {oversizedPeople.length > 0 && (
        <div className="p-3.5 bg-warning-bg border border-warning/35 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-heading">
            <span className="font-semibold">
              พบรูปภาพขนาดใหญ่หรือซ้ำซ้อน {oversizedPeople.length} รายการ
            </span>
            <span className="text-text-muted ml-1">
              (ทำให้หน้าเว็บและหน้าแอดมินโหลดช้า สามารถกดปุ่มเพื่อย่อขนาดลงอัตโนมัติได้ทันที)
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleOptimizeOversizedPeople()}
            disabled={optimizingImages}
            className="px-4 py-1.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            {optimizingImages ? 'กำลังบีบอัดรูปภาพ...' : 'บีบอัดรูปภาพให้โหลดไวขึ้น'}
          </button>
        </div>
      )}

      {/* People Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลด...</div>
        ) : loadError && people.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-xs">
            <p className="text-error font-medium">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchPeople(true)}
              className="px-4 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              ลองโหลดใหม่
            </button>
          </div>
        ) : selectedTab === 'archive' ? (
          archivedPeopleAll.length === 0 ? (
            <div className="p-12 text-center space-y-2 text-xs text-text-muted">
              <p className="font-serif text-base text-heading">ยังไม่มีข้อมูลในทำเนียบบุคลากร</p>
              <p>
                กดค้างที่แถวรายชื่อในแท็บ &quot;คณะกรรมการองค์การนักเรียน&quot; หรือ &quot;คณะกรรมการที่ปรึกษา&quot; แล้วเลือก &quot;จัดเก็บลงคลังทำเนียบ&quot; เพื่อให้รูปภาพถูกบีบอัดและย้ายมาเก็บไว้ที่นี่
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-2.5 bg-surface border-b border-gold-border/15 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-[11px] text-text-muted">
                  รายชื่อบุคลากรที่จัดเก็บลงทำเนียบแล้ว (รูปภาพถูกบีบอัดเพื่อประหยัดพื้นที่ และแสดงผลบนหน้าทำเนียบประธาน &rarr; ทำเนียบองค์การนักเรียน)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="กรองตามกลุ่มเดิม"
                    value={archiveRoleFilter}
                    onChange={(e) => setArchiveRoleFilter(e.target.value as ArchiveRoleFilter)}
                    className="px-2.5 py-1 bg-surface-elevated border border-gold-border/35 rounded-sm text-xs text-heading focus:outline-none focus:border-gold"
                  >
                    <option value="all">ทุกกลุ่ม</option>
                    <option value="board">คณะกรรมการองค์การนักเรียน</option>
                    <option value="advisor">คณะกรรมการที่ปรึกษา</option>
                  </select>
                  <select
                    aria-label="กรองตามปีการศึกษา"
                    value={archiveYearFilter}
                    onChange={(e) => setArchiveYearFilter(e.target.value)}
                    className="px-2.5 py-1 bg-surface-elevated border border-gold-border/35 rounded-sm text-xs text-heading focus:outline-none focus:border-gold"
                  >
                    <option value="all">ทุกปีการศึกษา</option>
                    {archiveAvailableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        ปีการศึกษา {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredPeople.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                      <tr>
                        <th className="py-3 px-4">รูปภาพ</th>
                        <th className="py-3 px-4">ชื่อ-นามสกุล</th>
                        <th className="py-3 px-4">หมวดหมู่เดิม</th>
                        <th className="py-3 px-4">ตำแหน่ง</th>
                        <th className="py-3 px-4">ปีการศึกษา</th>
                        <th className="py-3 px-4 text-center">การจัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gold-border/10">
                      {filteredPeople.map((item) => {
                        const advType =
                          item.role === 'advisor' ? resolveAdvisorType(item) : null;
                        const isRestoring = restoringId === item.id;
                        return (
                          <tr key={item.id} className="transition-colors hover:bg-bg-alt/60">
                            <td className="py-2.5 px-4">
                              <div className="w-10 h-12 bg-bg-alt rounded-sm overflow-hidden border border-gold-border/20">
                                {(item.photo?.url || item.photoUrl) && (
                                  <img
                                    src={item.photo?.url || item.photoUrl}
                                    alt={item.name}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-medium text-text">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{item.name}</span>
                                {item.id && Boolean(draftTimestamps[getPersonDraftKey(item.id)]) && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded-sm bg-warning-bg border border-warning/35 text-warning font-medium">
                                    มีแบบร่าง
                                  </span>
                                )}
                              </div>
                              {item.nameEn && (
                                <div className="text-[10px] text-text-muted mt-0.5">
                                  EN: {item.nameEn}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] px-2 py-0.5 rounded-sm bg-surface border border-gold-border/30 text-heading font-medium">
                                  {item.role === 'board'
                                    ? 'คณะกรรมการ'
                                    : item.role === 'advisor'
                                    ? advType === 'student'
                                      ? 'ที่ปรึกษาฝ่ายนักเรียน'
                                      : 'ที่ปรึกษาฝ่ายครู'
                                    : 'นายกองค์การนักเรียน'}
                                </span>
                                {item.role === 'advisor' && item.hasProfile && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-success-bg border border-success/30 text-success font-medium">
                                    มีประวัติเผยแพร่
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-accent font-medium">{item.position}</td>
                            <td className="py-3 px-4 text-gold-text">{item.yearTH}</td>
                            <td className="py-3 px-4 text-center space-x-2.5 whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isRestoring}
                                onClick={() => void handleRestorePerson(item)}
                                className="inline-flex items-center gap-1 text-gold-text hover:underline disabled:opacity-50 cursor-pointer"
                              >
                                <ArrowCounterClockwise size={13} weight="light" />
                                <span>{isRestoring ? 'กำลังกู้คืน...' : 'กู้คืน'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="text-accent hover:underline cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id!, item.name)}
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
                <div className="p-10 text-center text-xs text-text-muted">
                  ไม่พบรายชื่อในตัวกรองที่เลือก
                </div>
              )}
            </>
          )
        ) : filteredPeople.length > 0 ? (
          <>
            <div className="px-4 py-2.5 bg-surface border-b border-gold-border/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
              <span>
                {canSelectTab
                  ? 'กดค้างที่แถว ~0.5 วินาทีเพื่อเลือกรายการจัดเก็บลงทำเนียบบุคลากร · แก้ไขตัวเลขลำดับแล้วกดยืนยัน'
                  : 'พิมพ์แก้ตัวเลขลำดับ แล้วกดปุ่มยืนยันด้านล่างขวาเพื่อบันทึกลำดับใหม่'}
              </span>
              <div className="flex items-center gap-2">
                {reordering && (
                  <span className="text-gold-text font-medium">กำลังบันทึกลำดับ...</span>
                )}
                {canSelectTab && (
                  <button
                    type="button"
                    disabled={Boolean(archivingProgress)}
                    onClick={() => {
                      if (selectionMode) {
                        handleExitSelectionMode();
                      } else {
                        setSelectionMode(true);
                        setOrderDrafts({});
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      selectionMode
                        ? 'border-gold bg-brand-soft text-accent'
                        : 'border-gold-border/35 bg-surface-elevated text-heading hover:border-gold'
                    }`}
                  >
                    <Archive size={13} weight="light" />
                    <span>
                      {selectionMode ? 'ยกเลิกการเลือก' : 'เลือกเพื่อจัดเก็บลงคลัง'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                  <tr>
                    {selectionMode && canSelectTab && (
                      <th className="py-3 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={handleToggleSelectAllVisible}
                          aria-label="เลือกทั้งหมดในแท็บนี้"
                          className="accent-brand cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-3 px-4 w-24">ลำดับ</th>
                    <th className="py-3 px-4">รูปภาพ</th>
                    <th className="py-3 px-4">ชื่อ-นามสกุล</th>
                    <th className="py-3 px-4">ภาษา</th>
                    <th className="py-3 px-4">ตำแหน่ง</th>
                    <th className="py-3 px-4">ปีการศึกษา</th>
                    <th className="py-3 px-4 text-center">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold-border/10">
                  {filteredPeople.map((item, idx) => {
                    const currentOrder = item.order || idx + 1;
                    const draftVal = item.id ? orderDrafts[item.id] : undefined;
                    const isRowDrafted = draftVal !== undefined;
                    const parsedDraft = isRowDrafted
                      ? Math.floor(Number(draftVal))
                      : currentOrder;
                    const isRowValid =
                      !isRowDrafted ||
                      (draftVal.trim() !== '' &&
                        Number.isFinite(parsedDraft) &&
                        parsedDraft >= 1);
                    const isRowChanged =
                      isRowDrafted &&
                      isRowValid &&
                      Math.max(1, Math.min(filteredPeople.length, parsedDraft)) !== currentOrder;

                    const advType = item.role === 'advisor' ? resolveAdvisorType(item) : null;
                    const isSelected = Boolean(item.id && selectedIds.includes(item.id));

                    return (
                      <tr
                        key={item.id}
                        onPointerDown={(e) => handleRowPointerDown(e, item.id)}
                        onPointerMove={handleRowPointerMove}
                        onPointerUp={clearLongPressTimer}
                        onPointerCancel={clearLongPressTimer}
                        onPointerLeave={clearLongPressTimer}
                        onClick={(e) => handleRowClick(e, item.id)}
                        className={`transition-colors ${
                          canSelectTab ? 'select-none' : ''
                        } ${
                          selectionMode && canSelectTab ? 'cursor-pointer' : ''
                        } ${
                          isSelected
                            ? 'bg-brand-soft/45 hover:bg-brand-soft/60'
                            : 'hover:bg-bg-alt/60'
                        }`}
                      >
                        {selectionMode && canSelectTab && (
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={!item.id || Boolean(archivingProgress)}
                              onChange={() => item.id && togglePersonSelection(item.id)}
                              aria-label={`เลือก ${item.name}`}
                              className="accent-brand cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <input
                            type="number"
                            min={1}
                            max={filteredPeople.length}
                            disabled={reordering || selectionMode}
                            value={isRowDrafted ? draftVal : String(currentOrder)}
                            onChange={(e) => {
                              if (!item.id) return;
                              const val = e.target.value;
                              if (val === String(currentOrder)) {
                                handleCancelOrderDrafts(item.id);
                                return;
                              }
                              setOrderDrafts((prev) => ({ ...prev, [item.id!]: val }));
                            }}
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleConfirmOrderDrafts();
                              } else if (e.key === 'Escape') {
                                handleCancelOrderDrafts(item.id);
                                e.currentTarget.blur();
                              }
                            }}
                            aria-label={`ลำดับของ ${item.name}`}
                            title="พิมพ์เลขลำดับใหม่ แล้วกดยืนยันด้านล่างขวา"
                            className={`w-14 px-1.5 py-1 text-center font-mono text-xs bg-surface rounded-sm text-heading focus:outline-none disabled:opacity-50 ${
                              !isRowValid
                                ? 'border-2 border-error'
                                : isRowChanged
                                ? 'border-2 border-gold'
                                : 'border border-gold-border/35 focus:border-gold'
                            }`}
                          />
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="w-10 h-12 bg-bg-alt rounded-sm overflow-hidden border border-gold-border/20">
                            {(item.photo?.url || item.photoUrl) && (
                              <img
                                src={item.photo?.url || item.photoUrl}
                                alt={item.name}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-text">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{item.name}</span>
                            {item.id && Boolean(draftTimestamps[getPersonDraftKey(item.id)]) && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded-sm bg-warning-bg border border-warning/35 text-warning font-medium">
                                มีแบบร่าง
                              </span>
                            )}
                          </div>
                          {item.nameEn && (
                            <div className="text-[10px] text-text-muted mt-0.5">
                              EN: {item.nameEn}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <AdminEnStatusBadge
                            translated={hasAnyEnTranslation(item.nameEn, item.positionEn)}
                          />
                        </td>
                        <td className="py-3 px-4 text-accent font-medium">
                          <div>{item.position}</div>
                          {item.role === 'advisor' && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-surface border border-gold-border/25 text-gold-text font-normal">
                                {advType === 'student'
                                  ? 'ที่ปรึกษาฝ่ายนักเรียน'
                                  : 'ที่ปรึกษาฝ่ายครู'}
                              </span>
                              {item.hasProfile && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-success-bg border border-success/30 text-success font-medium">
                                  เผยแพร่ประวัติแล้ว
                                  {item.experienceYears && item.experienceYears > 0
                                    ? ` · ${item.experienceYears} ปี`
                                    : ''}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gold-text">{item.yearTH}</td>
                        <td className="py-3 px-4 text-center space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="text-accent hover:underline cursor-pointer"
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id!, item.name)}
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
          </>
        ) : (
          <div className="p-12 text-center text-xs text-text-muted">
            ยังไม่มีข้อมูลในหมวดหมู่นี้ กดปุ่ม &quot;เพิ่มข้อมูลบุคคล&quot; เพื่อเริ่มบันทึก
          </div>
        )}
      </div>

      {/* Bottom multi-select bar for long-press / archive */}
      {selectionMode && canSelectTab && (
        <div className="sticky bottom-4 z-30 flex justify-end">
          <div className="bg-surface-elevated border border-gold rounded-sm shadow-editorial px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-heading font-medium">
              <Check size={14} weight="bold" className="text-gold-text" />
              <span>เลือกแล้ว {selectedIds.length} รายการ</span>
            </span>
            <button
              type="button"
              disabled={Boolean(archivingProgress) || selectableVisibleIds.length === 0}
              onClick={handleToggleSelectAllVisible}
              className="px-3 py-1.5 border border-gold-border/35 bg-surface text-text rounded-sm hover:bg-bg-alt disabled:opacity-50 transition-colors cursor-pointer"
            >
              {allVisibleSelected
                ? 'ล้างที่เลือกในหน้านี้'
                : `เลือกทั้งหมด (${selectableVisibleIds.length})`}
            </button>
            <button
              type="button"
              disabled={Boolean(archivingProgress)}
              onClick={handleExitSelectionMode}
              className="px-3 py-1.5 border border-gold-border/35 bg-surface text-text rounded-sm hover:bg-bg-alt disabled:opacity-50 transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={Boolean(archivingProgress) || selectedIds.length === 0}
              onClick={() => void handleArchiveSelected()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-brand text-brand-contrast font-medium rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Archive size={14} weight="light" />
              <span>
                {archivingProgress
                  ? `กำลังบีบอัดรูปและจัดเก็บ ${archivingProgress.current}/${archivingProgress.total}...`
                  : `จัดเก็บลงคลังทำเนียบ (${selectedIds.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom-right action bar when order edits exist */}
      {!selectionMode && hasOrderDrafts && selectedTab !== 'archive' && (
        <div className="sticky bottom-4 z-30 flex justify-end">
          <div className="bg-surface-elevated border border-gold-border/40 rounded-sm shadow-editorial px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-text-muted">
              {orderRecompute.changedCount > 0
                ? `แก้ไขลำดับ ${orderRecompute.changedCount} รายการ`
                : 'กรุณาระบุเลขลำดับที่ถูกต้อง'}
            </span>
            <button
              type="button"
              disabled={reordering}
              onClick={() => handleCancelOrderDrafts()}
              className="px-4 py-1.5 border border-gold-border/35 bg-surface text-text rounded-sm hover:bg-bg-alt disabled:opacity-50 transition-colors"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={reordering || orderRecompute.changedCount === 0}
              onClick={handleConfirmOrderDrafts}
              className="px-5 py-1.5 bg-brand text-brand-contrast font-medium rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors"
            >
              {reordering ? 'กำลังบันทึก...' : 'ยืนยัน'}
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div
            className={`bg-surface-elevated rounded-sm border border-gold-border/40 w-full max-h-[90vh] flex flex-col shadow-editorial my-6 ${
              role === 'advisor' ? 'max-w-3xl' : 'max-w-lg'
            }`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-gold-border/20 px-6 py-4 shrink-0">
              <div>
                <h2 className="font-serif text-lg font-semibold text-heading">
                  {editingItem ? 'แก้ไขข้อมูลบุคคล' : 'เพิ่มข้อมูลบุคคลใหม่'}
                </h2>
                {role === 'advisor' && (
                  <p className="text-[11px] text-text-muted mt-0.5">
                    สามารถจัดกลุ่มฝ่าย และเพิ่มประวัติการทำงาน ผลงาน ทักษะ พร้อมสิทธิ์ PDPA ได้ในแท็บถัดไป
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                className="text-text-muted hover:text-heading px-2 py-1"
              >
                ✕
              </button>
            </div>

            {/* Modal Section Tabs (Basic vs Detailed Profile for Advisors) */}
            {role === 'advisor' && (
              <div className="px-6 pt-3 border-b border-gold-border/15 flex flex-wrap items-center justify-between gap-2 bg-surface/60 shrink-0 text-xs">
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => setModalTab('basic')}
                    className={`pb-2.5 font-medium transition-colors relative ${
                      modalTab === 'basic'
                        ? 'text-accent font-semibold'
                        : 'text-text-muted hover:text-heading'
                    }`}
                  >
                    ข้อมูลพื้นฐาน
                    {modalTab === 'basic' && (
                      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('profile')}
                    className={`pb-2.5 font-medium transition-colors relative flex items-center gap-1.5 ${
                      modalTab === 'profile'
                        ? 'text-accent font-semibold'
                        : 'text-text-muted hover:text-heading'
                    }`}
                  >
                    <span>ประวัติโดยละเอียด</span>
                    {(profilePublished || careerDraft.length > 0 || achievementsDraft.length > 0) && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-sm bg-brand-soft text-accent">
                        {profilePublished ? 'เผยแพร่' : 'ร่าง'}
                      </span>
                    )}
                    {modalTab === 'profile' && (
                      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowProfilePreview(true)}
                  className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/40 bg-surface-elevated hover:border-gold text-heading hover:text-accent rounded-sm text-[11px] font-medium transition-colors"
                >
                  <Eye size={14} weight="light" />
                  <span>ดูตัวอย่างหน้าประวัติ</span>
                </button>
              </div>
            )}

            <form
              id="admin-people-form"
              ref={modalFormRef}
              noValidate
              onSubmit={handleSave}
              className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5 text-xs"
            >
              {restoredDraftAt && (
                <div className="p-3 bg-info-bg border border-info/30 rounded-sm flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-heading font-medium">
                    กู้คืนความคืบหน้าที่บันทึกไว้อัตโนมัติ (เมื่อ {formatDraftClock(restoredDraftAt)} น.)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDiscardRestoredDraft()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-gold-border/40 bg-surface-elevated text-heading hover:border-gold rounded-sm text-[11px] font-medium transition-colors cursor-pointer"
                  >
                    <ArrowCounterClockwise size={12} weight="light" />
                    <span>{editingItem ? 'ใช้ข้อมูลเดิมจากระบบ' : 'ล้างแบบร่าง'}</span>
                  </button>
                </div>
              )}

              {formError && (
                <div className="p-3 bg-error-bg border-l-2 border-error text-xs text-error">
                  {formError}
                </div>
              )}

              {/* TAB 1: BASIC INFO */}
              <div className={modalTab === 'basic' ? 'space-y-4' : 'hidden'}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-heading mb-1">หมวดหมู่ *</label>
                    <select
                      value={role}
                      onChange={(e) => {
                        const nextRole = e.target.value as PersonRole;
                        markFormDirty();
                        setRole(nextRole);
                        if (nextRole !== 'advisor') {
                          setModalTab('basic');
                        }
                      }}
                      className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                    >
                      <option value="board">คณะกรรมการ</option>
                      <option value="advisor">คณะกรรมการที่ปรึกษา</option>
                      <option value="president">ทำเนียบนายกองค์การนักเรียน</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      ปีการศึกษา (พ.ศ.) *
                    </label>
                    <input
                      type="text"
                      value={yearTH}
                      onChange={(e) => {
                        markFormDirty();
                        setYearTH(e.target.value);
                      }}
                      maxLength={10}
                      placeholder="เช่น 2569"
                      className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                    />
                  </div>
                </div>

                {role === 'advisor' && (
                  <div>
                    <label className="block font-semibold text-heading mb-1.5">
                      กลุ่มที่ปรึกษา (แยกแสดงผล 2 กลุ่มบนหน้าเว็บไซต์) *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          markFormDirty();
                          setAdvisorType('teacher');
                          setAdvisorGroup('teacher');
                        }}
                        className={`p-3 rounded-sm border text-left transition-colors ${
                          advisorType === 'teacher'
                            ? 'border-gold bg-brand-soft/60 text-heading'
                            : 'border-gold-border/25 bg-surface text-text-muted hover:border-gold/60'
                        }`}
                      >
                        <div className="font-semibold text-xs">๐๑ ที่ปรึกษาฝ่ายครู</div>
                        <div className="text-[11px] opacity-80 mt-0.5">
                          Faculty Advisors · อาจารย์ / ผู้บริหารที่ปรึกษา
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          markFormDirty();
                          setAdvisorType('student');
                          setAdvisorGroup('experienced_student');
                        }}
                        className={`p-3 rounded-sm border text-left transition-colors ${
                          advisorType === 'student'
                            ? 'border-gold bg-brand-soft/60 text-heading'
                            : 'border-gold-border/25 bg-surface text-text-muted hover:border-gold/60'
                        }`}
                      >
                        <div className="font-semibold text-xs">
                          ๐๒ ที่ปรึกษาฝ่ายนักเรียน (ผู้มีประสบการณ์)
                        </div>
                        <div className="text-[11px] opacity-80 mt-0.5">
                          Student Advisors · ศิษย์เก่า / แกนนำรุ่นพี่
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                <AdminLangTabs
                  value={editLang}
                  onChange={setEditLang}
                  enReady={hasAnyEnTranslation(nameEn, positionEn, headlineEn)}
                />

                <div className={editLang === 'th' ? 'space-y-4' : 'hidden'}>
                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      ชื่อ-นามสกุล (ภาษาไทย) *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => {
                        markFormDirty();
                        setName(e.target.value);
                      }}
                      maxLength={200}
                      placeholder="เช่น นายสมชาย ใจดี"
                      className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      ตำแหน่ง (ภาษาไทย) *
                    </label>
                    <input
                      type="text"
                      value={position}
                      onChange={(e) => {
                        markFormDirty();
                        setPosition(e.target.value);
                      }}
                      maxLength={200}
                      placeholder="เช่น ที่ปรึกษาฝ่ายกิจกรรมนักเรียน"
                      className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                    />
                  </div>

                  {role === 'advisor' && (
                    <>
                      <div>
                        <label className="block font-semibold text-heading mb-1">
                          คำโปรย / ไฮไลต์สั้น ๆ บนการ์ด (ภาษาไทย — ไม่บังคับ)
                        </label>
                        <input
                          type="text"
                          value={headlineTh}
                          onChange={(e) => {
                            markFormDirty();
                            setHeadlineTh(e.target.value);
                          }}
                          maxLength={300}
                          placeholder="เช่น ดูแลยุทธศาสตร์กิจกรรมพัฒนาผู้เรียนมากว่า 5 ปีการศึกษา"
                          className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-heading mb-1">
                          ระดับชั้น / รุ่นศิษย์เก่า / สังกัดสั้น (ภาษาไทย — ไม่บังคับ)
                        </label>
                        <input
                          type="text"
                          value={grade}
                          onChange={(e) => {
                            markFormDirty();
                            setGrade(e.target.value);
                          }}
                          maxLength={50}
                          placeholder="เช่น ศิษย์เก่า รุ่นที่ 10 หรือ มัธยมศึกษาปีที่ 6/1"
                          className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className={editLang === 'en' ? 'space-y-4' : 'hidden'}>
                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      Full Name (English — Optional)
                    </label>
                    <input
                      type="text"
                      value={nameEn}
                      onChange={(e) => {
                        markFormDirty();
                        setNameEn(e.target.value);
                      }}
                      maxLength={200}
                      placeholder="e.g. Somchai Jaidee"
                      className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      Position / Title (English — Optional)
                    </label>
                    <input
                      type="text"
                      value={positionEn}
                      onChange={(e) => {
                        markFormDirty();
                        setPositionEn(e.target.value);
                      }}
                      maxLength={200}
                      placeholder="e.g. Student Activities Advisor"
                      className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                    />
                  </div>

                  {role === 'advisor' && (
                    <>
                      <div>
                        <label className="block font-semibold text-heading mb-1">
                          Short Card Tagline (English — Optional)
                        </label>
                        <input
                          type="text"
                          value={headlineEn}
                          onChange={(e) => {
                            markFormDirty();
                            setHeadlineEn(e.target.value);
                          }}
                          maxLength={300}
                          className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-heading mb-1">
                          Grade / Alumni Cohort (English — Optional)
                        </label>
                        <input
                          type="text"
                          value={gradeEn}
                          onChange={(e) => {
                            markFormDirty();
                            setGradeEn(e.target.value);
                          }}
                          maxLength={50}
                          className="w-full border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-heading mb-1">รูปถ่ายบุคคล</label>
                  <ImageUploader
                    value={photo}
                    onChange={(asset) => {
                      markFormDirty();
                      setPhoto(asset);
                    }}
                    aspectRatioLabel="สัดส่วนแนวตั้ง 4:5 (ความละเอียดสูง)"
                    folder="people_photos"
                    maxDimension={1080}
                    maxSizeMB={0.28}
                    hideUrlTab
                    hideAltText
                  />
                </div>

                <div>
                  <label className="block font-semibold text-heading mb-1">ลำดับการแสดงผล</label>
                  <input
                    type="number"
                    value={order}
                    onChange={(e) => {
                      markFormDirty();
                      setOrder(Number(e.target.value));
                    }}
                    min={1}
                    className="w-28 border border-gold-border/35 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                  />
                </div>
              </div>

              {/* TAB 2: DETAILED PROFILE (ADVISORS ONLY) */}
              {role === 'advisor' && (
                <div className={modalTab === 'profile' ? 'space-y-6' : 'hidden'}>
                  {profileLoading ? (
                    <div className="p-8 text-center text-xs text-text-muted">
                      กำลังโหลดประวัติโดยละเอียด...
                    </div>
                  ) : (
                    <>
                      {/* Section A: PDPA Consent & Publishing Gate */}
                      <div className="p-4 bg-surface border border-gold-border/30 rounded-sm space-y-3">
                        <div className="flex items-center gap-2 text-heading font-semibold">
                          <ShieldCheck size={16} weight="light" className="text-gold-text" />
                          <span>การเผยแพร่และความยินยอม (PDPA)</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="flex items-start gap-2.5 p-2.5 rounded-sm bg-surface-elevated border border-gold-border/20 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={publishProfile}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setProfileTouched(true);
                                markFormDirty();
                                setPublishProfile(checked);
                                if (!checked) setProfilePublished(false);
                              }}
                              className="mt-0.5 accent-brand"
                            />
                            <div>
                              <div className="font-semibold text-heading">
                                ยินยอมให้เผยแพร่ประวัติสาธารณะ
                              </div>
                              <div className="text-[11px] text-text-muted">
                                จำเป็นต้องติ๊กก่อนจึงจะเปิดเผยแพร่ปุ่ม &quot;อ่านประวัติ&quot; ได้
                              </div>
                            </div>
                          </label>

                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-sm border ${
                              publishProfile
                                ? 'bg-surface-elevated border-gold-border/20 cursor-pointer'
                                : 'bg-bg-alt/50 border-gold-border/10 opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={!publishProfile}
                              checked={profilePublished && publishProfile}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setProfilePublished(e.target.checked);
                              }}
                              className="mt-0.5 accent-brand"
                            />
                            <div>
                              <div className="font-semibold text-heading">
                                เผยแพร่ประวัติบนหน้า /about/advisors
                              </div>
                              <div className="text-[11px] text-text-muted">
                                เมื่อเปิดใช้งาน การ์ดจะแสดงปุ่ม &quot;อ่านประวัติ&quot; ทันที
                              </div>
                            </div>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block font-medium text-heading mb-1">
                              แหล่งที่มาของความยินยอม
                            </label>
                            <select
                              value={consentBasis}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setConsentBasis(e.target.value as 'admin_recorded' | 'self');
                              }}
                              className="w-full border border-gold-border/30 bg-surface-elevated text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                            >
                              <option value="admin_recorded">
                                ผู้ดูแลระบบบันทึก (ได้รับความยินยอมแล้ว)
                              </option>
                              <option value="self">เจ้าตัวแจ้งความประสงค์ด้วยตนเอง</option>
                            </select>
                          </div>

                          <label className="flex items-start gap-2.5 p-2.5 rounded-sm bg-surface-elevated border border-gold-border/20 cursor-pointer self-end">
                            <input
                              type="checkbox"
                              checked={publishContacts}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setPublishContacts(e.target.checked);
                              }}
                              className="mt-0.5 accent-brand"
                            />
                            <div>
                              <div className="font-semibold text-heading">
                                ยินยอมแสดงโซเชียลมีเดียส่วนตัว
                              </div>
                              <div className="text-[11px] text-text-muted">
                                หากไม่ติ๊ก ระบบจะไม่บันทึกและไม่แสดงลิงก์โซเชียลส่วนตัว
                              </div>
                            </div>
                          </label>
                        </div>

                        <div>
                          <label className="block font-medium text-heading mb-1">
                            บันทึกหลักฐานความยินยอม (เก็บเป็นความลับ เฉพาะผู้ดูแลระบบ)
                          </label>
                          <textarea
                            rows={2}
                            maxLength={2000}
                            value={evidenceNote}
                            onChange={(e) => {
                              setProfileTouched(true);
                              markFormDirty();
                              setEvidenceNote(e.target.value);
                            }}
                            placeholder="เช่น ได้รับคำยินยอมทาง LINE / เอกสารลงนามเมื่อ..."
                            className="w-full border border-gold-border/30 bg-surface-elevated text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                          />
                        </div>
                      </div>

                      {/* Shared Lang Tabs for Tab 2 */}
                      <AdminLangTabs
                        value={editLang}
                        onChange={setEditLang}
                        enReady={hasAnyEnTranslation(bioEn, profileQuoteEn)}
                      />

                      {/* Section B: Bio, Since Year & Quote */}
                      <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                          <div>
                            <label className="block font-semibold text-heading mb-1">
                              ปีที่เริ่มร่วมงานกับองค์การฯ (พ.ศ.)
                            </label>
                            <input
                              type="number"
                              min={2400}
                              max={2700}
                              placeholder="เช่น 2564"
                              value={sinceYearTH}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setSinceYearTH(e.target.value);
                              }}
                              className="w-full border border-gold-border/35 bg-surface-elevated text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2 text-[11px] text-text-muted">
                            ระบบคำนวณประสบการณ์รวมจากเส้นทางการทำงานอัตโนมัติ:{' '}
                            <span className="font-semibold text-heading">
                              {liveExperienceYears} ปีการศึกษา
                            </span>
                          </div>
                        </div>

                        <div className={editLang === 'th' ? 'space-y-3' : 'hidden'}>
                          <div>
                            <label className="block font-semibold text-heading mb-1">
                              ประวัติโดยสังเขป / เกี่ยวกับ (ภาษาไทย)
                            </label>
                            <textarea
                              rows={4}
                              maxLength={5000}
                              value={bioTh}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setBioTh(e.target.value);
                              }}
                              placeholder="แนะนำบทบาท ประสบการณ์ และความถนัด..."
                              className="w-full border border-gold-border/30 bg-surface-elevated text-text p-2.5 rounded-sm focus:outline-none focus:border-gold leading-relaxed"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-heading mb-1">
                              คำคม / ปณิธานการทำงาน (ภาษาไทย — ไม่บังคับ)
                            </label>
                            <input
                              type="text"
                              maxLength={1000}
                              value={profileQuoteTh}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setProfileQuoteTh(e.target.value);
                              }}
                              placeholder="เช่น ทำทุกกิจกรรมให้เกิดคุณค่าต่อผู้เรียน..."
                              className="w-full border border-gold-border/35 bg-surface-elevated text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                            />
                          </div>
                        </div>

                        <div className={editLang === 'en' ? 'space-y-3' : 'hidden'}>
                          <div>
                            <label className="block font-semibold text-heading mb-1">
                              About / Biography (English — Optional)
                            </label>
                            <textarea
                              rows={4}
                              maxLength={5000}
                              value={bioEn}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setBioEn(e.target.value);
                              }}
                              className="w-full border border-gold-border/30 bg-surface-elevated text-text p-2.5 rounded-sm focus:outline-none focus:border-gold leading-relaxed"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-heading mb-1">
                              Quote / Motto (English — Optional)
                            </label>
                            <input
                              type="text"
                              maxLength={1000}
                              value={profileQuoteEn}
                              onChange={(e) => {
                                setProfileTouched(true);
                                markFormDirty();
                                setProfileQuoteEn(e.target.value);
                              }}
                              className="w-full border border-gold-border/35 bg-surface-elevated text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                            />
                          </div>
                        </div>

                        {/* Profile Gallery Photos (up to 5 crisp photos directly under About/Bio) */}
                        <div className="pt-3 border-t border-gold-border/20 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-semibold text-heading">
                              <Images size={16} weight="light" className="text-gold-text" />
                              <span>
                                รูปภาพประกอบประวัติ ({galleryPhotosDraft.length}/{MAX_PROFILE_GALLERY_PHOTOS})
                              </span>
                            </div>

                            {galleryPhotosDraft.length < MAX_PROFILE_GALLERY_PHOTOS && (
                              <label
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 border border-gold-border/35 bg-surface-elevated rounded-sm text-[11px] font-medium text-heading transition-colors ${
                                  uploadingGalleryState !== null
                                    ? 'opacity-50 cursor-not-allowed'
                                    : 'hover:border-gold hover:text-accent cursor-pointer'
                                }`}
                              >
                                <Plus size={12} weight="bold" />
                                <span>
                                  {uploadingGalleryState
                                    ? `กำลังบีบอัด (${uploadingGalleryState.current}/${uploadingGalleryState.total})...`
                                    : 'เพิ่มรูปภาพ'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  disabled={uploadingGalleryState !== null}
                                  className="sr-only"
                                  onChange={(e) => {
                                    const files = e.target.files;
                                    void handleAddGalleryPhotos(files);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>

                          <p className="text-[11px] text-text-muted">
                            เพิ่มได้สูงสุด 8 รูป แสดงใต้ประวัติโดยสังเขป ระบบบีบอัดความละเอียดคมชัด (สูงสุด 1200px) เพื่อไม่ให้ภาพแตก
                          </p>

                          {galleryPhotoError && (
                            <p className="text-[11px] text-error bg-error-bg/70 border border-error/25 px-2.5 py-1.5 rounded-sm">
                              {galleryPhotoError}
                            </p>
                          )}

                          {galleryPhotosDraft.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {galleryPhotosDraft.map((photoItem, pIdx) => (
                                <div
                                  key={photoItem.mediaId}
                                  className="relative group bg-surface-elevated border border-gold-border/25 rounded-sm overflow-hidden flex flex-col"
                                >
                                  <div className="aspect-square bg-bg-alt overflow-hidden">
                                    <img
                                      src={photoItem.asset.url}
                                      alt={photoItem.asset.alt || `รูปที่ ${pIdx + 1}`}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="px-1.5 py-1 flex items-center justify-between gap-1 border-t border-gold-border/15 bg-surface text-[10px] text-text-muted">
                                    <span className="truncate tabular-numbers">
                                      {photoItem.asset.width && photoItem.asset.height
                                        ? `${photoItem.asset.width}×${photoItem.asset.height}`
                                        : `#${pIdx + 1}`}
                                    </span>
                                    <div className="flex items-center gap-0.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleMoveGalleryPhoto(pIdx, -1)}
                                        disabled={pIdx === 0}
                                        aria-label="ย้ายรูปไปทางซ้าย"
                                        className="p-0.5 border border-gold-border/25 rounded-sm hover:border-gold disabled:opacity-30 cursor-pointer"
                                      >
                                        <ArrowLeft size={10} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleMoveGalleryPhoto(pIdx, 1)}
                                        disabled={pIdx === galleryPhotosDraft.length - 1}
                                        aria-label="ย้ายรูปไปทางขวา"
                                        className="p-0.5 border border-gold-border/25 rounded-sm hover:border-gold disabled:opacity-30 cursor-pointer"
                                      >
                                        <ArrowRight size={10} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveGalleryPhoto(pIdx)}
                                        aria-label="ลบรูปภาพ"
                                        className="p-0.5 text-error border border-error/25 rounded-sm hover:bg-error-bg cursor-pointer"
                                      >
                                        <X size={10} weight="bold" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Section C: Career Timeline */}
                      <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold text-heading">
                            <Briefcase size={16} weight="light" className="text-gold-text" />
                            <span>
                              เส้นทางการทำงานรายปีการศึกษา ({careerDraft.length}/40)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleAddCareerEntry}
                            disabled={careerDraft.length >= 40}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover disabled:opacity-50 text-[11px] font-medium"
                          >
                            <Plus size={13} weight="bold" />
                            <span>เพิ่มช่วงการทำงาน</span>
                          </button>
                        </div>

                        {careerDraft.length === 0 ? (
                          <p className="text-[11px] text-text-muted py-2">
                            ยังไม่มีรายการเส้นทางการทำงาน กด &quot;+ เพิ่มช่วงการทำงาน&quot; เพื่อเริ่มต้น
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {careerDraft.map((entry, idx) => (
                              <div
                                key={entry.id}
                                className="p-3.5 bg-surface-elevated border border-gold-border/25 rounded-sm space-y-3"
                              >
                                <div className="flex items-center justify-between gap-2 border-b border-gold-border/15 pb-2">
                                  <span className="font-semibold text-heading text-[11px]">
                                    ช่วงที่ {idx + 1}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleMoveCareer(idx, -1)}
                                      disabled={idx === 0}
                                      title="เลื่อนขึ้น"
                                      className="p-1 border border-gold-border/25 rounded-sm hover:border-gold disabled:opacity-35"
                                    >
                                      <ArrowUp size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoveCareer(idx, 1)}
                                      disabled={idx === careerDraft.length - 1}
                                      title="เลื่อนลง"
                                      className="p-1 border border-gold-border/25 rounded-sm hover:border-gold disabled:opacity-35"
                                    >
                                      <ArrowDown size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveCareer(idx)}
                                      title="ลบรายการ"
                                      className="p-1 text-error border border-error/25 rounded-sm hover:bg-error-bg"
                                    >
                                      <Trash size={12} />
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-medium text-heading mb-1">
                                      ปีเริ่ม (พ.ศ.) *
                                    </label>
                                    <input
                                      type="number"
                                      min={2400}
                                      max={2700}
                                      value={entry.fromYearTH}
                                      onChange={(e) =>
                                        handleUpdateCareerField(idx, 'fromYearTH', e.target.value)
                                      }
                                      className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-heading mb-1">
                                      ปีสิ้นสุด (เว้นว่าง = ปัจจุบัน)
                                    </label>
                                    <input
                                      type="number"
                                      min={2400}
                                      max={2700}
                                      placeholder="ปัจจุบัน"
                                      value={entry.toYearTH}
                                      onChange={(e) =>
                                        handleUpdateCareerField(idx, 'toYearTH', e.target.value)
                                      }
                                      className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                                    />
                                  </div>
                                </div>

                                {editLang === 'th' ? (
                                  <div className="space-y-2.5">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      <div>
                                        <label className="block text-[11px] font-medium text-heading mb-1">
                                          บทบาท / ตำแหน่ง (ไทย) *
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={200}
                                          value={entry.roleTh}
                                          onChange={(e) =>
                                            handleUpdateCareerField(idx, 'roleTh', e.target.value)
                                          }
                                          placeholder="เช่น ที่ปรึกษาฝ่ายกิจกรรม"
                                          className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-medium text-heading mb-1">
                                          หน่วยงาน / ฝ่าย (ไทย) *
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={200}
                                          value={entry.orgTh}
                                          onChange={(e) =>
                                            handleUpdateCareerField(idx, 'orgTh', e.target.value)
                                          }
                                          placeholder="เช่น องค์การนักเรียน"
                                          className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                        />
                                      </div>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        คำอธิบายบทบาท (ไทย — ไม่บังคับ)
                                      </label>
                                      <textarea
                                        rows={2}
                                        maxLength={1500}
                                        value={entry.descTh}
                                        onChange={(e) =>
                                          handleUpdateCareerField(idx, 'descTh', e.target.value)
                                        }
                                        className="w-full border border-gold-border/25 bg-surface p-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        ภารกิจเด่น (ไทย — บรรทัดละ 1 ข้อ สูงสุด 15 ข้อ)
                                      </label>
                                      <textarea
                                        rows={2}
                                        value={entry.highlightsTh}
                                        onChange={(e) =>
                                          handleUpdateCareerField(
                                            idx,
                                            'highlightsTh',
                                            e.target.value
                                          )
                                        }
                                        placeholder="ผลักดันระบบ...\nนิเทศโครงการ..."
                                        className="w-full border border-gold-border/25 bg-surface p-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-2.5">
                                    {(!entry.roleTh.trim() || !entry.orgTh.trim()) && (
                                      <p className="text-[11px] text-warning bg-warning-bg/70 border border-warning/30 px-2.5 py-1.5 rounded-sm flex flex-wrap items-center justify-between gap-2">
                                        <span>ช่วงนี้ยังไม่ได้กรอกบทบาท/หน่วยงานในภาษาไทย (จำเป็นต้องกรอกก่อนบันทึก)</span>
                                        <button
                                          type="button"
                                          onClick={() => setEditLang('th')}
                                          className="underline font-semibold text-heading cursor-pointer"
                                        >
                                          สลับไปกรอกภาษาไทย
                                        </button>
                                      </p>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      <div>
                                        <label className="block text-[11px] font-medium text-heading mb-1">
                                          Role / Position (English)
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={200}
                                          value={entry.roleEn}
                                          onChange={(e) =>
                                            handleUpdateCareerField(idx, 'roleEn', e.target.value)
                                          }
                                          placeholder="e.g. Student Activities Advisor"
                                          className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                        />
                                      </div>
                                      <div>
                                        <label className="block text-[11px] font-medium text-heading mb-1">
                                          Organization / Division (English)
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={200}
                                          value={entry.orgEn}
                                          onChange={(e) =>
                                            handleUpdateCareerField(idx, 'orgEn', e.target.value)
                                          }
                                          placeholder="e.g. DESUP Student Union"
                                          className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                        />
                                      </div>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        Description (English)
                                      </label>
                                      <textarea
                                        rows={2}
                                        maxLength={1500}
                                        value={entry.descEn}
                                        onChange={(e) =>
                                          handleUpdateCareerField(idx, 'descEn', e.target.value)
                                        }
                                        className="w-full border border-gold-border/25 bg-surface p-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        Highlights (English — one per line matching Thai lines)
                                      </label>
                                      <textarea
                                        rows={2}
                                        value={entry.highlightsEn}
                                        onChange={(e) =>
                                          handleUpdateCareerField(
                                            idx,
                                            'highlightsEn',
                                            e.target.value
                                          )
                                        }
                                        className="w-full border border-gold-border/25 bg-surface p-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                  </div>
                                )}

                                {/* 1 photo per career entry */}
                                <div className="pt-2 border-t border-gold-border/15 space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-heading inline-flex items-center gap-1.5">
                                      <Images size={13} weight="light" className="text-gold-text" />
                                      <span>รูปภาพประกอบช่วงการทำงาน (ไม่บังคับ · สูงสุด 1 รูป)</span>
                                    </span>
                                    {!entry.photo?.url && (
                                      <label
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 border border-gold-border/35 bg-surface rounded-sm text-[11px] font-medium text-heading transition-colors ${
                                          uploadingCareerPhotoId === entry.id
                                            ? 'opacity-50 cursor-not-allowed'
                                            : 'hover:border-gold hover:text-accent cursor-pointer'
                                        }`}
                                      >
                                        <Plus size={11} weight="bold" />
                                        <span>
                                          {uploadingCareerPhotoId === entry.id
                                            ? 'กำลังบีบอัดรูป...'
                                            : 'เพิ่มรูปประกอบ (1 รูป)'}
                                        </span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          disabled={uploadingCareerPhotoId === entry.id}
                                          className="sr-only"
                                          onChange={(e) => {
                                            const files = e.target.files;
                                            void handleSetCareerPhoto(idx, files);
                                            e.target.value = '';
                                          }}
                                        />
                                      </label>
                                    )}
                                  </div>

                                  {careerPhotoError[entry.id] && (
                                    <p className="text-[11px] text-error bg-error-bg/70 border border-error/25 px-2.5 py-1.5 rounded-sm">
                                      {careerPhotoError[entry.id]}
                                    </p>
                                  )}

                                  {entry.photo?.url && (
                                    <div className="flex items-center gap-3 p-2 bg-surface border border-gold-border/25 rounded-sm">
                                      <div className="w-20 h-16 shrink-0 rounded-sm overflow-hidden bg-bg-alt border border-gold-border/20">
                                        <img
                                          src={entry.photo.url}
                                          alt={
                                            entry.photo.alt ||
                                            entry.roleTh ||
                                            'ภาพประกอบเส้นทางการทำงาน'
                                          }
                                          className="w-full h-full object-cover"
                                        />
                                      </div>
                                      <div className="min-w-0 flex-1 space-y-1.5">
                                        <p className="text-[10px] text-text-muted tabular-numbers">
                                          {entry.photo.width && entry.photo.height
                                            ? `${entry.photo.width}×${entry.photo.height} px · บีบอัดพร้อมบันทึก`
                                            : 'บีบอัดพร้อมบันทึก'}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <label
                                            className={`inline-flex items-center gap-1 px-2 py-1 border border-gold-border/35 bg-surface-elevated rounded-sm text-[11px] text-heading transition-colors ${
                                              uploadingCareerPhotoId === entry.id
                                                ? 'opacity-50 cursor-not-allowed'
                                                : 'hover:border-gold hover:text-accent cursor-pointer'
                                            }`}
                                          >
                                            <span>
                                              {uploadingCareerPhotoId === entry.id
                                                ? 'กำลังอัปโหลด...'
                                                : 'เปลี่ยนรูป'}
                                            </span>
                                            <input
                                              type="file"
                                              accept="image/*"
                                              disabled={uploadingCareerPhotoId === entry.id}
                                              className="sr-only"
                                              onChange={(e) => {
                                                const files = e.target.files;
                                                void handleSetCareerPhoto(idx, files);
                                                e.target.value = '';
                                              }}
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveCareerPhoto(idx)}
                                            className="inline-flex items-center gap-1 px-2 py-1 border border-error/25 text-error rounded-sm hover:bg-error-bg text-[11px] cursor-pointer"
                                          >
                                            <Trash size={11} />
                                            <span>ลบรูป</span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Section D: Achievements & Awards */}
                      <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-semibold text-heading">
                            <Trophy size={16} weight="light" className="text-gold-text" />
                            <span>ผลงานและรางวัล ({achievementsDraft.length}/50)</span>
                          </div>
                          <button
                            type="button"
                            onClick={handleAddAchievement}
                            disabled={achievementsDraft.length >= 50}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover disabled:opacity-50 text-[11px] font-medium"
                          >
                            <Plus size={13} weight="bold" />
                            <span>เพิ่มผลงาน / รางวัล</span>
                          </button>
                        </div>

                        {achievementsDraft.length === 0 ? (
                          <p className="text-[11px] text-text-muted py-2">
                            ยังไม่มีรายการผลงาน / รางวัล
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {achievementsDraft.map((ach, idx) => (
                              <div
                                key={ach.id}
                                className="p-3.5 bg-surface-elevated border border-gold-border/25 rounded-sm space-y-2.5"
                              >
                                <div className="flex items-center justify-between border-b border-gold-border/15 pb-1.5">
                                  <span className="font-semibold text-heading text-[11px]">
                                    รางวัลที่ {idx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAchievement(idx)}
                                    className="p-1 text-error border border-error/25 rounded-sm hover:bg-error-bg"
                                  >
                                    <Trash size={12} />
                                  </button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-medium text-heading mb-1">
                                      ปีที่ได้รับ (พ.ศ.) *
                                    </label>
                                    <input
                                      type="number"
                                      min={2400}
                                      max={2700}
                                      value={ach.yearTH}
                                      onChange={(e) =>
                                        handleUpdateAchievementField(idx, 'yearTH', e.target.value)
                                      }
                                      className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold font-mono"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-medium text-heading mb-1">
                                      ระดับรางวัล
                                    </label>
                                    <select
                                      value={ach.level}
                                      onChange={(e) =>
                                        handleUpdateAchievementField(idx, 'level', e.target.value)
                                      }
                                      className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                                    >
                                      {ACHIEVEMENT_LEVEL_OPTIONS.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>

                                {editLang === 'th' ? (
                                  <div className="space-y-2">
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        ชื่อรางวัล / ผลงาน (ไทย) *
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={300}
                                        value={ach.titleTh}
                                        onChange={(e) =>
                                          handleUpdateAchievementField(
                                            idx,
                                            'titleTh',
                                            e.target.value
                                          )
                                        }
                                        placeholder="เช่น รางวัลครูที่ปรึกษาดีเด่น"
                                        className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        หมายเหตุ / หน่วยงานผู้มอบ (ไทย — ไม่บังคับ)
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={500}
                                        value={ach.noteTh}
                                        onChange={(e) =>
                                          handleUpdateAchievementField(
                                            idx,
                                            'noteTh',
                                            e.target.value
                                          )
                                        }
                                        placeholder="เช่น โรงเรียนสาธิตมหาวิทยาลัยพะเยา"
                                        className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    {!ach.titleTh.trim() && (
                                      <p className="text-[11px] text-warning bg-warning-bg/70 border border-warning/30 px-2.5 py-1.5 rounded-sm flex flex-wrap items-center justify-between gap-2">
                                        <span>รางวัลนี้ยังไม่ได้กรอกชื่อรางวัลภาษาไทย (จำเป็นต้องกรอกก่อนบันทึก)</span>
                                        <button
                                          type="button"
                                          onClick={() => setEditLang('th')}
                                          className="underline font-semibold text-heading cursor-pointer"
                                        >
                                          สลับไปกรอกภาษาไทย
                                        </button>
                                      </p>
                                    )}
                                    <div>
                                      <label className="block text-[11px] font-medium text-heading mb-1">
                                        Award / Achievement Title (English)
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={300}
                                        value={ach.titleEn}
                                        onChange={(e) =>
                                          handleUpdateAchievementField(
                                            idx,
                                            'titleEn',
                                            e.target.value
                                          )
                                        }
                                        placeholder="e.g. Outstanding Advisor Award"
                                        className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                      />
                                    </div>
                                      <div>
                                        <label className="block text-[11px] font-medium text-heading mb-1">
                                          Issuing Body / Note (English)
                                        </label>
                                        <input
                                          type="text"
                                          maxLength={500}
                                          value={ach.noteEn}
                                          onChange={(e) =>
                                            handleUpdateAchievementField(
                                              idx,
                                              'noteEn',
                                              e.target.value
                                            )
                                          }
                                          className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {/* 1 photo per achievement */}
                                  <div className="pt-2 border-t border-gold-border/15 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-[11px] font-medium text-heading inline-flex items-center gap-1.5">
                                        <Images size={13} weight="light" className="text-gold-text" />
                                        <span>รูปภาพประกอบรางวัล (ไม่บังคับ · สูงสุด 1 รูป)</span>
                                      </span>
                                      {!ach.photo?.url && (
                                        <label
                                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 border border-gold-border/35 bg-surface rounded-sm text-[11px] font-medium text-heading transition-colors ${
                                            uploadingAchievementPhotoId === ach.id
                                              ? 'opacity-50 cursor-not-allowed'
                                              : 'hover:border-gold hover:text-accent cursor-pointer'
                                          }`}
                                        >
                                          <Plus size={11} weight="bold" />
                                          <span>
                                            {uploadingAchievementPhotoId === ach.id
                                              ? 'กำลังบีบอัดรูป...'
                                              : 'เพิ่มรูปภาพรางวัล (1 รูป)'}
                                          </span>
                                          <input
                                            type="file"
                                            accept="image/*"
                                            disabled={uploadingAchievementPhotoId === ach.id}
                                            className="sr-only"
                                            onChange={(e) => {
                                              const files = e.target.files;
                                              void handleSetAchievementPhoto(idx, files);
                                              e.target.value = '';
                                            }}
                                          />
                                        </label>
                                      )}
                                    </div>

                                    {achievementPhotoError[ach.id] && (
                                      <p className="text-[11px] text-error bg-error-bg/70 border border-error/25 px-2.5 py-1.5 rounded-sm">
                                        {achievementPhotoError[ach.id]}
                                      </p>
                                    )}

                                    {ach.photo?.url && (
                                      <div className="flex items-center gap-3 p-2 bg-surface border border-gold-border/25 rounded-sm">
                                        <div className="w-20 h-16 shrink-0 rounded-sm overflow-hidden bg-bg-alt border border-gold-border/20">
                                          <img
                                            src={ach.photo.url}
                                            alt={ach.photo.alt || ach.titleTh || 'ภาพประกอบรางวัล'}
                                            className="w-full h-full object-cover"
                                          />
                                        </div>
                                        <div className="min-w-0 flex-1 space-y-1.5">
                                          <p className="text-[10px] text-text-muted tabular-numbers">
                                            {ach.photo.width && ach.photo.height
                                              ? `${ach.photo.width}×${ach.photo.height} px · บีบอัดพร้อมบันทึก`
                                              : 'บีบอัดพร้อมบันทึก'}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <label
                                              className={`inline-flex items-center gap-1 px-2 py-1 border border-gold-border/35 bg-surface-elevated rounded-sm text-[11px] text-heading transition-colors ${
                                                uploadingAchievementPhotoId === ach.id
                                                  ? 'opacity-50 cursor-not-allowed'
                                                  : 'hover:border-gold hover:text-accent cursor-pointer'
                                              }`}
                                            >
                                              <span>
                                                {uploadingAchievementPhotoId === ach.id
                                                  ? 'กำลังอัปโหลด...'
                                                  : 'เปลี่ยนรูป'}
                                              </span>
                                              <input
                                                type="file"
                                                accept="image/*"
                                                disabled={uploadingAchievementPhotoId === ach.id}
                                                className="sr-only"
                                                onChange={(e) => {
                                                  const files = e.target.files;
                                                  void handleSetAchievementPhoto(idx, files);
                                                  e.target.value = '';
                                                }}
                                              />
                                            </label>
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveAchievementPhoto(idx)}
                                              className="inline-flex items-center gap-1 px-2 py-1 border border-error/25 text-error rounded-sm hover:bg-error-bg text-[11px] cursor-pointer"
                                            >
                                              <Trash size={11} />
                                              <span>ลบรูป</span>
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                      {/* Section E: Tag Editors (AdviseOn & Skills) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* AdviseOn */}
                        <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                          <div className="font-semibold text-heading">
                            เรื่องที่ให้คำปรึกษาได้ ({adviseOnDraft.length}/30)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {adviseOnDraft.map((tag, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-elevated border border-gold-border/30 rounded-sm text-[11px] text-heading"
                              >
                                <span>
                                  {tag.th}
                                  {tag.en ? ` (${tag.en})` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag('adviseOn', idx)}
                                  className="text-error hover:opacity-75 font-bold"
                                  aria-label={`ลบ ${tag.th}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              maxLength={150}
                              value={newAdviseTh}
                              onChange={(e) => setNewAdviseTh(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTag('adviseOn');
                                }
                              }}
                              placeholder="หัวข้อภาษาไทย (เช่น การเขียนโครงการ)"
                              className="w-full px-2.5 py-2 text-xs bg-surface-elevated/60 border border-gold-border/35 rounded-sm text-heading placeholder:text-text-subtle/70 focus:outline-none focus:border-brand"
                            />
                            <div className="flex gap-2">
                              <input
                                type="text"
                                maxLength={150}
                                value={newAdviseEn}
                                onChange={(e) => setNewAdviseEn(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddTag('adviseOn');
                                  }
                                }}
                                placeholder="English label (ไม่บังคับ)"
                                className="flex-1 px-2.5 py-2 text-xs bg-surface-elevated/60 border border-gold-border/35 rounded-sm text-heading placeholder:text-text-subtle/70 focus:outline-none focus:border-brand"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddTag('adviseOn')}
                                disabled={!newAdviseTh.trim() || adviseOnDraft.length >= 30}
                                className="px-3 py-1 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover disabled:opacity-50 text-[11px]"
                              >
                                + เพิ่ม
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Skills */}
                        <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                          <div className="font-semibold text-heading">
                            ทักษะและความเชี่ยวชาญ ({skillsDraft.length}/30)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {skillsDraft.map((tag, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-elevated border border-gold-border/30 rounded-sm text-[11px] text-heading"
                              >
                                <span>
                                  {tag.th}
                                  {tag.en ? ` (${tag.en})` : ''}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag('skills', idx)}
                                  className="text-error hover:opacity-75 font-bold"
                                  aria-label={`ลบ ${tag.th}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              maxLength={150}
                              value={newSkillTh}
                              onChange={(e) => setNewSkillTh(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTag('skills');
                                }
                              }}
                              placeholder="ทักษะภาษาไทย (เช่น การนิเทศโครงการ)"
                              className="w-full px-2.5 py-2 text-xs bg-surface-elevated/60 border border-gold-border/35 rounded-sm text-heading placeholder:text-text-subtle/70 focus:outline-none focus:border-brand"
                            />
                            <div className="flex gap-2">
                              <input
                                type="text"
                                maxLength={150}
                                value={newSkillEn}
                                onChange={(e) => setNewSkillEn(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddTag('skills');
                                  }
                                }}
                                placeholder="English label (ไม่บังคับ)"
                                className="flex-1 px-2.5 py-2 text-xs bg-surface-elevated/60 border border-gold-border/35 rounded-sm text-heading placeholder:text-text-subtle/70 focus:outline-none focus:border-brand"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddTag('skills')}
                                disabled={!newSkillTh.trim() || skillsDraft.length >= 30}
                                className="px-3 py-1 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover disabled:opacity-50 text-[11px]"
                              >
                                + เพิ่ม
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Section F: Social Contacts (Strict Allowlist + Consent Gate) */}
                      <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-heading">
                            ช่องทางติดต่อส่วนตัว (เฉพาะที่อนุญาต)
                          </span>
                          {!publishContacts && (
                            <span className="text-[11px] text-warning font-medium">
                              ปิดการแสดงผลอยู่ (ต้องติ๊ก &quot;ยินยอมแสดงโซเชียลมีเดียส่วนตัว&quot; ด้านบนก่อนบันทึก)
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {CONTACT_PLATFORMS.map((p) => {
                            const val = contactsDraft[p.key] || '';
                            const invalid =
                              publishContacts &&
                              val.trim().length > 0 &&
                              !sanitizeSocialContact(p.key, val);
                            return (
                              <div key={p.key}>
                                <label className="block text-[11px] font-medium text-heading mb-1">
                                  {p.label}
                                </label>
                                <input
                                  type="text"
                                  disabled={!publishContacts}
                                  maxLength={250}
                                  value={val}
                                  onChange={(e) => {
                                    setProfileTouched(true);
                                    markFormDirty();
                                    setContactsDraft((prev) => ({
                                      ...prev,
                                      [p.key]: e.target.value,
                                    }));
                                  }}
                                  placeholder={p.placeholder}
                                  className={`w-full border bg-surface-elevated text-text px-2.5 py-2 rounded-sm focus:outline-none disabled:opacity-50 ${
                                    invalid
                                      ? 'border-error text-error'
                                      : 'border-gold-border/35 focus:border-gold'
                                  }`}
                                />
                                {invalid && (
                                  <p className="text-[10px] text-error mt-0.5">
                                    รูปแบบ URL หรือชื่อผู้ใช้ไม่ถูกต้อง
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </form>

            {/* Pinned Modal Footer (always visible without scrolling) */}
            <div className="shrink-0 border-t border-gold-border/20 bg-surface-elevated px-6 py-3.5 space-y-2.5 text-xs">
              {formError && (
                <div className="p-2.5 bg-error-bg border-l-2 border-error text-xs text-error flex items-start gap-2 rounded-r-sm">
                  <Warning size={15} weight="bold" className="shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {role === 'advisor' && modalTab === 'basic' && (
                    <button
                      type="button"
                      onClick={() => setModalTab('profile')}
                      className="px-3.5 py-2 border border-gold-border/40 text-accent hover:bg-brand-soft/40 rounded-sm transition-colors text-xs font-medium cursor-pointer"
                    >
                      ถัดไป: กรอกประวัติโดยละเอียด →
                    </button>
                  )}

                  {autoSaveStatus === 'saving' && (
                    <span className="text-[11px] text-text-muted">
                      กำลังบันทึกความคืบหน้าอัตโนมัติ...
                    </span>
                  )}
                  {autoSaveStatus === 'saved' && lastAutoSavedAt && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-success font-medium">
                      <Check size={12} weight="bold" />
                      <span>
                        บันทึกความคืบหน้าอัตโนมัติแล้ว · {formatDraftClock(lastAutoSavedAt)} น.
                      </span>
                    </span>
                  )}
                  {autoSaveStatus === 'error' && (
                    <span className="text-[11px] text-warning">
                      ไม่สามารถบันทึกความคืบหน้าลงเครื่องนี้ได้
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt transition-colors cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    form="admin-people-form"
                    disabled={saving || profileLoading}
                    className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {saving ? 'กำลังบันทึก...' : editingItem ? 'ยืนยัน' : 'บันทึก'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Preview Drawer */}
      {showProfilePreview && previewData && (
        <PersonProfileDrawer
          mode="drawer"
          isPreview
          zIndexClassName="z-[70]"
          person={previewData.person}
          profile={previewData.profile}
          groupLabel={
            advisorType === 'student'
              ? '๐๒ ที่ปรึกษาฝ่ายนักเรียน · ผู้มีประสบการณ์'
              : '๐๑ ที่ปรึกษาฝ่ายครู'
          }
          onClose={() => setShowProfilePreview(false)}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-gold-border/50 rounded-sm max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-serif text-lg font-semibold text-heading">ยืนยันการลบข้อมูล</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              คุณแน่ใจว่าต้องการลบข้อมูล{' '}
              <span className="font-semibold text-heading">{deleteTarget.name}</span>{' '}
              หรือไม่? การลบไม่สามารถกู้คืนได้ (รวมถึงประวัติโดยละเอียดหากมี)
            </p>
            <div className="flex justify-end gap-3 pt-3 border-t border-gold-border/20">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={saving}
                className="px-4 py-2 border border-gold-border/30 bg-surface-elevated text-xs text-text rounded-sm hover:bg-bg-alt transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void performDelete(deleteTarget.id)}
                className="px-5 py-2 bg-error text-brand-contrast text-xs font-medium rounded-sm hover:opacity-90 disabled:opacity-60 transition-opacity"
              >
                {saving ? 'กำลังลบ...' : 'ยืนยัน'}
              </button>
            </div>
          </div>
        </div>
      )}

      <SuccessFeedbackModal
        open={!!successModalTitle}
        title={successModalTitle}
        onClose={() => setSuccessModalTitle('')}
      />
    </div>
  );
};
