/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import { DisciplineSettings, LateRecord, LateStudentPrefix } from '../../../types';
import { LATE_STUDENT_PREFIXES } from '../../../lib/disciplineUtils';
import { UpdateLateRecordInput } from '../../../lib/disciplineService';

interface EditLateRecordModalProps {
  record: LateRecord | null;
  settings: DisciplineSettings;
  onClose: () => void;
  onSave: (record: LateRecord, updates: UpdateLateRecordInput) => Promise<void>;
}

export const EditLateRecordModal: React.FC<EditLateRecordModalProps> = ({
  record,
  settings,
  onClose,
  onSave,
}) => {
  const [prefix, setPrefix] = useState<LateStudentPrefix>('นาย');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [level, setLevel] = useState<number>(settings.levels[0] ?? 1);
  const [room, setRoom] = useState<string>('1');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [syncProfile, setSyncProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!record) return;
    setPrefix(record.studentSnapshot.prefix);
    setFirstName(record.studentSnapshot.firstName);
    setLastName(record.studentSnapshot.lastName);
    setLevel(record.studentSnapshot.level);
    setRoom(String(record.studentSnapshot.room));
    setDate(record.date);
    setNote(record.note || '');
    setSyncProfile(true);
    setErrorMsg(null);
  }, [record]);

  useEffect(() => {
    if (!record) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [record, saving, onClose]);

  if (!record) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const parsedRoom = Number(room);

    if (!trimmedFirst || !trimmedLast) {
      setErrorMsg('กรุณากรอกชื่อและนามสกุลให้ครบถ้วน');
      return;
    }
    if (!Number.isInteger(parsedRoom) || parsedRoom < 1 || parsedRoom > settings.maxRoom) {
      setErrorMsg(`กรุณาระบุเลขห้องระหว่าง 1 ถึง ${settings.maxRoom}`);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorMsg('กรุณาเลือกวันที่ให้ถูกต้อง');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSave(record, {
        prefix,
        firstName: trimmedFirst,
        lastName: trimmedLast,
        level,
        room: parsedRoom,
        date,
        note: note.trim().slice(0, 100),
        syncStudentProfile: syncProfile,
      });
      onClose();
    } catch (err) {
      console.error('Failed to update late record:', err);
      setErrorMsg('ไม่สามารถบันทึกการแก้ไขได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-late-record-title"
      className="fixed inset-0 z-[95] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="bg-surface-elevated border border-gold-border/40 rounded-sm max-w-md w-full p-5 sm:p-6 space-y-4 shadow-editorial">
        <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
          <h2 id="edit-late-record-title" className="font-serif text-lg font-semibold text-heading">
            แก้ไขรายการเข้าแถวสาย
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="text-text-muted hover:text-heading p-1 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="p-2.5 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-heading mb-1">วันที่ *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block font-semibold text-heading mb-1">คำนำหน้า *</label>
              <select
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-heading mb-1">ชื่อ *</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                maxLength={100}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              />
            </div>
            <div>
              <label className="block font-semibold text-heading mb-1">นามสกุล *</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                maxLength={100}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-heading mb-1">ระดับชั้น *</label>
              <select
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
            <div>
              <label className="block font-semibold text-heading mb-1">
                ห้อง (1–{settings.maxRoom}) *
              </label>
              <input
                type="number"
                min={1}
                max={settings.maxRoom}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                required
                className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-heading mb-1">
              หมายเหตุ (ไม่บังคับ · สูงสุด 100 ตัวอักษร)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={100}
              placeholder="เช่น รถติด, มาหลัง 08:00 น."
              className="w-full border border-gold-border/30 bg-surface text-text px-2.5 py-2 rounded-sm focus:outline-none focus:border-gold"
            />
          </div>

          <label className="flex items-start gap-2 text-[11px] text-text-muted pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncProfile}
              onChange={(e) => setSyncProfile(e.target.checked)}
              className="mt-0.5 accent-[var(--color-brand)]"
            />
            <span>
              อัปเดตชื่อและห้องเรียนล่าสุดในทะเบียนนักเรียนด้วย (หากเปลี่ยนวันที่ ระบบจะคำนวณลำดับครั้งใหม่ให้อัตโนมัติ)
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/20">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors font-medium cursor-pointer disabled:opacity-60"
            >
              {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
