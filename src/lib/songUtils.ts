/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SongCategory } from '../types';

export const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

export const SONG_CATEGORIES: SongCategory[] = [
  'anthem',
  'university',
  'organization',
  'other',
];

const VALID_YOUTUBE_HOSTS = new Set([
  'youtu.be',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Extracts and strictly validates a 11-character YouTube video ID from supported URL formats:
 * - youtu.be/{id}
 * - youtube.com/watch?v={id}
 * - youtube.com/shorts/{id}
 * - youtube.com/embed/{id}
 * - youtube.com/live/{id}
 * - music.youtube.com/watch?v={id}
 * Strips extraneous tracking/playlist parameters such as list, si, t.
 */
export function extractStrictYouTubeId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Normalize scheme if admin pasted without https://
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    const host = parsed.hostname.toLowerCase();
    if (!VALID_YOUTUBE_HOSTS.has(host)) {
      return null;
    }

    let candidate: string | null = null;

    if (host === 'youtu.be') {
      candidate = parsed.pathname.replace(/^\/+/, '').split('/')[0] || null;
    } else if (parsed.pathname.startsWith('/shorts/')) {
      candidate = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || null;
    } else if (parsed.pathname.startsWith('/embed/')) {
      candidate = parsed.pathname.split('/embed/')[1]?.split('/')[0] || null;
    } else if (parsed.pathname.startsWith('/live/')) {
      candidate = parsed.pathname.split('/live/')[1]?.split('/')[0] || null;
    } else if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
      candidate = parsed.searchParams.get('v');
    } else {
      candidate = parsed.searchParams.get('v');
    }

    if (!candidate) return null;
    const clean = candidate.trim();
    return YOUTUBE_ID_REGEX.test(clean) ? clean : null;
  } catch {
    return null;
  }
}

export function isValidYouTubeId(id?: string | null): id is string {
  return Boolean(id && YOUTUBE_ID_REGEX.test(id.trim()));
}

/**
 * Builds the hardened privacy-enhanced YouTube embed URL exclusively from a validated 11-char ID.
 */
export function buildYouTubeNoCookieEmbedUrl(youtubeId: string, autoplay = true): string | null {
  if (!isValidYouTubeId(youtubeId)) return null;
  const cleanId = youtubeId.trim();
  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    rel: '0',
    modestbranding: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${cleanId}?${params.toString()}`;
}

/**
 * Builds a canonical safe watch URL for external fallback opening on YouTube.
 */
export function buildYouTubeWatchUrl(youtubeId: string): string | null {
  if (!isValidYouTubeId(youtubeId)) return null;
  return `https://www.youtube.com/watch?v=${youtubeId.trim()}`;
}

export function buildYouTubePosterUrl(
  youtubeId: string,
  quality: 'maxresdefault' | 'hqdefault' = 'maxresdefault'
): string | null {
  if (!isValidYouTubeId(youtubeId)) return null;
  return `https://i.ytimg.com/vi/${youtubeId.trim()}/${quality}.jpg`;
}

const THAI_DIGITS = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'] as const;

export function toThaiNumerals(input: number | string): string {
  return String(input).replace(/\d/g, (d) => THAI_DIGITS[Number(d)] ?? d);
}

/**
 * Formats two-digit track index using Thai numerals (๐๑, ๐๒, ...) in TH or 01, 02 in EN.
 */
export function formatTrackNumber(indexZeroBased: number, lang: 'th' | 'en'): string {
  const padded = String(indexZeroBased + 1).padStart(2, '0');
  return lang === 'th' ? toThaiNumerals(padded) : padded;
}
