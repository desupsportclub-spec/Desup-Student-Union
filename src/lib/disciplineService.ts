/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AuditLogAction,
  DisciplineSettings,
  LateRecord,
  LateStudent,
  LateStudentPrefix,
} from '../types';
import {
  academicYearOf,
  computeRecountUpdates,
  DEFAULT_DISCIPLINE_SETTINGS,
  formatClassShort,
  formatThaiDisplayDate,
  getTodayISODate,
  levenshtein,
  monthKeyOf,
  nameKeyOf,
  normalizeThaiName,
  resolveDisciplineRule,
  thaiMonthFull,
} from './disciplineUtils';

const SETTINGS_DOC_PATH = 'settings/discipline';
const STUDENTS_CACHE_TTL_MS = 5 * 60_000;

let cachedSettings: { data: DisciplineSettings; fetchedAt: number } | null = null;
let cachedStudents: { data: LateStudent[]; fetchedAt: number } | null = null;

function mergeWithDefaultSettings(raw?: Partial<DisciplineSettings> | null): DisciplineSettings {
  if (!raw) {
    return {
      ...DEFAULT_DISCIPLINE_SETTINGS,
      academicYearStart: { ...DEFAULT_DISCIPLINE_SETTINGS.academicYearStart },
      levels: [...DEFAULT_DISCIPLINE_SETTINGS.levels],
      rules: DEFAULT_DISCIPLINE_SETTINGS.rules.map((r) => ({ ...r })),
    };
  }
  const levels =
    Array.isArray(raw.levels) && raw.levels.length > 0
      ? raw.levels.filter((n) => Number.isInteger(n) && n >= 1 && n <= 6).sort((a, b) => a - b)
      : [...DEFAULT_DISCIPLINE_SETTINGS.levels];

  const rules =
    Array.isArray(raw.rules) && raw.rules.length > 0
      ? [...raw.rules].sort((a, b) => a.fromNo - b.fromNo)
      : DEFAULT_DISCIPLINE_SETTINGS.rules.map((r) => ({ ...r }));

  return {
    cutoffTime:
      typeof raw.cutoffTime === 'string' && /^\d{2}:\d{2}$/.test(raw.cutoffTime)
        ? raw.cutoffTime
        : DEFAULT_DISCIPLINE_SETTINGS.cutoffTime,
    academicYearStart: {
      month:
        raw.academicYearStart &&
        Number.isInteger(raw.academicYearStart.month) &&
        raw.academicYearStart.month >= 1 &&
        raw.academicYearStart.month <= 12
          ? raw.academicYearStart.month
          : DEFAULT_DISCIPLINE_SETTINGS.academicYearStart.month,
      day:
        raw.academicYearStart &&
        Number.isInteger(raw.academicYearStart.day) &&
        raw.academicYearStart.day >= 1 &&
        raw.academicYearStart.day <= 31
          ? raw.academicYearStart.day
          : DEFAULT_DISCIPLINE_SETTINGS.academicYearStart.day,
    },
    levels: levels.length > 0 ? levels : [...DEFAULT_DISCIPLINE_SETTINGS.levels],
    maxRoom:
      typeof raw.maxRoom === 'number' && Number.isInteger(raw.maxRoom) && raw.maxRoom >= 1 && raw.maxRoom <= 50
        ? raw.maxRoom
        : DEFAULT_DISCIPLINE_SETTINGS.maxRoom,
    rules,
    reportTitle:
      typeof raw.reportTitle === 'string' && raw.reportTitle.trim().length > 0
        ? raw.reportTitle.trim()
        : DEFAULT_DISCIPLINE_SETTINGS.reportTitle,
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    ...(raw.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

export function getCachedDisciplineSettingsSync(): DisciplineSettings | null {
  return cachedSettings?.data || null;
}

export function invalidateDisciplineSettingsCache(): void {
  cachedSettings = null;
}

/**
 * โหลดการตั้งค่าฝ่ายวินัยจาก settings/discipline (ถ้ายังไม่มีเอกสารจะคืนค่าเริ่มต้น)
 */
export async function loadDisciplineSettings(forceRefresh = false): Promise<DisciplineSettings> {
  if (
    !forceRefresh &&
    cachedSettings &&
    Date.now() - cachedSettings.fetchedAt < STUDENTS_CACHE_TTL_MS
  ) {
    return cachedSettings.data;
  }

  try {
    const snap = await getDoc(doc(db, 'settings', 'discipline'));
    const data = snap.exists()
      ? mergeWithDefaultSettings(snap.data() as Partial<DisciplineSettings>)
      : mergeWithDefaultSettings(null);
    cachedSettings = { data, fetchedAt: Date.now() };
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, SETTINGS_DOC_PATH);
  }
}

/**
 * บันทึกการตั้งค่า settings/discipline (เฉพาะ super_admin)
 */
export async function saveDisciplineSettings(
  settings: DisciplineSettings,
  byEmail: string
): Promise<DisciplineSettings> {
  const nowISO = new Date().toISOString();
  const normalized = mergeWithDefaultSettings({
    ...settings,
    updatedAt: nowISO,
    updatedBy: byEmail.toLowerCase(),
  });

  try {
    await setDoc(doc(db, 'settings', 'discipline'), normalized);
    cachedSettings = { data: normalized, fetchedAt: Date.now() };
    await logDisciplineAudit({
      action: 'update_settings',
      targetId: 'discipline',
      summary: `อัปเดตตั้งค่าฝ่ายวินัย (เวลาสาย ${normalized.cutoffTime} น., ${normalized.rules.length} มาตรการ)`,
      byEmail,
    });
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, SETTINGS_DOC_PATH);
  }
}

export function getCachedLateStudentsSync(): LateStudent[] | null {
  return cachedStudents?.data || null;
}

export function replaceCachedLateStudents(students: LateStudent[]): void {
  cachedStudents = { data: students, fetchedAt: Date.now() };
}

export function invalidateLateStudentsCache(): void {
  cachedStudents = null;
}

/**
 * โหลดทะเบียนนักเรียนที่เคยบันทึกทั้งหมดครั้งเดียวต่อเซสชัน (แคช SWR)
 */
export async function loadAllLateStudents(forceRefresh = false): Promise<LateStudent[]> {
  if (
    !forceRefresh &&
    cachedStudents &&
    Date.now() - cachedStudents.fetchedAt < STUDENTS_CACHE_TTL_MS
  ) {
    return cachedStudents.data;
  }

  try {
    const snap = await getDocs(collection(db, 'lateStudents'));
    const list: LateStudent[] = [];
    snap.forEach((d) => {
      list.push({ id: d.id, ...(d.data() as Omit<LateStudent, 'id'>) });
    });
    list.sort((a, b) => a.nameKey.localeCompare(b.nameKey, 'th'));
    cachedStudents = { data: list, fetchedAt: Date.now() };
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lateStudents');
  }
}

/**
 * ค้นหานักเรียนที่ nameKey ตรงกันทุกตัวอักษร
 */
export function findExactStudentsByName(
  students: LateStudent[],
  firstName: string,
  lastName: string
): LateStudent[] {
  const key = nameKeyOf(firstName, lastName);
  if (!key) return [];
  return students.filter((s) => s.nameKey === key);
}

/**
 * ค้นหานักเรียนที่ชื่อ+นามสกุลคล้ายกัน (Levenshtein distance <= maxDistance และไม่ตรงเป๊ะ)
 */
export function findSimilarStudentsByName(
  students: LateStudent[],
  firstName: string,
  lastName: string,
  maxDistance = 2
): Array<{ student: LateStudent; distance: number }> {
  const key = nameKeyOf(firstName, lastName);
  if (!key || key.length < 3) return [];

  const matches: Array<{ student: LateStudent; distance: number }> = [];
  for (const student of students) {
    if (!student.nameKey || student.nameKey === key) continue;
    const dist = levenshtein(key, student.nameKey);
    if (dist > 0 && dist <= maxDistance) {
      matches.push({ student, distance: dist });
    }
  }
  matches.sort((a, b) => a.distance - b.distance);
  return matches;
}

/**
 * คำนวณลำดับครั้ง (seq = 1, 2, 3...) ใหม่สำหรับนักเรียน 1 คน ในปีการศึกษาที่ระบุ
 * อ่านเรคอร์ดทั้งหมดของนักเรียนคนนั้นในปีการศึกษานั้น เรียงตาม date แล้ว createdAt
 * และเขียนกลับเฉพาะเอกสารที่ seq เปลี่ยนภายใน Firestore transaction (หรือ batch หากเกิน 450)
 *
 * ใช้ single-field equality query `where('studentId', '==', studentId)` เพื่อไม่ต้องพึ่ง composite index
 */
export async function recountStudentYear(
  studentId: string,
  academicYearTH: number
): Promise<LateRecord[]> {
  if (!studentId) return [];

  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('studentId', '==', studentId))
    );

    const yearDocIds: string[] = [];
    const initialRecords: LateRecord[] = [];
    snap.forEach((d) => {
      const data = d.data() as Omit<LateRecord, 'id'>;
      if (data.academicYearTH === academicYearTH) {
        yearDocIds.push(d.id);
        initialRecords.push({ id: d.id, ...data });
      }
    });

    if (yearDocIds.length === 0) return [];

    const nowISO = new Date().toISOString();

    if (yearDocIds.length <= 450) {
      return await runTransaction(db, async (tx) => {
        const freshRecords: LateRecord[] = [];
        for (const id of yearDocIds) {
          const ref = doc(db, 'lateRecords', id);
          const freshSnap = await tx.get(ref);
          if (!freshSnap.exists()) continue;
          const data = freshSnap.data() as Omit<LateRecord, 'id'>;
          if (data.studentId === studentId && data.academicYearTH === academicYearTH) {
            freshRecords.push({ id: freshSnap.id, ...data });
          }
        }

        const { sorted, changed } = computeRecountUpdates(freshRecords);
        for (const item of changed) {
          tx.update(doc(db, 'lateRecords', item.id), {
            seq: item.nextSeq,
            updatedAt: nowISO,
          });
        }
        return sorted;
      });
    }

    // Fallback for extremely large histories (> 450 docs for 1 student in 1 year)
    const { sorted, changed } = computeRecountUpdates(initialRecords);
    const CHUNK_SIZE = 450;
    for (let i = 0; i < changed.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = changed.slice(i, i + CHUNK_SIZE);
      for (const item of slice) {
        batch.update(doc(db, 'lateRecords', item.id), {
          seq: item.nextSeq,
          updatedAt: nowISO,
        });
      }
      await batch.commit();
    }
    return sorted;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lateRecords/${studentId}/${academicYearTH}`);
  }
}

/**
 * บันทึก Audit Log ของโมดูลฝ่ายวินัย (module: 'discipline')
 */
export async function logDisciplineAudit(params: {
  action: AuditLogAction;
  targetId?: string;
  summary: string;
  byEmail: string;
}): Promise<void> {
  try {
    await addDoc(collection(db, 'auditLogs'), {
      module: 'discipline',
      action: params.action,
      targetEmail: params.targetId || '-',
      targetId: params.targetId || '',
      summary: params.summary.slice(0, 400),
      byEmail: params.byEmail.toLowerCase(),
      at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Could not write discipline audit log:', err);
  }
}

function upsertStudentInCache(student: LateStudent): void {
  const existing = cachedStudents?.data ? [...cachedStudents.data] : [];
  const idx = existing.findIndex((s) => s.id === student.id);
  if (idx >= 0) {
    existing[idx] = student;
  } else {
    existing.push(student);
  }
  existing.sort((a, b) => a.nameKey.localeCompare(b.nameKey, 'th'));
  cachedStudents = { data: existing, fetchedAt: Date.now() };
}

function removeStudentFromCache(studentId: string): void {
  if (!cachedStudents) return;
  cachedStudents = {
    data: cachedStudents.data.filter((s) => s.id !== studentId),
    fetchedAt: cachedStudents.fetchedAt,
  };
}

/**
 * โหลดรายการเข้าแถวสายของวันที่ระบุ (single-field equality ไม่ต้องสร้าง composite index)
 */
export async function loadLateRecordsByDate(dateISO: string): Promise<LateRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('date', '==', dateISO))
    );
    const list: LateRecord[] = [];
    snap.forEach((d) => {
      list.push({ id: d.id, ...(d.data() as Omit<LateRecord, 'id'>) });
    });
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `lateRecords?date=${dateISO}`);
  }
}

/**
 * โหลดรายการเข้าแถวสายของเดือนที่ระบุด้วย monthKey พ.ศ. เช่น "2569-11"
 * (single-field equality ไม่ต้องสร้าง composite index)
 */
export async function loadLateRecordsByMonthKey(monthKey: string): Promise<LateRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('monthKey', '==', monthKey))
    );
    const list: LateRecord[] = [];
    snap.forEach((d) => {
      list.push({ id: d.id, ...(d.data() as Omit<LateRecord, 'id'>) });
    });
    list.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      const lvlCmp = a.studentSnapshot.level - b.studentSnapshot.level;
      if (lvlCmp !== 0) return lvlCmp;
      const roomCmp = a.studentSnapshot.room - b.studentSnapshot.room;
      if (roomCmp !== 0) return roomCmp;
      const nameCmp = a.studentSnapshot.firstName.localeCompare(
        b.studentSnapshot.firstName,
        'th'
      );
      if (nameCmp !== 0) return nameCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `lateRecords?monthKey=${monthKey}`);
  }
}

/**
 * โหลดรายการเข้าแถวสายทั้งปีการศึกษา (single-field equality ไม่ต้องสร้าง composite index)
 */
export async function loadLateRecordsByAcademicYear(academicYearTH: number): Promise<LateRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('academicYearTH', '==', academicYearTH))
    );
    const list: LateRecord[] = [];
    snap.forEach((d) => {
      list.push({ id: d.id, ...(d.data() as Omit<LateRecord, 'id'>) });
    });
    list.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `lateRecords?academicYearTH=${academicYearTH}`);
  }
}

/**
 * โหลดรายการเข้าแถวสายของนักเรียน 1 คน (กรองปีการศึกษาได้)
 */
export async function loadLateRecordsByStudent(
  studentId: string,
  academicYearTH?: number
): Promise<LateRecord[]> {
  if (!studentId) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('studentId', '==', studentId))
    );
    const list: LateRecord[] = [];
    snap.forEach((d) => {
      const data = d.data() as Omit<LateRecord, 'id'>;
      if (academicYearTH === undefined || data.academicYearTH === academicYearTH) {
        list.push({ id: d.id, ...data });
      }
    });
    list.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      const createdCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
      if (createdCmp !== 0) return createdCmp;
      return (a.id || '').localeCompare(b.id || '');
    });
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `lateRecords?studentId=${studentId}`);
  }
}

export interface CreateLateRecordInput {
  existingStudentId?: string;
  prefix: LateStudentPrefix;
  firstName: string;
  lastName: string;
  level: number;
  room: number;
  /** Gregorian ISO date YYYY-MM-DD */
  date: string;
  note?: string;
}

export interface CreateLateRecordResult {
  student: LateStudent;
  record: LateRecord;
  allYearRecords: LateRecord[];
}

/**
 * บันทึกนักเรียนเข้าแถวสายใหม่ พร้อมคำนวณ seq ใหม่จากเซิร์ฟเวอร์ (ไม่ใช้ optimistic seq)
 */
export async function createLateRecord(
  input: CreateLateRecordInput,
  settings: DisciplineSettings,
  byEmail: string
): Promise<CreateLateRecordResult> {
  const firstName = normalizeThaiName(input.firstName).slice(0, 100);
  const lastName = normalizeThaiName(input.lastName).slice(0, 100);
  if (!firstName || !lastName) {
    throw new Error('กรุณากรอกชื่อและนามสกุลให้ครบถ้วน');
  }

  const level = Math.trunc(input.level);
  const room = Math.trunc(input.room);
  const nameKey = nameKeyOf(firstName, lastName);
  const cleanEmail = byEmail.trim().toLowerCase();
  const cleanNote = input.note ? normalizeThaiName(input.note).slice(0, 100) : '';
  const nowISO = new Date().toISOString();
  const ay = academicYearOf(input.date, settings.academicYearStart);
  const mk = monthKeyOf(input.date);

  try {
    let student: LateStudent;

    if (input.existingStudentId) {
      const studentRef = doc(db, 'lateStudents', input.existingStudentId);
      const snap = await getDoc(studentRef);
      if (snap.exists()) {
        const prev = snap.data() as Omit<LateStudent, 'id'>;
        const updatedStudent: Omit<LateStudent, 'id'> = {
          prefix: input.prefix,
          firstName,
          lastName,
          nameKey,
          lastLevel: level,
          lastRoom: room,
          createdAt: prev.createdAt || nowISO,
          updatedAt: nowISO,
          ...(prev.isSample !== undefined ? { isSample: prev.isSample } : {}),
        };
        await setDoc(studentRef, updatedStudent);
        student = { id: studentRef.id, ...updatedStudent };
      } else {
        const newStudent: Omit<LateStudent, 'id'> = {
          prefix: input.prefix,
          firstName,
          lastName,
          nameKey,
          lastLevel: level,
          lastRoom: room,
          createdAt: nowISO,
          updatedAt: nowISO,
        };
        const createdRef = await addDoc(collection(db, 'lateStudents'), newStudent);
        student = { id: createdRef.id, ...newStudent };
      }
    } else {
      const newStudent: Omit<LateStudent, 'id'> = {
        prefix: input.prefix,
        firstName,
        lastName,
        nameKey,
        lastLevel: level,
        lastRoom: room,
        createdAt: nowISO,
        updatedAt: nowISO,
      };
      const createdRef = await addDoc(collection(db, 'lateStudents'), newStudent);
      student = { id: createdRef.id, ...newStudent };
    }

    upsertStudentInCache(student);

    const recordPayload: Omit<LateRecord, 'id'> = {
      studentId: student.id!,
      studentSnapshot: {
        prefix: input.prefix,
        firstName,
        lastName,
        level,
        room,
      },
      date: input.date,
      monthKey: mk,
      academicYearTH: ay,
      seq: 1,
      ...(cleanNote ? { note: cleanNote } : {}),
      createdBy: cleanEmail,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    const recordRef = await addDoc(collection(db, 'lateRecords'), recordPayload);
    const allYearRecords = await recountStudentYear(student.id!, ay);
    const recountedRecord =
      allYearRecords.find((r) => r.id === recordRef.id) || {
        id: recordRef.id,
        ...recordPayload,
        seq: allYearRecords.length || 1,
      };

    await logDisciplineAudit({
      action: 'create',
      targetId: recordRef.id,
      summary: `บันทึกสาย ${input.prefix}${firstName} ${lastName} (${formatClassShort(level, room)}) วันที่ ${input.date} · ครั้งที่ ${recountedRecord.seq}/${ay}`,
      byEmail: cleanEmail,
    });

    return {
      student,
      record: recountedRecord,
      allYearRecords,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'lateRecords');
  }
}

export interface UpdateLateRecordInput {
  prefix: LateStudentPrefix;
  firstName: string;
  lastName: string;
  level: number;
  room: number;
  date: string;
  note?: string;
  syncStudentProfile?: boolean;
}

/**
 * แก้ไขรายการเข้าแถวสาย และคำนวณ seq ใหม่ทั้งปีการศึกษาเดิมและใหม่ (หากเปลี่ยนวันที่ข้ามปีการศึกษา)
 */
export async function updateLateRecord(
  existing: LateRecord,
  updates: UpdateLateRecordInput,
  settings: DisciplineSettings,
  byEmail: string
): Promise<LateRecord[]> {
  if (!existing.id) throw new Error('ไม่พบรหัสรายการที่ต้องการแก้ไข');

  const firstName = normalizeThaiName(updates.firstName).slice(0, 100);
  const lastName = normalizeThaiName(updates.lastName).slice(0, 100);
  if (!firstName || !lastName) {
    throw new Error('กรุณากรอกชื่อและนามสกุลให้ครบถ้วน');
  }

  const level = Math.trunc(updates.level);
  const room = Math.trunc(updates.room);
  const cleanNote = updates.note ? normalizeThaiName(updates.note).slice(0, 100) : '';
  const nowISO = new Date().toISOString();
  const nextAY = academicYearOf(updates.date, settings.academicYearStart);
  const nextMK = monthKeyOf(updates.date);
  const cleanEmail = byEmail.trim().toLowerCase();

  try {
    const nextDoc: Omit<LateRecord, 'id'> = {
      studentId: existing.studentId,
      studentSnapshot: {
        prefix: updates.prefix,
        firstName,
        lastName,
        level,
        room,
      },
      date: updates.date,
      monthKey: nextMK,
      academicYearTH: nextAY,
      seq: existing.seq,
      ...(cleanNote ? { note: cleanNote } : {}),
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
      updatedAt: nowISO,
      ...(existing.isSample !== undefined ? { isSample: existing.isSample } : {}),
    };

    await setDoc(doc(db, 'lateRecords', existing.id), nextDoc);

    if (updates.syncStudentProfile !== false) {
      const studentRef = doc(db, 'lateStudents', existing.studentId);
      const studentSnap = await getDoc(studentRef);
      if (studentSnap.exists()) {
        const prev = studentSnap.data() as Omit<LateStudent, 'id'>;
        const nextStudent: Omit<LateStudent, 'id'> = {
          prefix: updates.prefix,
          firstName,
          lastName,
          nameKey: nameKeyOf(firstName, lastName),
          lastLevel: level,
          lastRoom: room,
          createdAt: prev.createdAt || nowISO,
          updatedAt: nowISO,
          ...(prev.isSample !== undefined ? { isSample: prev.isSample } : {}),
        };
        await setDoc(studentRef, nextStudent);
        upsertStudentInCache({ id: studentRef.id, ...nextStudent });
      }
    }

    const updatedYearRecords = await recountStudentYear(existing.studentId, nextAY);
    if (existing.academicYearTH !== nextAY) {
      await recountStudentYear(existing.studentId, existing.academicYearTH);
    }

    await logDisciplineAudit({
      action: 'edit',
      targetId: existing.id,
      summary: `แก้ไขรายการสาย ${updates.prefix}${firstName} ${lastName} (${formatClassShort(level, room)}) วันที่ ${updates.date}`,
      byEmail: cleanEmail,
    });

    return updatedYearRecords;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `lateRecords/${existing.id}`);
  }
}

/**
 * ลบรายการเข้าแถวสาย และคำนวณ seq ใหม่ของนักเรียนในปีการศึกษานั้น
 */
export async function deleteLateRecord(
  record: LateRecord,
  byEmail: string
): Promise<LateRecord[]> {
  if (!record.id) throw new Error('ไม่พบรหัสรายการที่ต้องการลบ');
  const cleanEmail = byEmail.trim().toLowerCase();

  try {
    await deleteDoc(doc(db, 'lateRecords', record.id));
    const remaining = await recountStudentYear(record.studentId, record.academicYearTH);

    const s = record.studentSnapshot;
    await logDisciplineAudit({
      action: 'delete',
      targetId: record.id,
      summary: `ลบรายการสาย ${s.prefix}${s.firstName} ${s.lastName} (${formatClassShort(s.level, s.room)}) วันที่ ${record.date} (เคยเป็นครั้งที่ ${record.seq}/${record.academicYearTH})`,
      byEmail: cleanEmail,
    });

    return remaining;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lateRecords/${record.id}`);
  }
}

/**
 * รวมรายชื่อนักเรียนซ้ำ: ย้ายเรคอร์ดทั้งหมดจาก sourceStudentId ไปยัง targetStudentId
 * ลบโปรไฟล์ source และ recount seq ทุกปีการศึกษาที่เกี่ยวข้อง
 */
export async function mergeLateStudents(
  sourceStudent: LateStudent,
  targetStudent: LateStudent,
  byEmail: string
): Promise<{ movedCount: number; affectedYears: number[] }> {
  if (!sourceStudent.id || !targetStudent.id) {
    throw new Error('ข้อมูลรหัสนักเรียนไม่ครบถ้วน');
  }
  if (sourceStudent.id === targetStudent.id) {
    throw new Error('ไม่สามารถรวมรายชื่อกับตัวเองได้');
  }

  const cleanEmail = byEmail.trim().toLowerCase();
  const nowISO = new Date().toISOString();

  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('studentId', '==', sourceStudent.id))
    );
    const sourceRecords: LateRecord[] = [];
    const affectedYearsSet = new Set<number>();

    snap.forEach((d) => {
      const data = d.data() as Omit<LateRecord, 'id'>;
      sourceRecords.push({ id: d.id, ...data });
      affectedYearsSet.add(data.academicYearTH);
    });

    const CHUNK_SIZE = 450;
    for (let i = 0; i < sourceRecords.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = sourceRecords.slice(i, i + CHUNK_SIZE);
      for (const rec of slice) {
        batch.update(doc(db, 'lateRecords', rec.id!), {
          studentId: targetStudent.id,
          studentSnapshot: {
            prefix: targetStudent.prefix,
            firstName: targetStudent.firstName,
            lastName: targetStudent.lastName,
            level: rec.studentSnapshot.level,
            room: rec.studentSnapshot.room,
          },
          updatedAt: nowISO,
        });
      }
      await batch.commit();
    }

    await deleteDoc(doc(db, 'lateStudents', sourceStudent.id));
    removeStudentFromCache(sourceStudent.id);

    await updateDoc(doc(db, 'lateStudents', targetStudent.id), {
      updatedAt: nowISO,
    });

    const affectedYears = Array.from(affectedYearsSet).sort((a, b) => a - b);
    for (const ay of affectedYears) {
      await recountStudentYear(targetStudent.id, ay);
    }

    await logDisciplineAudit({
      action: 'merge',
      targetId: targetStudent.id,
      summary: `รวมรายชื่อซ้ำ "${sourceStudent.prefix}${sourceStudent.firstName} ${sourceStudent.lastName}" → "${targetStudent.prefix}${targetStudent.firstName} ${targetStudent.lastName}" (ย้าย ${sourceRecords.length} รายการ)`,
      byEmail: cleanEmail,
    });

    return {
      movedCount: sourceRecords.length,
      affectedYears,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `lateStudents/${sourceStudent.id}->${targetStudent.id}`);
  }
}

function escapeCSVCell(value: unknown): string {
  let str = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * ส่งออกรายการเข้าแถวสายเป็นไฟล์ CSV (UTF-8 BOM เปิดใน Excel ภาษาไทยไม่เพี้ยน)
 */
export function exportLateRecordsToCSV(
  records: LateRecord[],
  settings: DisciplineSettings,
  filename: string
): void {
  const headers = [
    'วันที่ (ISO)',
    'วันที่ (ไทย)',
    'ปีการศึกษา',
    'เดือน',
    'ครั้งที่สะสม',
    'คำนำหน้า',
    'ชื่อ',
    'นามสกุล',
    'ระดับชั้น',
    'ห้อง',
    'มาตรการตามระเบียบ',
    'ตัดคะแนน',
    'เชิญผู้ปกครอง',
    'หมายเหตุ',
    'ผู้บันทึก',
    'ข้อมูลตัวอย่าง',
  ];

  const lines: string[] = [headers.map(escapeCSVCell).join(',')];

  for (const rec of records) {
    const s = rec.studentSnapshot;
    const rule = resolveDisciplineRule(rec.seq, settings.rules);
    const monthNum = Number(rec.monthKey.split('-')[1] || '1');
    const row = [
      rec.date,
      formatThaiDisplayDate(rec.date),
      rec.academicYearTH,
      thaiMonthFull(monthNum),
      rec.seq,
      s.prefix,
      s.firstName,
      s.lastName,
      `ม.${s.level}`,
      s.room,
      rule ? rule.measureText : '',
      rule ? rule.points : 0,
      rule?.guardianMustAttend ? 'ใช่' : 'ไม่ใช่',
      rec.note || '',
      rec.createdBy,
      rec.isSample ? 'ใช่' : 'ไม่ใช่',
    ];
    lines.push(row.map(escapeCSVCell).join(','));
  }

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * นับจำนวนข้อมูลตัวอย่าง (isSample == true) ที่มีอยู่ในระบบปัจจุบัน
 */
export async function countSampleDisciplineData(): Promise<{
  studentCount: number;
  recordCount: number;
}> {
  try {
    const [studSnap, recSnap] = await Promise.all([
      getDocs(query(collection(db, 'lateStudents'), where('isSample', '==', true))),
      getDocs(query(collection(db, 'lateRecords'), where('isSample', '==', true))),
    ]);
    return {
      studentCount: studSnap.size,
      recordCount: recSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lateStudents?isSample=true');
  }
}

function shiftISODateDays(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

interface SampleStudentDef {
  prefix: LateStudentPrefix;
  firstName: string;
  lastName: string;
  level: number;
  room: number;
  /** Offset in days from today (negative = past days within current academic year) */
  dayOffsets: number[];
  note?: string;
}

/**
 * รายชื่อนักเรียนสมมติ 10 คน (ไม่ตรงกับบุคคลจริง) ติดป้าย isSample: true
 * ครอบคลุมสายครั้งที่ 1, 2, 3, 4+ และมีคู่ชื่อสะกดคล้ายกัน 1 คู่เพื่อทดสอบระบบรวมรายชื่อซ้ำ
 */
const FICTIONAL_SAMPLE_STUDENTS: SampleStudentDef[] = [
  { prefix: 'เด็กชาย', firstName: 'ตัวอย่าง', lastName: 'รักเรียน', level: 1, room: 1, dayOffsets: [0], note: 'รถติดหน้าโรงเรียน' },
  { prefix: 'เด็กหญิง', firstName: 'สมมติ', lastName: 'ใจดี', level: 1, room: 2, dayOffsets: [-3, 0] },
  { prefix: 'เด็กชาย', firstName: 'สาธิต', lastName: 'พากเพียร', level: 2, room: 1, dayOffsets: [-12, -5, 0], note: 'มาถึง 07:58 น.' },
  { prefix: 'เด็กหญิง', firstName: 'มานี', lastName: 'มีนาสมมติ', level: 2, room: 3, dayOffsets: [-2] },
  { prefix: 'เด็กชาย', firstName: 'มานะ', lastName: 'อดทนดี', level: 3, room: 2, dayOffsets: [-18, -10, -4, 0], note: 'ตื่นสาย' },
  { prefix: 'นางสาว', firstName: 'กานดา', lastName: 'ทดสอบหนึ่ง', level: 4, room: 1, dayOffsets: [-7, -1] },
  { prefix: 'นาย', firstName: 'กิตติพงษ์', lastName: 'ตัวอย่างชื่อ', level: 4, room: 2, dayOffsets: [-9, -2] },
  // คู่ชื่อสะกดคล้ายกับ "กิตติพงษ์ ตัวอย่างชื่อ" (Levenshtein = 1) เพื่อทดสอบแจ้งเตือนและรวมรายชื่อซ้ำ
  { prefix: 'นาย', firstName: 'กิตติพงศ์', lastName: 'ตัวอย่างชื่อ', level: 4, room: 2, dayOffsets: [0], note: 'ทดสอบชื่อคล้ายกัน' },
  { prefix: 'นางสาว', firstName: 'นภา', lastName: 'สดใสสมมติ', level: 5, room: 1, dayOffsets: [-25, -14, -6] },
  { prefix: 'นาย', firstName: 'ธนากร', lastName: 'ทดสอบสอง', level: 6, room: 1, dayOffsets: [-1] },
];

/**
 * สร้างข้อมูลตัวอย่างสมมติ 10 คน (isSample: true) สำหรับทดสอบทุกฟีเจอร์
 */
export async function seedSampleDisciplineData(
  settings: DisciplineSettings,
  byEmail: string
): Promise<{ studentCount: number; recordCount: number }> {
  const cleanEmail = byEmail.trim().toLowerCase();
  const todayISO = getTodayISODate();
  const currentAY = academicYearOf(todayISO, settings.academicYearStart);
  const nowISO = new Date().toISOString();
  const allowedLevels = settings.levels.length > 0 ? settings.levels : [1, 2, 3, 4, 5, 6];
  const maxRoom = Math.max(1, Math.min(50, settings.maxRoom || 10));

  try {
    const batch = writeBatch(db);
    let recordCount = 0;

    for (let i = 0; i < FICTIONAL_SAMPLE_STUDENTS.length; i++) {
      const def = FICTIONAL_SAMPLE_STUDENTS[i];
      const level = allowedLevels.includes(def.level)
        ? def.level
        : allowedLevels[i % allowedLevels.length];
      const room = Math.min(def.room, maxRoom);
      const firstName = normalizeThaiName(def.firstName);
      const lastName = normalizeThaiName(def.lastName);

      const studentRef = doc(collection(db, 'lateStudents'));
      const studentDoc: Omit<LateStudent, 'id'> = {
        prefix: def.prefix,
        firstName,
        lastName,
        nameKey: nameKeyOf(firstName, lastName),
        lastLevel: level,
        lastRoom: room,
        createdAt: nowISO,
        updatedAt: nowISO,
        isSample: true,
      };
      batch.set(studentRef, studentDoc);

      // Keep every sample record strictly inside current academic year
      const validDates = def.dayOffsets
        .map((offset) => {
          const d = shiftISODateDays(todayISO, offset);
          return academicYearOf(d, settings.academicYearStart) === currentAY ? d : todayISO;
        })
        .sort((a, b) => a.localeCompare(b));

      validDates.forEach((dateISO, seqIdx) => {
        const recRef = doc(collection(db, 'lateRecords'));
        const recDoc: Omit<LateRecord, 'id'> = {
          studentId: studentRef.id,
          studentSnapshot: {
            prefix: def.prefix,
            firstName,
            lastName,
            level,
            room,
          },
          date: dateISO,
          monthKey: monthKeyOf(dateISO),
          academicYearTH: academicYearOf(dateISO, settings.academicYearStart),
          seq: seqIdx + 1,
          ...(def.note && seqIdx === validDates.length - 1 ? { note: def.note } : {}),
          createdBy: cleanEmail,
          createdAt: nowISO,
          updatedAt: nowISO,
          isSample: true,
        };
        batch.set(recRef, recDoc);
        recordCount += 1;
      });
    }

    await batch.commit();
    invalidateLateStudentsCache();

    await logDisciplineAudit({
      action: 'create',
      targetId: 'sample-seed',
      summary: `สร้างข้อมูลตัวอย่างสมมติ ${FICTIONAL_SAMPLE_STUDENTS.length} คน (${recordCount} รายการ · isSample: true)`,
      byEmail: cleanEmail,
    });

    return {
      studentCount: FICTIONAL_SAMPLE_STUDENTS.length,
      recordCount,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'lateStudents/sample-seed');
  }
}

/**
 * ลบข้อมูลตัวอย่างทั้งหมด (เฉพาะเอกสารที่มี isSample == true) โดยไม่กระทบข้อมูลจริง
 */
export async function purgeSampleDisciplineData(
  byEmail: string
): Promise<{ deletedStudents: number; deletedRecords: number }> {
  const cleanEmail = byEmail.trim().toLowerCase();

  try {
    const [studSnap, recSnap] = await Promise.all([
      getDocs(query(collection(db, 'lateStudents'), where('isSample', '==', true))),
      getDocs(query(collection(db, 'lateRecords'), where('isSample', '==', true))),
    ]);

    const refs = [...recSnap.docs.map((d) => d.ref), ...studSnap.docs.map((d) => d.ref)];
    const CHUNK_SIZE = 450;
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    invalidateLateStudentsCache();

    await logDisciplineAudit({
      action: 'purge_sample',
      targetId: 'sample-purge',
      summary: `ลบข้อมูลตัวอย่างทั้งหมด ${studSnap.size} คน และ ${recSnap.size} รายการ`,
      byEmail: cleanEmail,
    });

    return {
      deletedStudents: studSnap.size,
      deletedRecords: recSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'lateRecords?isSample=true');
  }
}

/**
 * ลบรายการเข้าแถวสายทั้งหมดของปีการศึกษาที่ระบุ (เก็บทะเบียนนักเรียน lateStudents ไว้)
 */
export async function purgeAcademicYearRecords(
  academicYearTH: number,
  byEmail: string
): Promise<number> {
  const cleanEmail = byEmail.trim().toLowerCase();

  try {
    const snap = await getDocs(
      query(collection(db, 'lateRecords'), where('academicYearTH', '==', academicYearTH))
    );

    const CHUNK_SIZE = 450;
    for (let i = 0; i < snap.docs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const d of snap.docs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }

    await logDisciplineAudit({
      action: 'purge_year',
      targetId: String(academicYearTH),
      summary: `ลบรายการเข้าแถวสายปีการศึกษา ${academicYearTH} ทั้งหมด ${snap.size} รายการ`,
      byEmail: cleanEmail,
    });

    return snap.size;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lateRecords?academicYearTH=${academicYearTH}`);
  }
}
