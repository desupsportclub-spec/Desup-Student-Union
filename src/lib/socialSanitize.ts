/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Alumni, AlumniContactPlatform, AlumniContacts } from '../types';

export interface SanitizedSocialLink {
  platform: AlumniContactPlatform;
  href: string;
  handle: string;
}

const PLATFORM_ALLOWLIST: Record<AlumniContactPlatform, string[]> = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com', 'fb.com'],
  line: ['line.me', 'lin.ee'],
  tiktok: ['tiktok.com'],
};

const DANGEROUS_PROTOCOL_REGEX = /^(javascript|data|vbscript|file|blob):/i;
const SAFE_HANDLE_REGEX = /^[a-zA-Z0-9._-]+$/;

function isAllowedHostname(hostname: string, allowedDomains: string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowedDomains.some((domain) => lower === domain || lower.endsWith(`.${domain}`));
}

function buildHandleUrl(platform: AlumniContactPlatform, handle: string): string {
  const clean = handle.replace(/^@+/, '');
  switch (platform) {
    case 'instagram':
      return `https://www.instagram.com/${encodeURIComponent(clean)}/`;
    case 'facebook':
      return `https://www.facebook.com/${encodeURIComponent(clean)}`;
    case 'tiktok':
      return `https://www.tiktok.com/@${encodeURIComponent(clean)}`;
    case 'line':
      return `https://line.me/ti/p/~${encodeURIComponent(clean)}`;
  }
}

function extractHandleLabel(platform: AlumniContactPlatform, url: URL): string {
  const rawPath = url.pathname.replace(/^\/+|\/+$/g, '');
  if (!rawPath) return url.hostname;
  const firstSegment = rawPath.split('/')[0] || rawPath;
  if (platform === 'tiktok' && firstSegment.startsWith('@')) {
    return firstSegment;
  }
  if (platform === 'line' && rawPath.startsWith('ti/p/')) {
    return rawPath.slice('ti/p/'.length).replace(/^~/, '') || url.hostname;
  }
  return platform === 'instagram' || platform === 'tiktok' ? `@${firstSegment.replace(/^@/, '')}` : firstSegment;
}

/**
 * Sanitize a social contact value (either a handle like @example_user or a full URL)
 * against a strict platform hostname allowlist. Rejects javascript:, data:, or foreign domains.
 */
export function sanitizeSocialContact(
  platform: AlumniContactPlatform,
  rawValue?: string | null
): SanitizedSocialLink | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed || DANGEROUS_PROTOCOL_REGEX.test(trimmed)) {
    return null;
  }

  // Case 1: Looks like a URL (has protocol or contains allowlisted domain directly)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
      }
      if (!isAllowedHostname(parsed.hostname, PLATFORM_ALLOWLIST[platform])) {
        return null;
      }
      parsed.protocol = 'https:';
      return {
        platform,
        href: parsed.toString(),
        handle: extractHandleLabel(platform, parsed),
      };
    } catch {
      return null;
    }
  }

  // Reject any unrecognized scheme like foo:bar
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }

  // Case 2: Domain without protocol e.g. instagram.com/example_user
  if (trimmed.includes('/')) {
    try {
      const parsed = new URL(`https://${trimmed.replace(/^\/+/, '')}`);
      if (!isAllowedHostname(parsed.hostname, PLATFORM_ALLOWLIST[platform])) {
        return null;
      }
      return {
        platform,
        href: parsed.toString(),
        handle: extractHandleLabel(platform, parsed),
      };
    } catch {
      return null;
    }
  }

  // Case 3: Raw handle e.g. "@example_user" or "example_user"
  const cleanHandle = trimmed.replace(/^@+/, '');
  if (!cleanHandle || !SAFE_HANDLE_REGEX.test(cleanHandle)) {
    return null;
  }

  return {
    platform,
    href: buildHandleUrl(platform, cleanHandle),
    handle: platform === 'instagram' || platform === 'tiktok' ? `@${cleanHandle}` : cleanHandle,
  };
}

/**
 * Strip contacts when publishContacts consent is not explicitly true,
 * and sanitize remaining entries against the strict allowlist.
 */
export function getSafePublicContacts(alumni?: Partial<Alumni> | null): SanitizedSocialLink[] {
  if (!alumni?.consent?.publishContacts || !alumni.contacts) {
    return [];
  }

  const platforms: AlumniContactPlatform[] = ['instagram', 'facebook', 'line', 'tiktok'];
  const result: SanitizedSocialLink[] = [];

  for (const platform of platforms) {
    const sanitized = sanitizeSocialContact(platform, alumni.contacts[platform]);
    if (sanitized) {
      result.push(sanitized);
    }
  }

  return result;
}

/**
 * Ensure stored contacts object is `{}` whenever publishContacts is false.
 */
export function normalizeContactsByConsent(
  contacts: AlumniContacts | undefined,
  publishContacts: boolean
): AlumniContacts {
  if (!publishContacts || !contacts) return {};
  const cleaned: AlumniContacts = {};
  const platforms: AlumniContactPlatform[] = ['instagram', 'facebook', 'line', 'tiktok'];
  for (const p of platforms) {
    const val = contacts[p]?.trim();
    if (val && sanitizeSocialContact(p, val)) {
      cleaned[p] = val;
    }
  }
  return cleaned;
}
