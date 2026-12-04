/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Timestamp } from 'firebase/firestore';

export interface ImageAsset {
  url: string;
  width?: number;
  height?: number;
  alt: string;
}

export type NewsCategory = 'pr' | 'activity' | 'regulation' | 'order' | 'knowledge' | 'video';

export type RegulationSubType = 'bylaw' | 'rule' | 'order' | 'announcement';

export interface NewsAttachment {
  name: string;
  url: string;
}

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'tiktok' | 'other';

export interface SocialMediaLink {
  platform: SocialPlatform;
  url: string;
  label?: string;
  labelEn?: string;
}

export interface NewsItem {
  id?: string;
  title: string;
  titleEn?: string;
  slug: string;
  category: NewsCategory;
  regulationType?: RegulationSubType;
  excerpt: string;
  excerptEn?: string;
  content: string; // เนื้อหา Tiptap HTML ภาษาไทย
  contentEn?: string; // เนื้อหา Tiptap HTML ภาษาอังกฤษ (ไม่บังคับ)
  coverImage?: ImageAsset;
  coverUrl?: string; // รองรับข้อมูลเดิม
  gallery?: ImageAsset[];
  galleryUrls?: string[];
  attachments?: NewsAttachment[];
  videoUrl?: string;
  socialLinks?: SocialMediaLink[];
  published: boolean;
  pinned: boolean;
  views: number;
  createdAt: string;
  updatedAt: string;
}

export type EventType = 'sport' | 'academic' | 'art' | 'volunteer' | 'meeting';

export interface EventItem {
  id?: string;
  title: string;
  titleEn?: string;
  description: string;
  descriptionEn?: string;
  type: EventType;
  location: string;
  locationEn?: string;
  startAt: string; // ISO date string
  endAt?: string;
  allDay: boolean;
  coverImage?: ImageAsset;
  coverUrl?: string;
  published: boolean;
}

export type DownloadAudience = 'student' | 'staff';

export type DownloadCategory =
  | DownloadAudience
  | 'order'
  | 'announcement'
  | 'regulation'
  | 'official_letter'
  | 'meeting_report'
  | 'project_report'
  | 'finance'
  | 'form'
  | 'manual'
  | 'other';
export type FileExtensionType = 'pdf' | 'docx' | 'xlsx';

export interface DownloadItem {
  id?: string;
  title: string;
  titleEn?: string;
  category: DownloadCategory;
  fileType: FileExtensionType;
  fileUrl: string;
  fileName?: string;
  fileSize?: number;
  isChunked?: boolean;
  chunkCount?: number;
  downloads: number;
  createdAt: string;
}

export interface BannerItem {
  id?: string;
  title: string;
  titleEn?: string;
  subtitle?: string;
  subtitleEn?: string;
  imageUrl: string;
  linkUrl?: string;
  order: number;
  active: boolean;
  createdAt: string;
}

export type PersonRole = 'board' | 'advisor' | 'president';

export type AdvisorGroup = 'executive' | 'teacher' | 'experienced_student';

export type AdvisorType = 'teacher' | 'student';

export type ProfileLevel =
  | 'school'
  | 'district'
  | 'province'
  | 'region'
  | 'national'
  | 'international';

export interface CareerEntry {
  id: string;
  fromYearTH: number;
  toYearTH?: number;
  role: L10n;
  organization: L10n;
  description?: L10n;
  highlights?: L10n[];
  photoMediaId?: string;
  photo?: ImageAsset;
}

export interface Achievement {
  id: string;
  title: L10n;
  yearTH: number;
  level?: ProfileLevel;
  note?: L10n;
  photoMediaId?: string;
  photo?: ImageAsset;
}

export interface PersonProfileMedia {
  id?: string;
  personId: string;
  achievementId?: string;
  careerId?: string;
  photo: ImageAsset;
  order: number;
  updatedAt: Timestamp | string;
}

export interface PersonProfileConsent {
  publishProfile: boolean;
  publishContacts: boolean;
  basis: 'self' | 'admin_recorded';
  consentedAt: Timestamp | string;
}

export interface PersonProfile {
  personId: string;
  bio?: L10n;
  quote?: L10n;
  sinceYearTH?: number;
  galleryPhotoIds?: string[];
  galleryPhotos?: ImageAsset[];
  career: CareerEntry[];
  achievements: Achievement[];
  adviseOn: L10n[];
  skills: L10n[];
  contacts?: AlumniContacts;
  consent: PersonProfileConsent;
  published: boolean;
  updatedAt: Timestamp | string;
}

export interface PersonProfileConsentPrivate {
  evidenceNote?: string;
  updatedAt?: Timestamp | string;
}

export interface PersonItem {
  id?: string;
  name: string;
  nameEn?: string;
  role: PersonRole;
  advisorGroup?: AdvisorGroup;
  advisorType?: AdvisorType;
  headline?: L10n;
  hasProfile?: boolean;
  experienceYears?: number;
  position: string;
  positionEn?: string;
  grade?: string; // เช่น มัธยมศึกษาปีที่ 6/1
  gradeEn?: string; // เช่น M.6/1
  yearTH: string; // เช่น 2569
  photo?: ImageAsset;
  photoUrl?: string;
  quote?: string;
  quoteEn?: string;
  order: number;
  archived?: boolean;
  archivedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ComplaintType = 'complaint' | 'corruption' | 'inquiry' | 'suggestion' | 'compliment' | 'other';
export type ComplaintStatus = 'received' | 'considering' | 'in_progress' | 'resolved';

export interface PublicReply {
  text: string;
  at: string; // ISO timestamp
  by?: string;
}

export interface ComplaintItem {
  id?: string; // tracking code, e.g. SC-2569-ABCDEF
  trackingCode: string;
  type: ComplaintType;
  title: string;
  body: string;
  location?: string;
  anonymous: boolean;
  reporterUid?: string;
  status: ComplaintStatus;
  publicReplies?: PublicReply[];
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintPrivateContact {
  name?: string;
  gradeClass?: string;
  contactMethod?: string; // email, line, phone
}

export interface ComplaintPrivateAttachment {
  images: ImageAsset[];
}

export type AdminRole = 'super_admin' | 'admin' | 'editor' | 'discipline';

export interface AdminUser {
  email: string;
  displayName: string;
  role: AdminRole;
  active: boolean;
  addedBy: string;
  addedAt: string;
}

export type AuditLogAction =
  | 'grant'
  | 'change_role'
  | 'revoke'
  | 'create'
  | 'edit'
  | 'delete'
  | 'merge'
  | 'purge_year'
  | 'purge_sample'
  | 'update_settings';

export interface AuditLogItem {
  id?: string;
  module?: 'admin' | 'discipline';
  action: AuditLogAction;
  targetEmail?: string;
  targetId?: string;
  summary?: string;
  fromRole?: string;
  toRole?: string;
  byEmail: string;
  at: string;
}

export interface ContactMessage {
  id?: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface ServiceLink {
  title: string;
  titleEn?: string;
  description: string;
  descriptionEn?: string;
  url: string;
  external: boolean;
}

export interface SiteContactInfo {
  address?: string;
  addressEn?: string;
  phone?: string;
  email?: string;
  facebook?: string;
  facebookEn?: string;
  facebookUrl?: string;
}

export interface ComplaintStatsSummary {
  total: number;
  inProgress: number;
  resolved: number;
}

export interface SiteSettings {
  academicYearTH?: string;
  presidentHeadline?: string;
  presidentHeadlineEn?: string;
  presidentMessage?: string;
  presidentMessageEn?: string;
  ticker: string[];
  tickerEn?: string[];
  links: ServiceLink[];
  contactInfo?: SiteContactInfo;
  totalVisits: number;
  complaintStats?: ComplaintStatsSummary;
  statsOverride?: {
    complaintsCount?: number;
    eventsCount?: number;
  };
}

export interface L10n {
  th: string;
  en?: string;
}

export interface Cohort {
  id?: string;
  number: number;
  name: L10n;
  graduationYearTH: string;
  classrooms: string[];
  cover?: ImageAsset;
  motto?: L10n;
  youtubeUrl?: string;
  youtubeId?: string;
  videoTitle?: L10n;
  memberCount?: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AlumniContactPlatform = 'instagram' | 'facebook' | 'line' | 'tiktok';

export interface AlumniContacts {
  instagram?: string;
  facebook?: string;
  line?: string;
  tiktok?: string;
}

export type AlumniConsentBasis = 'self' | 'admin_recorded' | 'school_record_pending_review';

export interface AlumniConsent {
  publishProfile: boolean;
  publishContacts: boolean;
  guardianConsent?: boolean;
  basis: AlumniConsentBasis;
  evidenceNote?: string;
  consentedAt: string;
}

export type AlumniStatus = 'pending' | 'approved' | 'rejected';

export interface Alumni {
  id?: string;
  cohortId: string;
  classroom: string;
  classroomM3?: string;
  prefix: L10n;
  firstName: L10n;
  lastName: L10n;
  nickname?: L10n | string;
  photoThen?: ImageAsset;
  photoNow?: ImageAsset;
  contacts: AlumniContacts;
  consent: AlumniConsent;
  status: AlumniStatus;
  published: boolean;
  submittedBy: 'admin' | 'alumni';
  referenceCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface AlumniPrivateSubmission {
  alumniId: string;
  studentId?: string;
  phone?: string;
  email?: string;
  submittedAt: string;
}

export type AlumniRequestType = 'edit' | 'remove' | 'withdraw_consent' | 'add_missing';
export type AlumniRequestStatus = 'pending' | 'in_review' | 'completed' | 'rejected';

export interface AlumniRequest {
  id?: string;
  referenceCode: string;
  type: AlumniRequestType;
  targetAlumniId?: string;
  cohortNumber?: number;
  requesterName: string;
  requesterContact: string;
  details: string;
  status: AlumniRequestStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type SongCategory = 'anthem' | 'university' | 'organization' | 'other';

export interface SongItem {
  id?: string;
  title: L10n;
  credits?: L10n;
  description?: L10n;
  lyrics?: L10n;
  youtubeUrl?: string;
  youtubeId?: string;
  category: SongCategory;
  featured: boolean;
  order: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LateStudentPrefix = 'เด็กชาย' | 'เด็กหญิง' | 'นาย' | 'นางสาว';

export interface LateStudent {
  id?: string;
  prefix: LateStudentPrefix;
  firstName: string;
  lastName: string;
  nameKey: string;
  lastLevel: number;
  lastRoom: number;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}

export interface LateStudentSnapshot {
  prefix: LateStudentPrefix;
  firstName: string;
  lastName: string;
  level: number;
  room: number;
}

export interface LateRecord {
  id?: string;
  studentId: string;
  studentSnapshot: LateStudentSnapshot;
  /** Gregorian ISO date YYYY-MM-DD */
  date: string;
  /** Buddhist Era month key YYYY-MM (e.g. "2569-11") */
  monthKey: string;
  /** Buddhist Era academic year (e.g. 2569) */
  academicYearTH: number;
  /** 1-based sequential offense count within the academic year */
  seq: number;
  note?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}

export interface DisciplineRule {
  /** Starting offense number (inclusive), e.g. 1, 2, 3, 4 */
  fromNo: number;
  measureText: string;
  /** Behavior score deduction points (0 = none). ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน */
  points: number;
  guardianMustAttend: boolean;
}

export interface DisciplineAcademicYearStart {
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
}

export interface DisciplineSettings {
  /** Cutoff time in HH:mm (24h), e.g. "07:50" */
  cutoffTime: string;
  academicYearStart: DisciplineAcademicYearStart;
  /** Supported secondary grade levels, e.g. [1, 2, 3, 4, 5, 6] */
  levels: number[];
  maxRoom: number;
  /** ตรวจตัวเลขคะแนนกับระเบียบฉบับจริงก่อนใช้งาน */
  rules: DisciplineRule[];
  reportTitle: string;
  updatedAt?: string;
  updatedBy?: string;
}
