/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { collection, getDocs, doc, setDoc, deleteDoc, updateDoc, addDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AdminUser, AdminRole, AuditLogItem } from '../types';
import { useAdminAuth } from './AdminAuthContext';
import { formatThaiDateTime } from '../lib/format';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  editor: 'Editor',
  discipline: 'ฝ่ายวินัยนักเรียน',
};

const ROLE_BADGE_CLASSES: Record<AdminRole, string> = {
  super_admin: 'bg-brand text-brand-contrast',
  admin: 'bg-gold text-anchor-bg',
  editor: 'bg-brand-soft text-accent',
  discipline: 'bg-warning-bg text-warning border border-warning/30',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  grant: 'เพิ่ม/เปิดสิทธิ์',
  change_role: 'เปลี่ยนบทบาท',
  revoke: 'ถอน/ระงับสิทธิ์',
  create: 'บันทึกสาย',
  edit: 'แก้ไขรายการสาย',
  delete: 'ลบรายการสาย',
  merge: 'รวมรายชื่อซ้ำ',
  purge_year: 'ลบข้อมูลปีการศึกษา',
  purge_sample: 'ลบข้อมูลตัวอย่าง',
  update_settings: 'แก้ไขตั้งค่าฝ่ายวินัย',
};

const formatRoleName = (role?: string): string => {
  if (!role) return '-';
  if (role === 'inactive') return 'ระงับใช้งาน';
  return ROLE_LABELS[role as AdminRole] || role;
};

interface PendingAction {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

export const AdminUsers: React.FC = () => {
  const { user, isSuperAdmin } = useAdminAuth();
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'users' | 'audit'>('users');
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Add User Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('editor');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'admins'));
      const list: AdminUser[] = [];
      snap.forEach((d) => {
        list.push(d.data() as AdminUser);
      });
      setAdmins(list);

      if (isSuperAdmin) {
        const auditSnap = await getDocs(collection(db, 'auditLogs'));
        const logs: AuditLogItem[] = [];
        auditSnap.forEach((d) => {
          logs.push({ id: d.id, ...d.data() } as AuditLogItem);
        });
        logs.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
        setAuditLogs(logs);
      }
    } catch (err) {
      console.warn("Could not load admins:", err);
      setBannerError("ไม่สามารถโหลดรายชื่อผู้ดูแลระบบได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [isSuperAdmin]);

  const canManageTarget = (adm: AdminUser): boolean => {
    const isSelf = adm.email.toLowerCase() === user?.email?.toLowerCase();
    if (isSelf) return false;
    if (isSuperAdmin) return true;
    // Non-super_admin (admin) may manage editor accounts only
    return adm.role === 'editor';
  };

  const countActiveSuperAdmins = (): number =>
    admins.filter((a) => a.role === 'super_admin' && a.active).length;

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg("กรุณาระบุอีเมล Google ให้ถูกต้อง");
      return;
    }

    if (!isSuperAdmin && newRole !== 'editor') {
      setErrorMsg("สิทธิ์ของท่านสามารถเพิ่มได้เฉพาะบทบาท Editor เท่านั้น");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setBannerError(null);

    try {
      const ref = doc(db, 'admins', cleanEmail);
      const newAdminDoc: AdminUser = {
        email: cleanEmail,
        displayName: newDisplayName.trim() || cleanEmail.split('@')[0],
        role: isSuperAdmin ? newRole : 'editor',
        active: true,
        addedBy: user?.email || 'admin',
        addedAt: new Date().toISOString()
      };

      await setDoc(ref, newAdminDoc);

      // Record Audit Log
      await addDoc(collection(db, 'auditLogs'), {
        module: 'admin',
        action: 'grant',
        targetEmail: cleanEmail,
        toRole: newAdminDoc.role,
        byEmail: user?.email || 'admin',
        at: new Date().toISOString()
      });

      setIsAddModalOpen(false);
      setNewEmail('');
      setNewDisplayName('');
      setNewRole('editor');
      await fetchUsers();
      setSuccessModalTitle(`เพิ่มสิทธิ์${ROLE_LABELS[newAdminDoc.role]} ให้ ${cleanEmail} เรียบร้อยแล้ว`);
    } catch (err: unknown) {
      console.error("Add admin failed:", err);
      setErrorMsg("เกิดข้อผิดพลาดในการเพิ่มผู้ดูแล กรุณาตรวจสอบสิทธิ์ของท่าน");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = (admin: AdminUser) => {
    setBannerError(null);
    if (!canManageTarget(admin)) {
      setBannerError("ท่านไม่มีสิทธิ์แก้ไขสถานะของบัญชีนี้");
      return;
    }

    if (admin.role === 'super_admin' && admin.active && countActiveSuperAdmins() <= 1) {
      setBannerError("ไม่สามารถระงับ Super Admin คนสุดท้ายของระบบได้");
      return;
    }

    const nextState = !admin.active;
    const actionText = nextState ? "เปิดใช้งาน" : "ระงับการใช้งานชั่วคราว";

    setPendingAction({
      title: `ยืนยันการ${actionText}`,
      message: `คุณแน่ใจว่าต้องการ${actionText}ผู้ใช้ ${admin.email} (${ROLE_LABELS[admin.role] || admin.role}) หรือไม่?`,
      confirmLabel: nextState ? 'เปิดใช้งาน' : 'ระงับชั่วคราว',
      danger: !nextState,
      onConfirm: async () => {
        await updateDoc(doc(db, 'admins', admin.email.toLowerCase()), {
          active: nextState
        });

        await addDoc(collection(db, 'auditLogs'), {
          module: 'admin',
          action: nextState ? 'grant' : 'revoke',
          targetEmail: admin.email,
          fromRole: admin.role,
          toRole: nextState ? admin.role : 'inactive',
          byEmail: user?.email || 'admin',
          at: new Date().toISOString()
        });

        await fetchUsers();
        setSuccessModalTitle(nextState ? 'เปิดใช้งานบัญชีผู้ดูแลเรียบร้อยแล้ว' : 'ระงับบัญชีผู้ดูแลชั่วคราวเรียบร้อยแล้ว');
      },
    });
  };

  const handleChangeRole = (admin: AdminUser, nextRole: AdminRole) => {
    setBannerError(null);
    if (!isSuperAdmin || admin.email.toLowerCase() === user?.email?.toLowerCase()) {
      setBannerError("ท่านไม่มีสิทธิ์เปลี่ยนบทบาทของบัญชีนี้");
      return;
    }
    if (admin.role === nextRole) return;

    if (admin.role === 'super_admin' && admin.active && countActiveSuperAdmins() <= 1) {
      setBannerError("ไม่สามารถลดสิทธิ์ Super Admin คนสุดท้ายของระบบได้");
      return;
    }

    setPendingAction({
      title: 'ยืนยันการเปลี่ยนบทบาท',
      message: `เปลี่ยนบทบาทของ ${admin.email} จาก "${ROLE_LABELS[admin.role]}" เป็น "${ROLE_LABELS[nextRole]}" ใช่หรือไม่?`,
      confirmLabel: 'บันทึกบทบาท',
      onConfirm: async () => {
        await updateDoc(doc(db, 'admins', admin.email.toLowerCase()), {
          role: nextRole
        });

        await addDoc(collection(db, 'auditLogs'), {
          module: 'admin',
          action: 'change_role',
          targetEmail: admin.email,
          fromRole: admin.role,
          toRole: nextRole,
          byEmail: user?.email || 'admin',
          at: new Date().toISOString()
        });

        await fetchUsers();
        setSuccessModalTitle(`เปลี่ยนบทบาท ${admin.email} เป็น ${ROLE_LABELS[nextRole]} เรียบร้อยแล้ว`);
      },
    });
  };

  const handleRevokeAdmin = (admin: AdminUser) => {
    setBannerError(null);
    if (!isSuperAdmin || admin.email.toLowerCase() === user?.email?.toLowerCase()) {
      setBannerError("ท่านไม่มีสิทธิ์ถอนสิทธิ์ของบัญชีนี้");
      return;
    }

    if (admin.role === 'super_admin' && admin.active && countActiveSuperAdmins() <= 1) {
      setBannerError("ไม่สามารถถอนสิทธิ์ Super Admin คนสุดท้ายของระบบได้");
      return;
    }

    setPendingAction({
      title: 'ยืนยันการถอนสิทธิ์ถาวร',
      message: `คุณแน่ใจว่าต้องการถอนสิทธิ์ผู้ดูแล ${admin.email} (${ROLE_LABELS[admin.role] || admin.role}) ถาวรใช่หรือไม่?`,
      confirmLabel: 'ถอนสิทธิ์ถาวร',
      danger: true,
      onConfirm: async () => {
        await deleteDoc(doc(db, 'admins', admin.email.toLowerCase()));

        await addDoc(collection(db, 'auditLogs'), {
          module: 'admin',
          action: 'revoke',
          targetEmail: admin.email,
          fromRole: admin.role,
          byEmail: user?.email || 'admin',
          at: new Date().toISOString()
        });

        await fetchUsers();
        setSuccessModalTitle(`ถอนสิทธิ์ ${admin.email} เรียบร้อยแล้ว`);
      },
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    setBannerError(null);
    try {
      await pendingAction.onConfirm();
      setPendingAction(null);
    } catch (err) {
      console.error("Admin user action failed:", err);
      setBannerError("ดำเนินการไม่สำเร็จ กรุณาตรวจสอบสิทธิ์หรือลองใหม่อีกครั้ง");
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            ผู้ดูแลระบบและสิทธิ์การเข้าถึง (RBAC)
          </h1>
          <p className="text-xs text-text-muted">
            จัดการบัญชี Google ที่ได้รับสิทธิ์บริหารจัดการเว็บไซต์องค์การนักเรียน และฝ่ายวินัยนักเรียน
          </p>
        </div>

        <button
          onClick={() => {
            setErrorMsg(null);
            setNewRole('editor');
            setIsAddModalOpen(true);
          }}
          className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors shadow-sm self-start sm:self-auto"
        >
          + เพิ่มผู้ดูแลระบบใหม่
        </button>
      </div>

      {bannerError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-3 bg-error-bg text-error text-xs border-l-2 border-error rounded-sm"
        >
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="text-error/80 hover:text-error font-semibold shrink-0"
            aria-label="ปิดข้อความแจ้งเตือน"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-gold-border/15 text-xs font-medium pb-2">
        <button
          onClick={() => setTab('users')}
          className={`pb-2 transition-colors relative ${
            tab === 'users' ? 'text-accent font-semibold' : 'text-text-muted hover:text-heading'
          }`}
        >
          <span>รายชื่อผู้ดูแลระบบ ({admins.length})</span>
          {tab === 'users' && <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />}
        </button>

        {isSuperAdmin && (
          <button
            onClick={() => setTab('audit')}
            className={`pb-2 transition-colors relative ${
              tab === 'audit' ? 'text-accent font-semibold' : 'text-text-muted hover:text-heading'
            }`}
          >
            <span>ประวัติการดำเนินการ (Audit Log)</span>
            {tab === 'audit' && <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gold" />}
          </button>
        )}
      </div>

      {tab === 'users' && (
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-xs text-text-muted">กำลังโหลด...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                  <tr>
                    <th className="py-3 px-4">ชื่อ</th>
                    <th className="py-3 px-4">อีเมล Google</th>
                    <th className="py-3 px-4">บทบาท (Role)</th>
                    <th className="py-3 px-4">สถานะ</th>
                    <th className="py-3 px-4">ผู้ให้สิทธิ์</th>
                    <th className="py-3 px-4 text-center">การจัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gold-border/10">
                  {admins.map((adm) => {
                    const isSelf = adm.email.toLowerCase() === user?.email?.toLowerCase();
                    const manageable = canManageTarget(adm);
                    return (
                      <tr key={adm.email} className="hover:bg-bg-alt/60 transition-colors">
                        <td className="py-3 px-4 font-medium text-text">
                          {adm.displayName || adm.email.split('@')[0]}
                          {isSelf && <span className="ml-2 text-[10px] text-text-muted">(คุณ)</span>}
                        </td>
                        <td className="py-3 px-4 font-mono text-accent">
                          {adm.email}
                        </td>
                        <td className="py-3 px-4">
                          {isSuperAdmin && !isSelf ? (
                            <select
                              aria-label={`เปลี่ยนบทบาทของ ${adm.email}`}
                              value={adm.role}
                              onChange={(e) => handleChangeRole(adm, e.target.value as AdminRole)}
                              className="text-[11px] px-2 py-1 rounded-sm border border-gold-border/30 bg-surface text-text focus:outline-none focus:border-gold"
                            >
                              <option value="editor">{ROLE_LABELS.editor}</option>
                              <option value="discipline">{ROLE_LABELS.discipline}</option>
                              <option value="admin">{ROLE_LABELS.admin}</option>
                              <option value="super_admin">{ROLE_LABELS.super_admin}</option>
                            </select>
                          ) : (
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-medium inline-block ${
                                ROLE_BADGE_CLASSES[adm.role] || 'bg-brand-soft text-accent'
                              }`}
                            >
                              {ROLE_LABELS[adm.role] || adm.role}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {adm.active ? (
                            <span className="text-success font-medium">ใช้งานอยู่</span>
                          ) : (
                            <span className="text-error font-medium">ระงับชั่วคราว</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-text-muted">
                          {adm.addedBy}
                        </td>
                        <td className="py-3 px-4 text-center space-x-2">
                          {manageable ? (
                            <>
                              <button
                                onClick={() => handleToggleActive(adm)}
                                className="text-text-muted hover:text-heading hover:underline text-xs"
                              >
                                {adm.active ? 'ระงับ' : 'เปิดใช้'}
                              </button>
                              {isSuperAdmin && (
                                <button
                                  onClick={() => handleRevokeAdmin(adm)}
                                  className="text-error hover:underline text-xs"
                                >
                                  ถอนสิทธิ์
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="text-text-muted/50">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && isSuperAdmin && (
        <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4">วันเวลา</th>
                  <th className="py-3 px-4">การกระทำ</th>
                  <th className="py-3 px-4">เป้าหมาย / รายละเอียด</th>
                  <th className="py-3 px-4">บทบาท / หมวด</th>
                  <th className="py-3 px-4">ผู้ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {auditLogs.map((log) => {
                  const isDisciplineLog = log.module === 'discipline';
                  const roleDetail = isDisciplineLog
                    ? 'ฝ่ายวินัยนักเรียน'
                    : log.action === 'change_role' && log.fromRole && log.toRole
                    ? `${formatRoleName(log.fromRole)} → ${formatRoleName(log.toRole)}`
                    : formatRoleName(log.toRole || log.fromRole);

                  return (
                    <tr key={log.id} className="hover:bg-bg-alt/60 transition-colors">
                      <td className="py-2.5 px-4 text-text-muted whitespace-nowrap">
                        {formatThaiDateTime(log.at)}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-heading whitespace-nowrap">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className={`py-2.5 px-4 ${isDisciplineLog ? 'text-text' : 'font-mono text-accent'}`}>
                        {log.summary || log.targetEmail || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-text-muted whitespace-nowrap">
                        {roleDetail}
                      </td>
                      <td className="py-2.5 px-4 text-text-muted whitespace-nowrap">
                        {log.byEmail}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Admin Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/40 max-w-md w-full p-6 space-y-5 shadow-editorial">
            <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
              <h2 className="font-serif text-lg font-semibold text-heading">
                เพิ่มผู้ดูแลระบบใหม่
              </h2>
              <button onClick={() => setIsAddModalOpen(false)} className="text-text-muted hover:text-heading">
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-error-bg text-error text-xs border-l-2 border-error">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleAddAdmin} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  อีเมล Google ของผู้ใช้ *
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full input-underline"
                  required
                />
                <p className="text-[11px] text-text-muted mt-1">
                  เมื่อเพิ่มแล้ว บุคคลนี้จะสามารถล็อกอินด้วย Google Account เพื่อเข้าสู่ระบบได้ทันที
                </p>
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">
                  ชื่อที่แสดง (Display Name)
                </label>
                <input
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="w-full input-underline"
                />
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">
                  บทบาท (Role) *
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  className="w-full border border-gold-border/30 bg-surface text-text p-2 rounded-sm focus:outline-none focus:border-gold"
                >
                  <option value="editor">Editor (จัดการข่าว, กิจกรรม, เอกสาร และตอบเรื่องร้องเรียน)</option>
                  {isSuperAdmin && (
                    <option value="discipline">ฝ่ายวินัยนักเรียน (บันทึกนักเรียนเข้าแถวสายเท่านั้น)</option>
                  )}
                  {isSuperAdmin && (
                    <option value="admin">Admin (จัดการเนื้อหาทั้งหมด + เพิ่ม/ถอน Editor)</option>
                  )}
                  {isSuperAdmin && (
                    <option value="super_admin">Super Admin (สิทธิ์สูงสุด บริหารจัดการผู้ดูแลทั้งหมด)</option>
                  )}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gold-border/20">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt transition-colors"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors"
                >
                  {saving ? 'กำลังบันทึก...' : 'เพิ่มสิทธิ์ผู้ดูแล'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {pendingAction && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="rbac-confirm-title"
          className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-surface-elevated rounded-sm border border-gold-border/40 max-w-sm w-full p-6 space-y-4 shadow-editorial">
            <h2 id="rbac-confirm-title" className="font-serif text-base font-semibold text-heading">
              {pendingAction.title}
            </h2>
            <p className="text-xs text-text-muted leading-relaxed">
              {pendingAction.message}
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-gold-border/15 text-xs">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt transition-colors"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={executePendingAction}
                className={`px-4 py-2 rounded-sm transition-colors ${
                  pendingAction.danger
                    ? 'bg-error text-brand-contrast hover:opacity-90'
                    : 'bg-brand text-brand-contrast hover:bg-brand-hover'
                }`}
              >
                {actionBusy ? 'กำลังดำเนินการ...' : pendingAction.confirmLabel}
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
