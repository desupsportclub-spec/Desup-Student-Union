/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { collection, getDocs, getDocsFromCache, doc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DownloadItem, FileExtensionType } from '../types';
import { formatThaiDate } from '../lib/format';
import { CornerBracket } from '../components/common/Ornament';
import { saveDownloadWithChunks, deleteDownloadWithChunks, resolveDownloadUrl } from '../lib/downloadStorage';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import { getCachedDownloadsSync, replaceCachedDownloadsList } from '../lib/publicDataService';
import { hasAnyEnTranslation } from '../lib/l10n';
import { AdminEnStatusBadge } from './AdminLangTabs';

export const AdminDownloads: React.FC = () => {
  const initialCached = getCachedDownloadsSync();
  const [downloads, setDownloads] = useState<DownloadItem[]>(() =>
    initialCached ? [...initialCached].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')) : []
  );
  const [loading, setLoading] = useState(!initialCached);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DownloadItem | null>(null);

  // ฟิลด์ข้อมูลฟอร์ม (ชื่อเอกสารรองรับทั้ง TH และ EN ส่วนไฟล์ใช้ร่วมกัน)
  const [title, setTitle] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [fileType, setFileType] = useState<FileExtensionType>('pdf');
  const [fileUrl, setFileUrl] = useState('');
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [fileSizeText, setFileSizeText] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDownloads = async () => {
    let hasShown = downloads.length > 0;
    if (!hasShown) {
      try {
        const cachedSnap = await getDocsFromCache(collection(db, 'downloads'));
        if (!cachedSnap.empty) {
          const cachedList: DownloadItem[] = [];
          cachedSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as DownloadItem));
          cachedList.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setDownloads(cachedList);
          setLoading(false);
          hasShown = true;
        }
      } catch {
        // Ignore cache miss
      }
    }
    if (!hasShown) setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'downloads'));
      const list: DownloadItem[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as DownloadItem);
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setDownloads(list);
      replaceCachedDownloadsList(list);
    } catch (err) {
      console.warn("Could not fetch downloads:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDownloads();
  }, []);

  const handleOpenCreate = () => {
    setEditingItem(null);
    setTitle('');
    setTitleEn('');
    setFileType('pdf');
    setFileUrl('');
    setSelectedFileName('');
    setFileSizeText('');
    setFileSizeBytes(0);
    setUploadMode('file');
    setUploadProgress(0);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = async (item: DownloadItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setTitleEn(item.titleEn || '');
    setFileType(item.fileType);
    setFileUrl(item.fileUrl || '');
    setSelectedFileName(item.fileName || '');
    setFileSizeText(item.fileSize ? `${(item.fileSize / (1024 * 1024)).toFixed(2)} MB` : '');
    setFileSizeBytes(item.fileSize || 0);
    setUploadMode(item.isChunked || item.fileUrl?.startsWith('data:') ? 'file' : 'url');
    setUploadProgress(0);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    // Check size (max 15MB via chunked Firestore storage)
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("ไฟล์มีขนาดใหญ่เกิน 15MB กรุณาเลือกไฟล์ที่เล็กลง หรือใช้การระบุลิงก์ภายนอก");
      return;
    }

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'pdf') setFileType('pdf');
    else if (ext === 'docx' || ext === 'doc') setFileType('docx');
    else if (ext === 'xlsx' || ext === 'xls') setFileType('xlsx');

    setSelectedFileName(file.name);
    setFileSizeBytes(file.size);
    setFileSizeText(`${(file.size / (1024 * 1024)).toFixed(2)} MB`);
    if (!title) {
      setTitle(file.name.replace(/\.[^/.]+$/, ""));
    }

    const reader = new FileReader();
    reader.onload = () => {
      setFileUrl(reader.result as string);
    };
    reader.onerror = () => {
      setErrorMsg("ไม่สามารถอ่านไฟล์จากเครื่องได้ กรุณาลองใหม่อีกครั้ง");
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const hasExistingChunkedFile = !!(editingItem?.isChunked && !fileUrl);
    if (!title.trim() || (!fileUrl.trim() && !hasExistingChunkedFile)) {
      setErrorMsg("กรุณาระบุชื่อเอกสารและเลือกไฟล์หรือระบุลิงก์");
      return;
    }

    setSaving(true);
    setUploadProgress(5);
    try {
      const id = editingItem?.id || doc(collection(db, 'downloads')).id;

      // If editing a chunked document without picking a new file, update metadata only by preserving chunks via resolved URL or re-saving metadata
      let finalFileUrl = fileUrl.trim();
      if (hasExistingChunkedFile && editingItem) {
        // Fetch chunks to keep existing file intact when only editing title/category
        const existingSnap = await getDocs(collection(db, 'downloads', id, 'chunks'));
        const parts: { index: number; data: string }[] = [];
        existingSnap.forEach((d) => parts.push(d.data() as { index: number; data: string }));
        parts.sort((a, b) => a.index - b.index);
        finalFileUrl = parts.map((p) => p.data).join('');
      }

      const meta: Omit<DownloadItem, 'id'> = {
        title: title.trim(),
        titleEn: titleEn.trim(),
        category: editingItem?.category || 'student',
        fileType,
        fileUrl: finalFileUrl,
        fileName: selectedFileName || editingItem?.fileName || '',
        fileSize: fileSizeBytes || editingItem?.fileSize || 0,
        downloads: editingItem?.downloads || 0,
        createdAt: editingItem?.createdAt || new Date().toISOString()
      };

      await saveDownloadWithChunks(id, meta, (pct) => setUploadProgress(pct));
      const savedItem: DownloadItem = {
        ...meta,
        id,
        isChunked: meta.fileUrl.length > 750_000,
      };
      if (savedItem.isChunked) savedItem.fileUrl = '';
      const nextList = (
        editingItem
          ? downloads.map((d) => (d.id === id ? savedItem : d))
          : [savedItem, ...downloads]
      ).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setDownloads(nextList);
      replaceCachedDownloadsList(nextList);
      setIsModalOpen(false);
      setSuccessModalTitle(editingItem ? 'แก้ไขเอกสารเรียบร้อยแล้ว' : 'บันทึกและอัปโหลดเอกสารเรียบร้อยแล้ว');
    } catch (err) {
      console.error("Save download failed:", err);
      setErrorMsg("เกิดข้อผิดพลาดในการบันทึกเอกสารลงฐานข้อมูล กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSaving(false);
      setUploadProgress(0);
    }
  };

  const handleDelete = async (id: string, itemTitle: string) => {
    if (!window.confirm(`คุณแน่ใจว่าต้องการลบเอกสาร "${itemTitle}" หรือไม่?`)) return;
    try {
      await deleteDownloadWithChunks(id);
      const nextList = downloads.filter((d) => d.id !== id);
      setDownloads(nextList);
      replaceCachedDownloadsList(nextList);
      setSuccessModalTitle('ลบเอกสารเรียบร้อยแล้ว');
    } catch (err) {
      console.error("Delete download failed:", err);
    }
  };

  const handleAdminPreview = async (item: DownloadItem) => {
    if (!item.id) return;
    setPreviewingId(item.id);
    try {
      const resolved = await resolveDownloadUrl(item);
      const a = document.createElement('a');
      a.href = resolved.url;
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error('Preview error:', err);
    } finally {
      setPreviewingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            จัดการเอกสารดาวน์โหลด
          </h1>
          <p className="text-xs text-text-muted mt-1">
            รองรับการอัปโหลดไฟล์ PDF จากเครื่องโดยตรง (สูงสุด 15MB) พร้อมระบบเปิดดูและพิมพ์ออนไลน์
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleOpenCreate}
            className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors shadow-sm self-start sm:self-auto"
          >
            + เพิ่มเอกสารใหม่
          </button>
        </div>
      </div>

      {/* Downloads Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดเอกสาร...</div>
        ) : downloads.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4">ชื่อเอกสาร</th>
                  <th className="py-3 px-4">ภาษา</th>
                  <th className="py-3 px-4">ชนิดไฟล์</th>
                  <th className="py-3 px-4">ดาวน์โหลด</th>
                  <th className="py-3 px-4">วันที่เผยแพร่</th>
                  <th className="py-3 px-4 text-center">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {downloads.map((item) => (
                  <tr key={item.id} className="hover:bg-bg-alt/60 transition-colors">
                    <td className="py-3 px-4 font-medium text-text">
                      <div>{item.title}</div>
                      {item.titleEn && (
                        <div className="text-[10px] text-text-muted mt-0.5">EN: {item.titleEn}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <AdminEnStatusBadge translated={hasAnyEnTranslation(item.titleEn)} />
                    </td>
                    <td className="py-3 px-4 font-mono uppercase font-bold text-gold-text">
                      {item.fileType}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-numbers text-text">
                      {item.downloads} ครั้ง
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {formatThaiDate(item.createdAt, true)}
                    </td>
                    <td className="py-3 px-4 text-center space-x-3">
                      <button
                        type="button"
                        onClick={() => handleAdminPreview(item)}
                        disabled={previewingId === item.id}
                        className="text-gold-text hover:underline font-medium"
                      >
                        {previewingId === item.id ? 'กำลังเปิด...' : 'พรีวิว'}
                      </button>
                      <button
                        onClick={() => handleOpenEdit(item)}
                        className="text-accent hover:underline"
                      >
                        แก้ไข
                      </button>
                      <button
                        onClick={() => handleDelete(item.id!, item.title)}
                        className="text-error hover:underline"
                      >
                        ลบ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-xs text-text-muted space-y-3">
            <p>ยังไม่มีเอกสารในระบบ</p>
            <button
              onClick={handleOpenCreate}
              className="text-xs px-5 py-2.5 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors"
            >
              + เพิ่มเอกสารใหม่
            </button>
          </div>
        )}
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface rounded-sm border border-gold-border/50 max-w-xl w-full p-6 md:p-8 space-y-5 shadow-2xl relative">
            <CornerBracket position="top-left" />
            <CornerBracket position="top-right" />
            <CornerBracket position="bottom-left" />
            <CornerBracket position="bottom-right" />

            <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
              <h2 className="font-serif text-lg font-semibold text-heading">
                {editingItem ? 'แก้ไขเอกสาร' : 'เพิ่มเอกสาร / อัปโหลดไฟล์ PDF'}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="text-text-muted hover:text-heading text-lg">
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              {errorMsg && (
                <div className="p-3 bg-error-bg border-l-2 border-error text-xs text-error">
                  {errorMsg}
                </div>
              )}
              <div>
                <label className="block font-semibold text-heading mb-1">ชื่อเอกสาร (ภาษาไทย) *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full input-underline text-xs"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">
                  ชื่อเอกสารภาษาอังกฤษ (English Title — ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  className="w-full input-underline text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">ประเภทไฟล์ *</label>
                <select
                  value={fileType}
                  onChange={(e) => setFileType(e.target.value as FileExtensionType)}
                  className="w-full border border-gold-border/30 p-2 rounded-sm font-mono uppercase bg-surface-elevated text-text focus:outline-none focus:border-gold"
                >
                  <option value="pdf">PDF (เปิดอ่าน / พิมพ์ได้)</option>
                  <option value="docx">DOCX (Word)</option>
                  <option value="xlsx">XLSX (Excel)</option>
                </select>
              </div>

              {/* Upload Mode Selector */}
              <div className="pt-2">
                <div className="flex items-center gap-4 border-b border-gold-border/20 pb-2 mb-3">
                  <button
                    type="button"
                    onClick={() => setUploadMode('file')}
                    className={`pb-1 font-medium transition-colors ${
                      uploadMode === 'file'
                        ? 'border-b-2 border-gold text-heading font-semibold'
                        : 'text-text-muted hover:text-heading'
                    }`}
                  >
                    📁 อัปโหลดไฟล์จากเครื่อง (รองรับ PDF)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('url')}
                    className={`pb-1 font-medium transition-colors ${
                      uploadMode === 'url'
                        ? 'border-b-2 border-gold text-heading font-semibold'
                        : 'text-text-muted hover:text-heading'
                    }`}
                  >
                    🔗 ระบุลิงก์ภายนอก (Google Drive / OneDrive)
                  </button>
                </div>

                {uploadMode === 'file' ? (
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.doc,.xlsx,.xls"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-gold-border/35 hover:border-gold p-5 rounded-sm bg-surface-elevated/70 text-center cursor-pointer transition-colors"
                    >
                      <div className="text-2xl mb-1">📄</div>
                      <p className="font-medium text-heading">
                        {selectedFileName ? selectedFileName : 'คลิกเพื่อเลือกไฟล์ PDF หรือเอกสารจากเครื่อง'}
                      </p>
                      <p className="text-[11px] text-text-muted mt-1">
                        {fileSizeText ? `ขนาด: ${fileSizeText}` : 'รองรับไฟล์ .pdf, .docx, .xlsx (ขนาดไม่เกิน 15MB)'}
                      </p>
                    </div>
                    {(fileUrl || editingItem?.isChunked) && (
                      <p className="text-[11px] text-success bg-success-bg p-2 rounded border border-success/30">
                        ✓ เตรียมไฟล์เรียบร้อย พร้อมจัดเก็บและเปิดอ่าน
                      </p>
                    )}
                    {saving && uploadProgress > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 bg-bg-alt rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand transition-all duration-300"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-accent text-right font-mono">
                          กำลังจัดเก็บข้อมูล {uploadProgress}%
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      ลิงก์ไฟล์เอกสาร (URL) *
                    </label>
                    <input
                      type="url"
                      value={fileUrl}
                      onChange={(e) => setFileUrl(e.target.value)}
                      className="w-full input-underline text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gold-border/20">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-gold-border/30 text-text rounded-sm hover:bg-bg-alt text-xs transition-colors"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover font-medium text-xs shadow-editorial disabled:opacity-60 transition-colors"
                >
                  {saving ? `กำลังบันทึก (${uploadProgress}%)...` : 'บันทึกเอกสาร'}
                </button>
              </div>
            </form>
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
