/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { GitMerge, MagnifyingGlass, UserList } from '@phosphor-icons/react';
import { DisciplineSettings, LateRecord, LateStudent } from '../../../types';
import {
  formatClassShort,
  formatThaiDisplayDate,
  levenshtein,
  resolveDisciplineRule,
  stripThaiToneMarks,
} from '../../../lib/disciplineUtils';
import { OffenseChip } from './OffenseChip';

interface DisciplineSummaryTabProps {
  settings: DisciplineSettings;
  students: LateStudent[];
  academicYearTH: number;
  availableYears: number[];
  onChangeAcademicYear: (yearTH: number) => void;
  yearRecords: LateRecord[];
  loading: boolean;
  onOpenHistory: (studentId: string) => void;
}

type ThresholdFilter = 'all' | 'repeat2' | 'repeat3' | 'guardian';
type SortOption = 'count_desc' | 'latest_desc' | 'class_asc' | 'name_asc';

interface StudentSummaryRow {
  studentId: string;
  student: LateStudent | null;
  displayName: string;
  nameKey: string;
  level: number;
  room: number;
  count: number;
  latestDate: string;
  totalPoints: number;
  measureText: string;
  guardianMustAttend: boolean;
}

export const DisciplineSummaryTab: React.FC<DisciplineSummaryTabProps> = ({
  settings,
  students,
  academicYearTH,
  availableYears,
  onChangeAcademicYear,
  yearRecords,
  loading,
  onOpenHistory,
}) => {
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [roomFilter, setRoomFilter] = useState<string>('');
  const [threshold, setThreshold] = useState<ThresholdFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('count_desc');

  const studentById = useMemo(() => {
    const map = new Map<string, LateStudent>();
    for (const s of students) {
      if (s.id) map.set(s.id, s);
    }
    return map;
  }, [students]);

  const rows: StudentSummaryRow[] = useMemo(() => {
    const grouped = new Map<string, LateRecord[]>();
    for (const rec of yearRecords) {
      const arr = grouped.get(rec.studentId);
      if (arr) arr.push(rec);
      else grouped.set(rec.studentId, [rec]);
    }

    const result: StudentSummaryRow[] = [];
    for (const [studentId, recs] of grouped.entries()) {
      recs.sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        if (d !== 0) return d;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
      const latest = recs[recs.length - 1];
      const profile = studentById.get(studentId) || null;
      const count = recs.length;
      const latestRule = resolveDisciplineRule(count, settings.rules);
      const totalPoints = recs.reduce((sum, r) => {
        const rule = resolveDisciplineRule(r.seq, settings.rules);
        return sum + (rule?.points ?? 0);
      }, 0);

      const prefix = profile?.prefix || latest.studentSnapshot.prefix;
      const firstName = profile?.firstName || latest.studentSnapshot.firstName;
      const lastName = profile?.lastName || latest.studentSnapshot.lastName;

      result.push({
        studentId,
        student: profile,
        displayName: `${prefix}${firstName} ${lastName}`,
        nameKey: profile?.nameKey || `${firstName} ${lastName}`.toLowerCase(),
        level: profile?.lastLevel ?? latest.studentSnapshot.level,
        room: profile?.lastRoom ?? latest.studentSnapshot.room,
        count,
        latestDate: latest.date,
        totalPoints,
        measureText: latestRule?.measureText || '-',
        guardianMustAttend: Boolean(latestRule?.guardianMustAttend),
      });
    }
    return result;
  }, [yearRecords, studentById, settings.rules]);

  // Detect suspected duplicate student profiles in the current year (Levenshtein <= 2)
  const suspectedDuplicates = useMemo(() => {
    if (rows.length > 350) return []; // guard O(n^2) on very large years
    const pairs: Array<{ a: StudentSummaryRow; b: StudentSummaryRow }> = [];
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const keyA = rows[i].nameKey;
        const keyB = rows[j].nameKey;
        if (!keyA || !keyB) continue;
        if (Math.abs(keyA.length - keyB.length) > 2) continue;
        const dist = levenshtein(keyA, keyB);
        if (dist <= 2) {
          pairs.push({ a: rows[i], b: rows[j] });
          if (pairs.length >= 5) return pairs;
        }
      }
    }
    return pairs;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = stripThaiToneMarks(search.trim().toLowerCase());
    const parsedLevel = levelFilter === 'all' ? null : Number(levelFilter);
    const parsedRoom = roomFilter.trim() ? Number(roomFilter.trim()) : null;

    const list = rows.filter((row) => {
      if (parsedLevel !== null && row.level !== parsedLevel) return false;
      if (parsedRoom !== null && !Number.isNaN(parsedRoom) && row.room !== parsedRoom) return false;
      if (threshold === 'repeat2' && row.count < 2) return false;
      if (threshold === 'repeat3' && row.count < 3) return false;
      if (threshold === 'guardian' && !row.guardianMustAttend) return false;
      if (q) {
        const hay = stripThaiToneMarks(
          `${row.displayName} ม.${row.level}/${row.room}`.toLowerCase()
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'count_desc') {
        if (a.count !== b.count) return b.count - a.count;
        return b.latestDate.localeCompare(a.latestDate);
      }
      if (sortBy === 'latest_desc') {
        const d = b.latestDate.localeCompare(a.latestDate);
        if (d !== 0) return d;
        return b.count - a.count;
      }
      if (sortBy === 'class_asc') {
        if (a.level !== b.level) return a.level - b.level;
        if (a.room !== b.room) return a.room - b.room;
        return a.nameKey.localeCompare(b.nameKey, 'th');
      }
      return a.nameKey.localeCompare(b.nameKey, 'th');
    });

    return list;
  }, [rows, search, levelFilter, roomFilter, threshold, sortBy]);

  const totalRepeat2 = useMemo(() => rows.filter((r) => r.count >= 2).length, [rows]);
  const totalGuardian = useMemo(() => rows.filter((r) => r.guardianMustAttend).length, [rows]);

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">รวมรายการปี {academicYearTH}</div>
          <div className="text-2xl font-bold text-heading tabular-nums mt-0.5">
            {yearRecords.length}
          </div>
        </div>
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">จำนวนนักเรียนทั้งหมด</div>
          <div className="text-2xl font-bold text-heading tabular-nums mt-0.5">
            {rows.length}
          </div>
        </div>
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">สายซ้ำ (2+ ครั้ง)</div>
          <div className={`text-2xl font-bold tabular-nums mt-0.5 ${totalRepeat2 > 0 ? 'text-warning' : 'text-heading'}`}>
            {totalRepeat2}
          </div>
        </div>
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-3.5 shadow-editorial-sm">
          <div className="text-[11px] text-text-muted">ต้องเชิญผู้ปกครอง</div>
          <div className={`text-2xl font-bold tabular-nums mt-0.5 ${totalGuardian > 0 ? 'text-error' : 'text-heading'}`}>
            {totalGuardian}
          </div>
        </div>
      </div>

      {/* Suspected Duplicate Profiles Banner */}
      {suspectedDuplicates.length > 0 && (
        <div className="bg-warning-bg border border-warning/35 rounded-sm p-3.5 text-xs space-y-2">
          <div className="flex items-center gap-2 font-semibold text-warning">
            <GitMerge size={16} />
            <span>ตรวจพบรายชื่อที่อาจซ้ำหรือสะกดใกล้เคียงกัน ({suspectedDuplicates.length} คู่)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {suspectedDuplicates.map(({ a, b }) => (
              <button
                key={`${a.studentId}-${b.studentId}`}
                type="button"
                onClick={() => onOpenHistory(a.studentId)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface border border-warning/40 rounded-sm text-[11px] text-text hover:border-brand hover:text-accent transition-colors cursor-pointer"
              >
                <span>
                  {a.displayName} ({a.count}) ↔ {b.displayName} ({b.count})
                </span>
                <span className="text-accent font-semibold">ตรวจสอบ/รวม</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm p-4 shadow-editorial-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-heading mb-1">ปีการศึกษา</label>
          <select
            value={academicYearTH}
            onChange={(e) => onChangeAcademicYear(Number(e.target.value))}
            className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-gold tabular-nums"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                ปีการศึกษา {y}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-semibold text-heading mb-1">ค้นหาชื่อนักเรียน</label>
          <div className="relative">
            <MagnifyingGlass
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="พิมพ์ชื่อ นามสกุล หรือห้อง"
              className="w-full pl-8 pr-2.5 py-1.5 border border-gold-border/30 bg-surface text-text rounded-sm focus:outline-none focus:border-gold"
            />
          </div>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-heading mb-1">ระดับชั้น</label>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-gold"
          >
            <option value="all">ทุกระดับชั้น</option>
            {settings.levels.map((lvl) => (
              <option key={lvl} value={String(lvl)}>
                ม.{lvl}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-1">
          <label className="block text-[11px] font-semibold text-heading mb-1">ห้อง</label>
          <input
            type="number"
            min={1}
            max={settings.maxRoom}
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            placeholder="ทุกห้อง"
            className="w-full border border-gold-border/30 bg-surface text-text px-2 py-1.5 rounded-sm focus:outline-none focus:border-gold tabular-nums"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-heading mb-1">ระดับการสาย</label>
          <select
            value={threshold}
            onChange={(e) => setThreshold(e.target.value as ThresholdFilter)}
            className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-gold"
          >
            <option value="all">ทั้งหมด</option>
            <option value="repeat2">ตั้งแต่ 2 ครั้งขึ้นไป</option>
            <option value="repeat3">ตั้งแต่ 3 ครั้งขึ้นไป</option>
            <option value="guardian">ต้องเชิญผู้ปกครอง</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-heading mb-1">เรียงลำดับ</label>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-1.5 rounded-sm focus:outline-none focus:border-gold"
          >
            <option value="count_desc">ครั้งมาก → น้อย</option>
            <option value="latest_desc">วันที่สายล่าสุด</option>
            <option value="class_asc">ชั้น/ห้อง</option>
            <option value="name_asc">ชื่อ ก–ฮ</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดสรุปรายบุคคล...</div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-text-muted">
            {rows.length === 0
              ? `ยังไม่มีข้อมูลการเข้าแถวสายในปีการศึกษา ${academicYearTH}`
              : 'ไม่พบนักเรียนที่ตรงกับเงื่อนไขที่เลือก'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4 w-12 text-center">#</th>
                  <th className="py-3 px-4">ชื่อ-นามสกุล</th>
                  <th className="py-3 px-4 whitespace-nowrap">ชั้นล่าสุด</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">สะสม (ครั้ง)</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">ตัดคะแนน</th>
                  <th className="py-3 px-4 whitespace-nowrap">ล่าสุดเมื่อ</th>
                  <th className="py-3 px-4">มาตรการล่าสุด</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">ประวัติ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {filteredRows.map((row, idx) => (
                  <tr key={row.studentId} className="hover:bg-bg-alt/60 transition-colors">
                    <td className="py-3 px-4 text-center text-text-muted tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenHistory(row.studentId)}
                          className="font-medium text-heading hover:text-accent hover:underline text-left cursor-pointer"
                        >
                          {row.displayName}
                        </button>
                        <OffenseChip
                          seq={row.count}
                          guardianMustAttend={row.guardianMustAttend}
                          compact
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-text">
                      {formatClassShort(row.level, row.room)}
                    </td>
                    <td className="py-3 px-4 text-center font-bold tabular-nums text-heading">
                      {row.count}
                    </td>
                    <td
                      className={`py-3 px-4 text-center font-semibold tabular-nums whitespace-nowrap ${
                        row.totalPoints > 0 ? 'text-error' : 'text-text-muted'
                      }`}
                    >
                      {row.totalPoints > 0 ? `-${row.totalPoints}` : '0'}
                    </td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                      {formatThaiDisplayDate(row.latestDate)}
                    </td>
                    <td className="py-3 px-4 text-text-muted max-w-[260px]">
                      <span className="line-clamp-2">{row.measureText}</span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenHistory(row.studentId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-gold-border/30 text-accent hover:bg-brand-soft rounded-sm transition-colors cursor-pointer"
                      >
                        <UserList size={13} />
                        <span>ดูประวัติ</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
