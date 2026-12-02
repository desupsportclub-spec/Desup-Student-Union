/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromCache,
  writeBatch,
} from 'firebase/firestore';
import { ArrowDown, ArrowUp, MusicNotes, Play, Star } from '@phosphor-icons/react';
import { db } from '../lib/firebase';
import { L10n, SongCategory, SongItem } from '../types';
import { useAdminAuth } from './AdminAuthContext';
import { AdminEnStatusBadge } from './AdminLangTabs';
import { LocalizedField } from '../components/admin/LocalizedField';
import { SuccessFeedbackModal } from '../components/common/SuccessFeedbackModal';
import { hasAnyEnTranslation } from '../lib/l10n';
import { fetchYouTubeOEmbed } from '../components/news/SocialMediaEmbed';
import {
  getCachedSongsSync,
  replaceCachedSongsList,
} from '../lib/publicDataService';
import { seedSampleSongsData } from '../lib/songsSeed';
import {
  SONG_CATEGORIES,
  buildYouTubeNoCookieEmbedUrl,
  buildYouTubePosterUrl,
  extractStrictYouTubeId,
  isValidYouTubeId,
} from '../lib/songUtils';

const CATEGORY_LABELS_TH: Record<SongCategory, string> = {
  anthem: 'เพลงประจำโรงเรียน',
  university: 'เพลงมหาวิทยาลัย',
  organization: 'เพลงองค์การนักเรียน/กิจกรรม',
  other: 'บทเพลงอื่น ๆ',
};

function sortSongItems(items: SongItem[]): SongItem[] {
  return [...items].sort((a, b) => {
    const orderDiff = (a.order ?? 999) - (b.order ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

function cleanL10n(val: L10n): L10n | undefined {
  const th = val.th?.trim() || '';
  const en = val.en?.trim() || '';
  if (!th && !en) return undefined;
  if (th && en) return { th, en };
  return { th: th || en };
}

export const AdminSongs: React.FC = () => {
  const { isAdmin } = useAdminAuth();

  const initialSongs = getCachedSongsSync();
  const [songs, setSongs] = useState<SongItem[]>(() =>
    initialSongs ? sortSongItems(initialSongs) : []
  );
  const [loading, setLoading] = useState(!initialSongs);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SongItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successModalTitle, setSuccessModalTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

  // Form Fields
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewPosterQuality, setPreviewPosterQuality] = useState<'maxresdefault' | 'hqdefault'>(
    'maxresdefault'
  );
  const [title, setTitle] = useState<L10n>({ th: '', en: '' });
  const [credits, setCredits] = useState<L10n>({ th: '', en: '' });
  const [description, setDescription] = useState<L10n>({ th: '', en: '' });
  const [lyrics, setLyrics] = useState<L10n>({ th: '', en: '' });
  const [category, setCategory] = useState<SongCategory>('anthem');
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);

  const trimmedUrl = youtubeUrl.trim();
  const parsedYoutubeId = trimmedUrl ? extractStrictYouTubeId(trimmedUrl) : null;
  const youtubeUrlError = Boolean(trimmedUrl && !parsedYoutubeId);

  const fetchSongs = async (showSpinnerIfEmpty = true) => {
    setLoadError(null);
    let hasShown = songs.length > 0;

    if (!hasShown) {
      try {
        const cachedSnap = await getDocsFromCache(collection(db, 'songs'));
        if (!cachedSnap.empty) {
          const cachedList: SongItem[] = [];
          cachedSnap.forEach((d) => cachedList.push({ id: d.id, ...d.data() } as SongItem));
          setSongs(sortSongItems(cachedList));
          setLoading(false);
          hasShown = true;
        }
      } catch {
        // Cache miss is expected on initial visit
      }
    }

    if (!hasShown && showSpinnerIfEmpty) {
      setLoading(true);
    }

    try {
      const snap = await getDocs(collection(db, 'songs'));
      const list: SongItem[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as SongItem));
      const sorted = sortSongItems(list);
      setSongs(sorted);
      replaceCachedSongsList(sorted);
    } catch (err) {
      console.error('Could not load admin songs:', err);
      if (!hasShown) {
        setLoadError('ไม่สามารถโหลดรายการบทเพลงได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSongs(true);
  }, []);

  // Auto-fetch YouTube oEmbed title when pasting a valid YouTube link and Thai title is empty
  useEffect(() => {
    if (!isModalOpen || !parsedYoutubeId) return;
    setPreviewPlaying(false);
    setPreviewPosterQuality('maxresdefault');

    if (title.th.trim()) return;

    let active = true;
    setFetchingMeta(true);
    fetchYouTubeOEmbed(`https://www.youtube.com/watch?v=${parsedYoutubeId}`)
      .then((meta) => {
        if (!active || !meta?.title) return;
        setTitle((prev) => (prev.th.trim() ? prev : { ...prev, th: meta.title }));
      })
      .catch(() => {
        // Silent fail — admin can type title manually
      })
      .finally(() => {
        if (active) setFetchingMeta(false);
      });

    return () => {
      active = false;
    };
  }, [parsedYoutubeId, isModalOpen]);

  const handleOpenCreate = () => {
    setEditingItem(null);
    setFormError(null);
    setYoutubeUrl('');
    setPreviewPlaying(false);
    setPreviewPosterQuality('maxresdefault');
    setTitle({ th: '', en: '' });
    setCredits({ th: '', en: '' });
    setDescription({ th: '', en: '' });
    setLyrics({ th: '', en: '' });
    setCategory('anthem');
    setFeatured(songs.length === 0);
    setPublished(true);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: SongItem) => {
    setEditingItem(item);
    setFormError(null);
    setYoutubeUrl(
      item.youtubeUrl ||
        (isValidYouTubeId(item.youtubeId)
          ? `https://www.youtube.com/watch?v=${item.youtubeId}`
          : '')
    );
    setPreviewPlaying(false);
    setPreviewPosterQuality('maxresdefault');
    setTitle({ th: item.title?.th || '', en: item.title?.en || '' });
    setCredits({ th: item.credits?.th || '', en: item.credits?.en || '' });
    setDescription({ th: item.description?.th || '', en: item.description?.en || '' });
    setLyrics({ th: item.lyrics?.th || '', en: item.lyrics?.en || '' });
    setCategory(item.category || 'anthem');
    setFeatured(Boolean(item.featured));
    setPublished(Boolean(item.published));
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (trimmedUrl && !parsedYoutubeId) {
      setFormError('ลิงก์ YouTube ไม่ถูกต้อง');
      return;
    }

    if (!title.th.trim()) {
      setFormError('กรุณากรอกชื่อเพลง (ภาษาไทย)');
      return;
    }

    setSaving(true);
    try {
      const id = editingItem?.id || doc(collection(db, 'songs')).id;
      const nowISO = new Date().toISOString();
      const nextOrder =
        editingItem?.order ??
        (songs.length > 0 ? Math.max(...songs.map((s) => s.order || 0)) + 1 : 1);

      const cleanedCredits = cleanL10n(credits);
      const cleanedDesc = cleanL10n(description);
      const cleanedLyrics = cleanL10n(lyrics);
      const cleanedTitle = cleanL10n(title) || { th: title.th.trim() };

      const payload: Record<string, unknown> = {
        title: cleanedTitle,
        youtubeUrl: trimmedUrl,
        youtubeId: parsedYoutubeId || '',
        category,
        featured,
        order: nextOrder,
        published,
        createdAt: editingItem?.createdAt || nowISO,
        updatedAt: nowISO,
      };

      if (cleanedCredits) payload.credits = cleanedCredits;
      if (cleanedDesc) payload.description = cleanedDesc;
      if (cleanedLyrics) payload.lyrics = cleanedLyrics;

      const batch = writeBatch(db);

      // Single featured song constraint: unset any existing featured songs atomically
      if (featured) {
        songs.forEach((s) => {
          if (s.id && s.id !== id && s.featured) {
            batch.update(doc(db, 'songs', s.id), {
              featured: false,
              updatedAt: nowISO,
            });
          }
        });
      }

      batch.set(doc(db, 'songs', id), payload);
      await batch.commit();

      const savedSong = { ...(payload as unknown as SongItem), id };
      const nextSongs = sortSongItems(
        (editingItem
          ? songs.map((s) => (s.id === id ? savedSong : featured && s.featured ? { ...s, featured: false, updatedAt: nowISO } : s))
          : [...(featured ? songs.map((s) => (s.featured ? { ...s, featured: false, updatedAt: nowISO } : s)) : songs), savedSong]
        )
      );
      setSongs(nextSongs);
      replaceCachedSongsList(nextSongs);
      setIsModalOpen(false);
      setSuccessModalTitle(editingItem ? 'อัปเดตบทเพลงเรียบร้อยแล้ว' : 'เพิ่มบทเพลงเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Save song failed:', err);
      setFormError('ไม่สามารถบันทึกข้อมูลบทเพลงได้ กรุณาตรวจสอบสิทธิ์ผู้ดูแลระบบ');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFeatured = async (item: SongItem) => {
    if (!item.id) return;
    const nowISO = new Date().toISOString();
    const nextFeatured = !item.featured;

    try {
      const batch = writeBatch(db);
      if (nextFeatured) {
        songs.forEach((s) => {
          if (s.id && s.id !== item.id && s.featured) {
            batch.update(doc(db, 'songs', s.id), {
              featured: false,
              updatedAt: nowISO,
            });
          }
        });
      }
      batch.update(doc(db, 'songs', item.id), {
        featured: nextFeatured,
        updatedAt: nowISO,
      });
      await batch.commit();
      const nextSongs = songs.map((s) =>
        s.id === item.id
          ? { ...s, featured: nextFeatured, updatedAt: nowISO }
          : nextFeatured && s.featured
          ? { ...s, featured: false, updatedAt: nowISO }
          : s
      );
      setSongs(nextSongs);
      replaceCachedSongsList(nextSongs);
    } catch (err) {
      console.error('Toggle featured song failed:', err);
    }
  };

  const handleTogglePublished = async (item: SongItem) => {
    if (!item.id) return;
    const nowISO = new Date().toISOString();
    const nextPublished = !item.published;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'songs', item.id), {
        published: nextPublished,
        updatedAt: nowISO,
      });
      await batch.commit();
      const nextSongs = songs.map((s) =>
        s.id === item.id ? { ...s, published: nextPublished, updatedAt: nowISO } : s
      );
      setSongs(nextSongs);
      replaceCachedSongsList(nextSongs);
    } catch (err) {
      console.error('Toggle song publish failed:', err);
    }
  };

  const handleMoveOrder = async (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= songs.length) return;

    const current = songs[index];
    const target = songs[targetIdx];
    if (!current.id || !target.id) return;

    const nowISO = new Date().toISOString();
    const orderA = current.order ?? index + 1;
    const orderB = target.order ?? targetIdx + 1;
    const resolvedA = orderA === orderB ? index + 1 : orderA;
    const resolvedB = orderA === orderB ? targetIdx + 1 : orderB;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'songs', current.id), { order: resolvedB, updatedAt: nowISO });
      batch.update(doc(db, 'songs', target.id), { order: resolvedA, updatedAt: nowISO });
      await batch.commit();
      const nextSongs = sortSongItems(
        songs.map((s) =>
          s.id === current.id
            ? { ...s, order: resolvedB, updatedAt: nowISO }
            : s.id === target.id
            ? { ...s, order: resolvedA, updatedAt: nowISO }
            : s
        )
      );
      setSongs(nextSongs);
      replaceCachedSongsList(nextSongs);
    } catch (err) {
      console.error('Reorder songs failed:', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'songs', id));
      const nextSongs = songs.filter((s) => s.id !== id);
      setSongs(nextSongs);
      replaceCachedSongsList(nextSongs);
      setDeleteTarget(null);
      setSuccessModalTitle('ลบบทเพลงเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Delete song failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleSeedSampleSongs = async () => {
    setSeeding(true);
    setLoadError(null);
    try {
      const res = await seedSampleSongsData();
      await fetchSongs(false);
      setSuccessModalTitle(`เติมข้อมูลตัวอย่างบทเพลงเรียบร้อยแล้ว (${res.songs} เพลง)`);
    } catch (err) {
      console.error('Seed sample songs failed:', err);
      setLoadError('ไม่สามารถเติมข้อมูลตัวอย่างบทเพลงได้ กรุณาตรวจสอบสิทธิ์ผู้ดูแลระบบ');
    } finally {
      setSeeding(false);
    }
  };

  const previewPosterUrl = parsedYoutubeId
    ? buildYouTubePosterUrl(parsedYoutubeId, previewPosterQuality)
    : null;
  const previewEmbedUrl = parsedYoutubeId
    ? buildYouTubeNoCookieEmbedUrl(parsedYoutubeId, true)
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gold-border/20 pb-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-heading">
            บทเพลงของโรงเรียน
          </h1>
          <p className="text-xs text-text-muted">
            จัดการบทเพลงประจำโรงเรียน เพลงมหาวิทยาลัย และเพลงกิจกรรมองค์การนักเรียน (หน้า /about/songs)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/about/songs"
            target="_blank"
            className="px-3.5 py-2 border border-gold-border/35 bg-surface text-xs text-gold-text hover:border-gold rounded-sm transition-colors"
          >
            ดูหน้าเว็บจริง ↗
          </Link>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-5 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors shadow-sm cursor-pointer"
          >
            + เพิ่มบทเพลง
          </button>
        </div>
      </div>

      {/* Summary & Seed Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-text-muted">
          ทั้งหมด {songs.length} เพลง (เผยแพร่ {songs.filter((s) => s.published).length} เพลง)
        </span>
        {songs.length === 0 && !loading && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedSampleSongs()}
            className="px-4 py-1.5 border border-gold text-heading hover:bg-brand hover:text-brand-contrast text-xs font-medium rounded-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            {seeding ? 'กำลังเติมข้อมูล...' : 'เติมข้อมูลตัวอย่าง (3 เพลงสมมติ)'}
          </button>
        )}
      </div>

      {/* Songs Table */}
      <div className="bg-surface-elevated border border-gold-border/20 rounded-sm shadow-editorial-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-text-muted">กำลังโหลดรายการบทเพลง...</div>
        ) : loadError && songs.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-xs">
            <p className="text-error font-medium">{loadError}</p>
            <button
              type="button"
              onClick={() => void fetchSongs(true)}
              className="px-4 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
            >
              ลองโหลดใหม่
            </button>
          </div>
        ) : songs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface border-b border-gold-border/15 text-gold-text uppercase tracking-wider font-medium">
                <tr>
                  <th className="py-3 px-4">ลำดับ</th>
                  <th className="py-3 px-4">ภาพปก</th>
                  <th className="py-3 px-4">ชื่อบทเพลง</th>
                  <th className="py-3 px-4">หมวดหมู่</th>
                  <th className="py-3 px-4">ภาษา</th>
                  <th className="py-3 px-4">เพลงเด่น</th>
                  <th className="py-3 px-4">สถานะ</th>
                  <th className="py-3 px-4 text-center">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gold-border/10">
                {songs.map((item, idx) => {
                  const thumbUrl = isValidYouTubeId(item.youtubeId)
                    ? buildYouTubePosterUrl(item.youtubeId, 'hqdefault')
                    : null;

                  return (
                    <tr key={item.id} className="hover:bg-bg-alt/60 transition-colors">
                      {/* Order Controls */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <span className="font-mono font-semibold text-heading w-6 tabular-nums">
                            {idx + 1}.
                          </span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMoveOrder(idx, 'up')}
                            aria-label="เลื่อนขึ้น"
                            className="p-1 border border-gold-border/25 rounded-xs text-text-muted hover:text-heading disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={12} weight="bold" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === songs.length - 1}
                            onClick={() => void handleMoveOrder(idx, 'down')}
                            aria-label="เลื่อนลง"
                            className="p-1 border border-gold-border/25 rounded-xs text-text-muted hover:text-heading disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={12} weight="bold" />
                          </button>
                        </div>
                      </td>

                      {/* 16:9 Thumbnail */}
                      <td className="py-3 px-4">
                        <div className="w-24 aspect-video rounded-xs overflow-hidden border border-gold-border/25 bg-bg-alt flex items-center justify-center">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={item.title?.th || ''}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] text-text-muted px-1 text-center">
                              ยังไม่มีวิดีโอ
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Title */}
                      <td className="py-3 px-4 font-medium text-heading">
                        <div>{item.title?.th}</div>
                        {item.title?.en && (
                          <div className="text-[10px] text-text-muted mt-0.5">
                            EN: {item.title.en}
                          </div>
                        )}
                      </td>

                      {/* Category */}
                      <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                        {CATEGORY_LABELS_TH[item.category] || item.category}
                      </td>

                      {/* EN Status Badge */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AdminEnStatusBadge
                          translated={hasAnyEnTranslation(
                            item.title?.en,
                            item.credits?.en,
                            item.description?.en,
                            item.lyrics?.en
                          )}
                        />
                      </td>

                      {/* Featured Toggle */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(item)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-medium border cursor-pointer transition-colors ${
                            item.featured
                              ? 'bg-gold/20 text-gold-text border-gold font-semibold'
                              : 'bg-surface text-text-muted border-gold-border/25 hover:text-heading'
                          }`}
                        >
                          <Star size={12} weight={item.featured ? 'fill' : 'regular'} />
                          <span>{item.featured ? 'เพลงเด่น' : 'ตั้งเด่น'}</span>
                        </button>
                      </td>

                      {/* Published Toggle */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleTogglePublished(item)}
                          className={`px-2.5 py-1 rounded-sm text-[11px] font-medium border cursor-pointer transition-colors ${
                            item.published
                              ? 'bg-success-bg text-success border-success/30 hover:opacity-85'
                              : 'bg-bg-alt text-text-muted border-gold-border/25 hover:text-heading'
                          }`}
                        >
                          {item.published ? 'เผยแพร่' : 'ซ่อนอยู่'}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-center whitespace-nowrap space-x-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          แก้ไข
                        </button>
                        {isAdmin && item.id && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                id: item.id!,
                                label: item.title?.th || item.id!,
                              })
                            }
                            className="text-error hover:underline cursor-pointer"
                          >
                            ลบ
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center space-y-3">
            <MusicNotes size={32} weight="light" className="mx-auto text-gold-text/75" />
            <p className="text-xs text-text-muted">
              ยังไม่มีบทเพลงในคลัง กด &quot;+ เพิ่มบทเพลง&quot; หรือเติมข้อมูลตัวอย่างเพื่อเริ่มต้น
            </p>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-surface-elevated rounded-sm border border-gold-border/40 max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-editorial my-8">
            <div className="flex items-center justify-between border-b border-gold-border/20 pb-3">
              <h2 className="font-serif text-lg font-semibold text-heading">
                {editingItem ? 'แก้ไขข้อมูลบทเพลง' : 'เพิ่มบทเพลงของโรงเรียน'}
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
              <div className="p-3 bg-error-bg border-l-2 border-error text-xs text-error font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-5 text-xs">
              {/* YouTube URL & Live Preview */}
              <div className="p-4 bg-surface border border-gold-border/25 rounded-sm space-y-3">
                <div>
                  <label className="block font-semibold text-heading mb-1">
                    วางลิงก์ YouTube (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="เช่น https://www.youtube.com/watch?v=... หรือ https://youtu.be/..."
                    className="w-full input-underline font-mono text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
                    <span className="text-[11px] text-text-muted">
                      รองรับ youtu.be, watch?v=, shorts, embed, live และ music.youtube.com (ระบบตัดพารามิเตอร์ส่วนเกินให้อัตโนมัติ)
                    </span>
                    {fetchingMeta && (
                      <span className="text-[11px] text-gold-text">
                        กำลังดึงชื่อเพลงจาก YouTube...
                      </span>
                    )}
                  </div>
                  {youtubeUrlError && (
                    <p className="text-xs text-error font-semibold mt-1.5">
                      ลิงก์ YouTube ไม่ถูกต้อง
                    </p>
                  )}
                </div>

                {/* Live Thumbnail / Lite Player Preview */}
                {parsedYoutubeId && (
                  <div className="space-y-1.5 pt-2 border-t border-gold-border/15">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-success font-medium">
                        ตรวจสอบรหัสวิดีโอสำเร็จ: <code className="font-mono">{parsedYoutubeId}</code>
                      </span>
                    </div>

                    <div className="aspect-video w-full max-w-md rounded-sm overflow-hidden border border-gold-border/35 bg-anchor-bg-deep relative">
                      {previewPlaying && previewEmbedUrl ? (
                        <iframe
                          src={previewEmbedUrl}
                          title={title.th || 'YouTube preview'}
                          allow="autoplay; encrypted-media; picture-in-picture"
                          allowFullScreen
                          referrerPolicy="strict-origin-when-cross-origin"
                          className="w-full h-full border-0"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPreviewPlaying(true)}
                          className="group relative w-full h-full block cursor-pointer"
                        >
                          {previewPosterUrl && (
                            <img
                              src={previewPosterUrl}
                              alt="YouTube Thumbnail Preview"
                              onError={() => {
                                if (previewPosterQuality === 'maxresdefault') {
                                  setPreviewPosterQuality('hqdefault');
                                }
                              }}
                              onLoad={(e) => {
                                if (
                                  previewPosterQuality === 'maxresdefault' &&
                                  e.currentTarget.naturalWidth > 0 &&
                                  e.currentTarget.naturalWidth <= 120
                                ) {
                                  setPreviewPosterQuality('hqdefault');
                                }
                              }}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-0 bg-anchor-bg-deep/35 group-hover:bg-anchor-bg-deep/50 transition-colors flex items-center justify-center">
                            <span className="w-12 h-12 rounded-full bg-gold text-anchor-bg-deep flex items-center justify-center shadow-lg">
                              <Play size={20} weight="fill" className="ml-0.5" />
                            </span>
                          </div>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Title (L10n) */}
              <LocalizedField
                label="ชื่อบทเพลง"
                value={title}
                onChange={setTitle}
                required
                placeholderTh="เช่น มาร์ชโรงเรียนสาธิตมหาวิทยาลัยพะเยา"
                placeholderEn="e.g., Demonstration School of University of Phayao March"
              />

              {/* Category + Flags */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div>
                  <label className="block font-semibold text-heading mb-1">หมวดหมู่บทเพลง *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SongCategory)}
                    className="w-full border border-gold-border/35 bg-surface px-3 py-2 rounded-sm text-xs text-text focus:outline-none focus:border-gold"
                  >
                    {SONG_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS_TH[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5 sm:pt-5">
                  <label className="flex items-start gap-2.5 cursor-pointer text-heading font-medium">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="accent-brand mt-0.5"
                    />
                    <span>
                      ตั้งเป็นเพลงเด่น (แสดงด้านบนสุด · ยกเลิกเพลงเด่นเดิมอัตโนมัติ)
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 cursor-pointer text-heading font-medium">
                    <input
                      type="checkbox"
                      checked={published}
                      onChange={(e) => setPublished(e.target.checked)}
                      className="accent-brand"
                    />
                    <span>เผยแพร่บนหน้าเว็บไซต์สาธารณะ</span>
                  </label>
                </div>
              </div>

              {/* Credits (L10n) */}
              <LocalizedField
                label="ผู้ประพันธ์ / เครดิต (ไม่บังคับ)"
                value={credits}
                onChange={setCredits}
                placeholderTh="เช่น คำร้อง: ... · ทำนอง/เรียบเรียง: ..."
                placeholderEn="e.g., Lyrics: ... · Music & Arrangement: ..."
              />

              {/* Description (L10n) */}
              <LocalizedField
                label="คำอธิบาย / ประวัติบทเพลง (ไม่บังคับ)"
                value={description}
                onChange={setDescription}
                multiline
                rows={3}
                placeholderTh="บอกเล่าความเป็นมาหรือโอกาสที่ขับร้องบทเพลงนี้..."
                placeholderEn="Background or history of this school song..."
              />

              {/* Lyrics (L10n) */}
              <LocalizedField
                label="เนื้อเพลง (ไม่บังคับ)"
                value={lyrics}
                onChange={setLyrics}
                multiline
                rows={6}
                placeholderTh="วางเนื้อเพลงแต่ละวรรค/ท่อน..."
                placeholderEn="Enter song lyrics (optional)..."
              />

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
                  disabled={saving || youtubeUrlError}
                  className="px-6 py-2 bg-brand text-brand-contrast rounded-sm hover:bg-brand-hover transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'กำลังบันทึก...' : editingItem ? 'บันทึกการแก้ไข' : 'เพิ่มบทเพลง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Admin / Super Admin Only) */}
      {deleteTarget && isAdmin && (
        <div className="fixed inset-0 z-[60] bg-overlay-backdrop backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-gold-border/50 rounded-sm max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-serif text-lg font-semibold text-heading">ยืนยันการลบบทเพลง</h3>
            <p className="text-xs text-text-muted leading-relaxed">
              คุณแน่ใจว่าต้องการลบ{' '}
              <span className="font-semibold text-heading">{deleteTarget.label}</span> หรือไม่?
              การดำเนินการนี้ไม่สามารถย้อนกลับได้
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
