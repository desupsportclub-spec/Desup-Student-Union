/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarBlank,
  Check,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  UserList,
  Warning,
  X,
} from '@phosphor-icons/react';
import {
  DisciplineSettings,
  LateRecord,
  LateStudent,
  LateStudentPrefix,
} from '../../../types';
import {
  academicYearOf,
  formatClassShort,
  formatThaiDisplayDate,
  getTodayISODate,
  LATE_STUDENT_PREFIXES,
  nameKeyOf,
  resolveDisciplineRule,
  stripThaiToneMarks,
} from '../../../lib/disciplineUtils';
import {
  CreateLateRecordInput,
  findExactStudentsByName,
  findSimilarStudentsByName,
} from '../../../lib/disciplineService';
import { OffenseChip } from './OffenseChip';

interface DisciplineTodayTabProps {
  settings: DisciplineSettings;
  students: LateStudent[];
  selectedDate: string;
  onChangeDate: (dateISO: string) => void;
  dateRecords: LateRecord[];
  loadingRecords: boolean;
  /** Map of studentId -> cumulative count in the academic year of selectedDate */
  yearCountByStudentId: Map<string, number>;
  submitting: boolean;
  onCreateRecord: (input: CreateLateRecordInput) => Promise<boolean>;
  onOpenHistory: (studentId: string) => void;
  onEditRecord: (record: LateRecord) => void;
  onDeleteRecord: (record: LateRecord) => void;
  /** Ref callback so parent can return focus to first name input after popup closes */
  firstNameInputRef: React.RefObject<HTMLInputElement | null>;
}

type SubmitPrompt =
  | {
      type: 'exact';
      candidates: LateStudent[];
      draft: CreateLateRecordInput;
    }
  | {
      type: 'similar';
      candidates: Array<{ student: LateStudent; distance: number }>;
      draft: CreateLateRecordInput;
    }
  | {
      type: 'same_day';
      existingRecord: LateRecord;
      draft: CreateLateRecordInput;
    };

export const DisciplineTodayTab: React.FC<DisciplineTodayTabProps> = ({
  settings,
  students,
  selectedDate,
  onChangeDate,
  dateRecords,
  loadingRecords,
  yearCountByStudentId,
  submitting,
  onCreateRecord,
  onOpenHistory,
  onEditRecord,
  onDeleteRecord,
  firstNameInputRef,
}) => {
  const [prefix, setPrefix] = useState<LateStudentPrefix>('นาย');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [level, setLevel] = useState<number>(settings.levels[0] ?? 1);
  const [room, setRoom] = useState<string>('1');
  const [note, setNote] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);

  // Autocomplete dropdown
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const autocompleteBoxRef = useRef<HTMLDivElement | null>(null);

  // Pre-submit confirmation prompt (exact match, similar name, same-day duplicate)
  const [submitPrompt, setSubmitPrompt] = useState<SubmitPrompt | null>(null);

  // List search filter
  const [listFilter, setListFilter] = useState('');

  // Keep level valid when settings load
  useEffect(() => {
    if (settings.levels.length > 0 && !settings.levels.includes(level)) {
      setLevel(settings.levels[0]);
    }
  }, [settings.levels, level]);

  // Close autocomplete on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        autocompleteBoxRef.current &&
        !autocompleteBoxRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedStudent = useMemo(
    () => (selectedStudentId ? students.find((s) => s.id === selectedStudentId) || null : null),
    [students, selectedStudentId]
  );

  // Autocomplete suggestions matching firstName / lastName (tone-insensitive)
  const suggestions = useMemo(() => {
    const combinedQuery = `${firstName} ${lastName}`.trim();
    if (combinedQuery.length < 1) return [];
    const q = stripThaiToneMarks(combinedQuery.toLowerCase());
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const matched: Array<{ student: LateStudent; score: number }> = [];
    for (const s of students) {
      const fullNorm = stripThaiToneMarks(`${s.firstName} ${s.lastName}`.toLowerCase());
      const firstNorm = stripThaiToneMarks(s.firstName.toLowerCase());
      const allTokensMatch = tokens.every((tok) => fullNorm.includes(tok));
      if (!allTokensMatch) continue;

      let score = 2;
      if (firstNorm.startsWith(tokens[0])) score = 0;
      else if (fullNorm.startsWith(tokens[0])) score = 1;
      matched.push({ student: s, score });
    }

    matched.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const cA = yearCountByStudentId.get(a.student.id || '') || 0;
      const cB = yearCountByStudentId.get(b.student.id || '') || 0;
      if (cA !== cB) return cB - cA;
      return a.student.nameKey.localeCompare(b.student.nameKey, 'th');
    });

    return matched.slice(0, 8).map((m) => m.student);
  }, [firstName, lastName, students, yearCountByStudentId]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [suggestions.length, firstName, lastName]);

  // Live duplicate / similar name detection when user types both first and last name manually
  const exactMatches = useMemo(() => {
    if (selectedStudentId) return [];
    if (!firstName.trim() || !lastName.trim()) return [];
    return findExactStudentsByName(students, firstName, lastName);
  }, [selectedStudentId, firstName, lastName, students]);

  const similarMatches = useMemo(() => {
    if (selectedStudentId || exactMatches.length > 0) return [];
    if (firstName.trim().length < 2 || lastName.trim().length < 2) return [];
    return findSimilarStudentsByName(students, firstName, lastName, 2).slice(0, 4);
  }, [selectedStudentId, exactMatches.length, firstName, lastName, students]);

  const applyStudent = (s: LateStudent) => {
    setSelectedStudentId(s.id);
    setPrefix(s.prefix);
    setFirstName(s.firstName);
    setLastName(s.lastName);
    setLevel(settings.levels.includes(s.lastLevel) ? s.lastLevel : settings.levels[0] ?? 1);
    setRoom(String(Math.min(Math.max(1, s.lastRoom), settings.maxRoom)));
    setDropdownOpen(false);
    setFormError(null);
  };

  const resetForm = () => {
    setSelectedStudentId(undefined);
    setFirstName('');
    setLastName('');
    setNote('');
    setFormError(null);
    setDropdownOpen(false);
  };

  const handleFirstNameChange = (val: string) => {
    setFirstName(val);
    setDropdownOpen(true);
    setFormError(null);
    if (selectedStudent) {
      const nextKey = nameKeyOf(val, lastName);
      if (nextKey !== selectedStudent.nameKey) {
        setSelectedStudentId(undefined);
      }
    }
  };

  const handleLastNameChange = (val: string) => {
    setLastName(val);
    setFormError(null);
    if (selectedStudent) {
      const nextKey = nameKeyOf(firstName, val);
      if (nextKey !== selectedStudent.nameKey) {
        setSelectedStudentId(undefined);
      }
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      const chosen = suggestions[highlightIdx];
      if (chosen) {
        e.preventDefault();
        applyStudent(chosen);
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const finalizeSubmit = async (draft: CreateLateRecordInput, skipSameDayCheck = false) => {
    if (!skipSameDayCheck && draft.existingStudentId) {
      const dup = dateRecords.find((r) => r.studentId === draft.existingStudentId);
      if (dup) {
        setSubmitPrompt({ type: 'same_day', existingRecord: dup, draft });
        return;
      }
    }

    setSubmitPrompt(null);
    const ok = await onCreateRecord(draft);
    if (ok) {
      resetForm();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const parsedRoom = Number(room);

    if (!trimmedFirst || !trimmedLast) {
      setFormError('กรุณากรอกชื่อและนามสกุลของนักเรียนให้ครบถ้วน');
      firstNameInputRef.current?.focus();
      return;
    }
    if (!Number.isInteger(parsedRoom) || parsedRoom < 1 || parsedRoom > settings.maxRoom) {
      setFormError(`กรุณาระบุเลขห้องระหว่าง 1 ถึง ${settings.maxRoom}`);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) {
      setFormError('กรุณาเลือกวันที่ให้ถูกต้อง');
      return;
    }

    const draft: CreateLateRecordInput = {
      existingStudentId: selectedStudentId,
      prefix,
      firstName: trimmedFirst,
      lastName: trimmedLast,
      level,
      room: parsedRoom,
      date: selectedDate,
      note: note.trim().slice(0, 100),
    };

    // 1. Exact name match without explicit link
    if (!selectedStudentId && exactMatches.length > 0) {
      setSubmitPrompt({ type: 'exact', candidates: exactMatches, draft });
      return;
    }

    // 2. Similar name match (Levenshtein <= 2) without explicit link
    if (!selectedStudentId && similarMatches.length > 0) {
      setSubmitPrompt({ type: 'similar', candidates: similarMatches, draft });
      return;
    }

    // 3. Same-day duplicate check & save
    await finalizeSubmit(draft, false);
  };

  const isToday = selectedDate === getTodayISODate();
  const activeAY = academicYearOf(selectedDate, settings.academicYearStart);

  // KPI metrics for selected date
  const repeatCountToday = useMemo(
    () => dateRecords.filter((r) => r.seq >= 2).length,
    [dateRecords]
  );
  const guardianCountToday = useMemo(
    () =>
      dateRecords.filter((r) => {
        const rule = resolveDisciplineRule(r.seq, settings.rules);
        return Boolean(rule?.guardianMustAttend);
      }).length,
    [dateRecords, settings.rules]
  );

  const filteredRecords = useMemo(() => {
    const q = stripThaiToneMarks(listFilter.trim().toLowerCase());
    if (!q) return dateRecords;
    return dateRecords.filter((rec) => {
      const s = rec.studentSnapshot;
      const hay = stripThaiToneMarks(
        `${s.prefix}${s.firstName} ${s.lastName} ม.${s.level}/${s.room} ${rec.note || ''}`.toLowerCase()
      );
      return hay.includes(q);
    });
  }, [dateRecords, listFilter]);

  const selectedStudentPrevCount = selectedStudentId
    ? yearCountByStudentId.get(selectedStudentId) || 0
    : 0;

  return (
    <div className="space-y-6">
      {/* Entry Card */}
      <section className="bg-surface-elevated border border-gold-border/25 rounded-sm shadow-editorial-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gold-border/15 pb-3.5">
          <div>
            <h2 className="font-serif text-lg font-semibold text-heading">
              บันทึกนักเรียนเข้าแถวสาย
            </h2>
            <p className="text-[11px] text-text-muted mt-0.5">
              พิมพ์ชื่อเพื่อค้นหานักเรียนเดิมอัตโนมัติ (นับสะสมต่อเนื่องตลอดปีการศึกษา {activeAY})
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <label className="inline-flex items-center gap-1.5 text-xs text-text-muted">
              <CalendarBlank size={15} className="text-gold-text shrink-0" />
              <span className="sr-only">เลือกวันที่บันทึก</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) onChangeDate(e.target.value);
                }}
                className="border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm text-xs focus:outline-none focus:border-gold"
              />
            </label>
            {!isToday && (
              <button
                type="button"
                onClick={() => onChangeDate(getTodayISODate())}
                className="text-[11px] px-2.5 py-1.5 border border-gold-border/30 text-accent hover:bg-brand-soft rounded-sm transition-colors cursor-pointer"
              >
                วันนี้
              </button>
            )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Row 1: Prefix + First Name (with autocomplete) + Last Name */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3" ref={autocompleteBoxRef}>
            <div className="md:col-span-3">
              <label htmlFor="late-prefix" className="block font-semibold text-heading mb-1">
                คำนำหน้า *
              </label>
              <select
                id="late-prefix"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value as LateStudentPrefix)}
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              >
                {LATE_STUDENT_PREFIXES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-5 relative">
              <label htmlFor="late-first-name" className="block font-semibold text-heading mb-1">
                ชื่อ *{' '}
                {selectedStudent && (
                  <span className="ml-1 font-normal text-[10px] text-success">
                    · ผูกกับนักเรียนเดิมแล้ว (สะสม {selectedStudentPrevCount} ครั้ง)
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  ref={firstNameInputRef}
                  id="late-first-name"
                  type="text"
                  autoComplete="off"
                  value={firstName}
                  onFocus={() => {
                    if (firstName.trim()) setDropdownOpen(true);
                  }}
                  onChange={(e) => handleFirstNameChange(e.target.value)}
                  onKeyDown={handleNameKeyDown}
                  placeholder="พิมพ์ชื่อเพื่อค้นหาหรือเพิ่มใหม่"
                  maxLength={100}
                  required
                  className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 pr-8 rounded-sm focus:outline-none focus:border-gold"
                />
                {(firstName || lastName || selectedStudentId) && (
                  <button
                    type="button"
                    onClick={resetForm}
                    title="ล้างชื่อ"
                    aria-label="ล้างข้อมูลชื่อ"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-heading p-0.5 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Autocomplete Suggestions Dropdown */}
              {dropdownOpen && suggestions.length > 0 && !selectedStudentId && (
                <ul
                  role="listbox"
                  aria-label="รายชื่อนักเรียนที่เคยบันทึก"
                  className="absolute left-0 right-0 top-full mt-1 z-30 bg-surface-elevated border border-gold-border/40 rounded-sm shadow-editorial max-h-60 overflow-y-auto divide-y divide-gold-border/10"
                >
                  {suggestions.map((s, idx) => {
                    const count = yearCountByStudentId.get(s.id || '') || 0;
                    const active = idx === highlightIdx;
                    return (
                      <li key={s.id} role="option" aria-selected={active}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applyStudent(s);
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            active ? 'bg-brand-soft text-accent' : 'hover:bg-bg-alt text-text'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-medium">
                              {s.prefix}
                              {s.firstName} {s.lastName}
                            </span>
                            <span className="ml-2 text-[11px] text-text-muted">
                              {formatClassShort(s.lastLevel, s.lastRoom)}
                            </span>
                          </div>
                          {count > 0 ? (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-sm bg-warning-bg text-warning border border-warning/30 font-semibold tabular-nums">
                              เคยสาย {count} ครั้ง
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] text-text-muted">
                              0 ครั้งปีนี้
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="md:col-span-4">
              <label htmlFor="late-last-name" className="block font-semibold text-heading mb-1">
                นามสกุล *
              </label>
              <input
                id="late-last-name"
                type="text"
                autoComplete="off"
                value={lastName}
                onChange={(e) => handleLastNameChange(e.target.value)}
                onKeyDown={handleNameKeyDown}
                placeholder="นามสกุล"
                maxLength={100}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold"
              />
            </div>
          </div>

          {/* Inline Hint: Exact match detected */}
          {exactMatches.length > 0 && (
            <div className="p-3 bg-brand-soft/70 border border-gold-border/40 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
              <div className="text-text">
                <strong className="text-accent">พบชื่อ-นามสกุลนี้ในทะเบียนแล้ว:</strong>{' '}
                {exactMatches[0].prefix}
                {exactMatches[0].firstName} {exactMatches[0].lastName} (
                {formatClassShort(exactMatches[0].lastLevel, exactMatches[0].lastRoom)} · สะสม{' '}
                {yearCountByStudentId.get(exactMatches[0].id || '') || 0} ครั้งในปี {activeAY})
              </div>
              <button
                type="button"
                onClick={() => applyStudent(exactMatches[0])}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-brand text-brand-contrast rounded-sm font-medium hover:bg-brand-hover shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Check size={12} weight="bold" />
                <span>ใช้รายชื่อเดิม</span>
              </button>
            </div>
          )}

          {/* Inline Hint: Similar name (Levenshtein <= 2) */}
          {similarMatches.length > 0 && (
            <div className="p-3 bg-warning-bg border border-warning/35 rounded-sm space-y-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-warning">
                <Warning size={14} weight="fill" aria-hidden="true" />
                <span>พบชื่อคล้ายกันในระบบ (อาจพิมพ์สะกดต่างกัน):</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {similarMatches.map(({ student: s }) => {
                  const cnt = yearCountByStudentId.get(s.id || '') || 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => applyStudent(s)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface border border-warning/40 text-text hover:border-brand hover:text-accent rounded-sm transition-colors cursor-pointer"
                    >
                      <span className="font-medium">
                        {s.prefix}
                        {s.firstName} {s.lastName}
                      </span>
                      <span className="text-text-muted">
                        ({formatClassShort(s.lastLevel, s.lastRoom)}
                        {cnt > 0 ? ` · ${cnt} ครั้ง` : ''})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Row 2: Level + Room + Note + Submit */}
          <div className="grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
            <div className="col-span-1 md:col-span-2">
              <label htmlFor="late-level" className="block font-semibold text-heading mb-1">
                ระดับชั้น *
              </label>
              <select
                id="late-level"
                value={level}
                onChange={(e) => setLevel(Number(e.target.value))}
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              >
                {settings.levels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    ม.{lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-1 md:col-span-2">
              <label htmlFor="late-room" className="block font-semibold text-heading mb-1">
                ห้อง *
              </label>
              <input
                id="late-room"
                type="number"
                min={1}
                max={settings.maxRoom}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
              />
            </div>

            <div className="col-span-2 md:col-span-5">
              <label htmlFor="late-note" className="block font-semibold text-heading mb-1">
                หมายเหตุ (ไม่บังคับ)
              </label>
              <input
                id="late-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={100}
                placeholder="เช่น มาถึง 08:05 น., ฝนตก"
                className="w-full border border-gold-border/30 bg-surface text-text px-3 py-2 rounded-sm focus:outline-none focus:border-gold"
              />
            </div>

            <div className="col-span-2 md:col-span-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-brand text-brand-contrast text-xs font-semibold rounded-sm hover:bg-brand-hover transition-colors shadow-sm cursor-pointer disabled:opacity-60 h-[36px]"
              >
                <Plus size={15} weight="bold" />
                <span>{submitting ? 'กำลังบันทึก...' : 'เพิ่มรายชื่อสาย'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* KPI Strip for Selected Date */}
      <div className="grid grid-cols-3 gap-3 text-xs">
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">
            {isToday ? 'สายวันนี้' : `สายวันที่ ${formatThaiDisplayDate(selectedDate)}`}
          </div>
          <div className="text-2xl font-bold text-heading tabular-nums mt-0.5">
            {dateRecords.length}{' '}
            <span className="text-xs font-normal text-text-muted">รายการ</span>
          </div>
        </div>
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">สายซ้ำ (2 ครั้งขึ้นไป)</div>
          <div
            className={`text-2xl font-bold tabular-nums mt-0.5 ${
              repeatCountToday > 0 ? 'text-warning' : 'text-heading'
            }`}
          >
            {repeatCountToday}{' '}
            <span className="text-xs font-normal text-text-muted">คน</span>
          </div>
        </div>
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">ต้องแจ้ง/เชิญผู้ปกครอง</div>
          <div
            className={`text-2xl font-bold tabular-nums mt-0.5 ${
              guardianCountToday > 0 ? 'text-error' : 'text-heading'
            }`}
          >
            {guardianCountToday}{' '}
            <span className="text-xs font-normal text-text-muted">คน</span>
          </div>
        </div>
      </div>

      {/* Selected Date's Record List */}
      <section className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-surface border-b border-gold-border/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs">
            <h3 className="font-semibold text-heading">
              รายการวันที่ {formatThaiDisplayDate(selectedDate)} ({filteredRecords.length}
              {listFilter.trim() ? ` / ${dateRecords.length}` : ''} รายการ)
            </h3>
            <p className="text-[11px] text-text-muted">
              เครื่องหมายแจ้งเตือนครั้งที่ 2 ขึ้นไปแสดงเฉพาะบนหน้าจอ ไม่พิมพ์ลงรายงาน
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <MagnifyingGlass
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              type="text"
              value={listFilter}
              onChange={(e) => setListFilter(e.target.value)}
              placeholder="ค้นหาในรายการวันนี้..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gold-border/30 bg-surface-elevated text-text rounded-sm focus:outline-none focus:border-gold"
            />
          </div>
        </div>

        {loadingRecords ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดรายการ...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-text-muted">
            {dateRecords.length === 0
              ? `ยังไม่มีบันทึกนักเรียนเข้าแถวสายในวันที่ ${formatThaiDisplayDate(selectedDate)}`
              : 'ไม่พบรายการที่ตรงกับคำค้นหา'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface/70 border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-2.5 px-4 w-12 text-center">#</th>
                  <th className="py-2.5 px-4">ชื่อ-นามสกุล</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">ชั้น/ห้อง</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">มาตรการตามระเบียบ</th>
                  <th className="py-2.5 px-4">หมายเหตุ</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {filteredRecords.map((rec, idx) => {
                  const s = rec.studentSnapshot;
                  const rule = resolveDisciplineRule(rec.seq, settings.rules);
                  return (
                    <tr key={rec.id} className="hover:bg-bg-alt/60 transition-colors">
                      <td className="py-3 px-4 text-center text-text-muted tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenHistory(rec.studentId)}
                            className="font-medium text-heading hover:text-accent hover:underline text-left cursor-pointer"
                          >
                            {s.prefix}
                            {s.firstName} {s.lastName}
                          </button>
                          <OffenseChip
                            seq={rec.seq}
                            guardianMustAttend={Boolean(rule?.guardianMustAttend)}
                            compact
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-text whitespace-nowrap tabular-nums">
                        {formatClassShort(s.level, s.room)}
                      </td>
                      <td className="py-3 px-4 text-text-muted max-w-[260px]">
                        <span className="line-clamp-2">
                          {rule ? rule.measureText : '-'}
                          {rule && rule.points > 0 ? ` (-${rule.points} คะแนน)` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-text-muted max-w-[180px] truncate">
                        {rec.note || '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenHistory(rec.studentId)}
                            title="ดูประวัติสะสม"
                            aria-label={`ดูประวัติ ${s.firstName} ${s.lastName}`}
                            className="p-1.5 text-text-muted hover:text-accent hover:bg-brand-soft/60 rounded-sm transition-colors cursor-pointer"
                          >
                            <UserList size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditRecord(rec)}
                            title="แก้ไข"
                            aria-label={`แก้ไข ${s.firstName} ${s.lastName}`}
                            className="p-1.5 text-text-muted hover:text-heading hover:bg-bg-alt rounded-sm transition-colors cursor-pointer"
                          >
                            <PencilSimple size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec)}
                            title="ลบ"
                            aria-label={`ลบ ${s.firstName} ${s.lastName}`}
                            className="p-1.5 text-text-muted hover:text-error hover:bg-error-bg rounded-sm transition-colors cursor-pointer"
                          >
                            <Trash size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pre-Submit Confirmation Modals (Exact match / Similar name / Same-day duplicate) */}
      {submitPrompt &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="submit-prompt-title"
            className="fixed inset-0 z-[85] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !submitting) setSubmitPrompt(null);
            }}
          >
            <div className="bg-surface-elevated border border-gold-border/40 rounded-sm max-w-md w-full p-5 sm:p-6 space-y-4 shadow-editorial text-xs">
              {submitPrompt.type === 'exact' && (
                <>
                  <h3 id="submit-prompt-title" className="font-serif text-base font-semibold text-heading">
                    พบชื่อ-นามสกุลนี้ในทะเบียนแล้ว
                  </h3>
                  <p className="text-text-muted leading-relaxed">
                    ต้องการนับสะสมต่อจากนักเรียนเดิม หรือสร้างเป็นรายชื่อใหม่ (กรณีคนละคนแต่ชื่อ-นามสกุลเหมือนกัน)?
                  </p>
                  <div className="space-y-1.5">
                    {submitPrompt.candidates.map((cand) => {
                      const cnt = yearCountByStudentId.get(cand.id || '') || 0;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            finalizeSubmit({
                              ...submitPrompt.draft,
                              existingStudentId: cand.id,
                            })
                          }
                          className="w-full text-left px-3 py-2.5 bg-surface border border-gold-border/30 hover:border-brand hover:bg-brand-soft/60 rounded-sm flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-heading">
                              {cand.prefix}
                              {cand.firstName} {cand.lastName}
                            </div>
                            <div className="text-[11px] text-text-muted">
                              ห้องเดิม {formatClassShort(cand.lastLevel, cand.lastRoom)} · สะสม {cnt} ครั้งในปี {activeAY}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-accent shrink-0">
                            ใช้คนนี้ →
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-gold-border/15">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setSubmitPrompt(null)}
                      className="px-3.5 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        finalizeSubmit({ ...submitPrompt.draft, existingStudentId: undefined }, true)
                      }
                      className="px-3.5 py-2 border border-warning/50 bg-warning-bg text-warning font-medium rounded-sm hover:opacity-90 cursor-pointer"
                    >
                      สร้างเป็นคนใหม่
                    </button>
                  </div>
                </>
              )}

              {submitPrompt.type === 'similar' && (
                <>
                  <h3 id="submit-prompt-title" className="font-serif text-base font-semibold text-heading flex items-center gap-2">
                    <Warning size={18} weight="fill" className="text-warning shrink-0" />
                    <span>พบรายชื่อใกล้เคียงในระบบ</span>
                  </h3>
                  <p className="text-text-muted leading-relaxed">
                    คุณกำลังเพิ่ม{' '}
                    <strong className="text-heading">
                      {submitPrompt.draft.prefix}
                      {submitPrompt.draft.firstName} {submitPrompt.draft.lastName}
                    </strong>{' '}
                    — ใช่หนึ่งในนักเรียนเดิมด้านล่างหรือไม่?
                  </p>
                  <div className="space-y-1.5">
                    {submitPrompt.candidates.map(({ student: cand }) => {
                      const cnt = yearCountByStudentId.get(cand.id || '') || 0;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            finalizeSubmit({
                              ...submitPrompt.draft,
                              existingStudentId: cand.id,
                              prefix: cand.prefix,
                              firstName: cand.firstName,
                              lastName: cand.lastName,
                            })
                          }
                          className="w-full text-left px-3 py-2.5 bg-surface border border-gold-border/30 hover:border-brand hover:bg-brand-soft/60 rounded-sm flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-heading">
                              {cand.prefix}
                              {cand.firstName} {cand.lastName}
                            </div>
                            <div className="text-[11px] text-text-muted">
                              {formatClassShort(cand.lastLevel, cand.lastRoom)} · สะสม {cnt} ครั้งในปี {activeAY}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-accent shrink-0">
                            ใช้ชื่อนี้ →
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-gold-border/15">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setSubmitPrompt(null)}
                      className="px-3.5 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                    >
                      กลับไปแก้ไข
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        finalizeSubmit({ ...submitPrompt.draft, existingStudentId: undefined }, true)
                      }
                      className="px-4 py-2 bg-brand text-brand-contrast font-medium rounded-sm hover:bg-brand-hover cursor-pointer"
                    >
                      ยืนยันเพิ่มเป็นคนใหม่
                    </button>
                  </div>
                </>
              )}

              {submitPrompt.type === 'same_day' && (
                <>
                  <h3 id="submit-prompt-title" className="font-serif text-base font-semibold text-heading flex items-center gap-2">
                    <Warning size={18} weight="fill" className="text-warning shrink-0" />
                    <span>พบการบันทึกซ้ำในวันเดียวกัน</span>
                  </h3>
                  <p className="text-text-muted leading-relaxed">
                    <strong className="text-heading">
                      {submitPrompt.existingRecord.studentSnapshot.prefix}
                      {submitPrompt.existingRecord.studentSnapshot.firstName}{' '}
                      {submitPrompt.existingRecord.studentSnapshot.lastName}
                    </strong>{' '}
                    ถูกบันทึกเข้าแถวสายในวันที่ {formatThaiDisplayDate(submitPrompt.draft.date)} ไปแล้ว
                    (ครั้งที่ {submitPrompt.existingRecord.seq}) ต้องการบันทึกซ้ำอีกหรือไม่?
                  </p>
                  <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/15">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setSubmitPrompt(null)}
                      className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => finalizeSubmit(submitPrompt.draft, true)}
                      className="px-4 py-2 bg-brand text-brand-contrast font-medium rounded-sm hover:bg-brand-hover cursor-pointer"
                    >
                      ยืนยันบันทึกซ้ำ
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
