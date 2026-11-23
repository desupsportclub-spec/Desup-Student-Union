/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ImageAsset } from '../../types';

interface OptimizedImageProps {
  asset?: ImageAsset | null;
  src?: string;
  alt: string;
  targetWidth?: number;
  className?: string;
  priority?: boolean;
  sizes?: string;
  fallback?: React.ReactNode;
}

/**
 * Applies Cloudinary automatic format/quality/width transform if applicable.
 */
export function buildOptimizedUrl(rawUrl?: string, targetWidth = 800): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('data:') || !rawUrl.startsWith('http')) {
    return rawUrl;
  }

  try {
    const u = new URL(rawUrl);
    if (
      u.hostname === 'res.cloudinary.com' &&
      u.pathname.includes('/image/upload/') &&
      !/\/image\/upload\/[^/]*\b(w_|f_|q_)/.test(u.pathname)
    ) {
      u.pathname = u.pathname.replace(
        '/image/upload/',
        `/image/upload/f_auto,q_auto,w_${targetWidth}/`
      );
      return u.toString();
    }
  } catch {
    return rawUrl;
  }

  return rawUrl;
}

export const OptimizedImage: React.FC<OptimizedImageProps> = ({
  asset,
  src,
  alt,
  targetWidth = 600,
  className = '',
  priority = false,
  sizes,
  fallback = null,
}) => {
  const rawUrl = asset?.url || src || '';
  const resolvedUrl = buildOptimizedUrl(rawUrl, targetWidth);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedUrl]);

  if (!resolvedUrl || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt || asset?.alt || ''}
      width={asset?.width}
      height={asset?.height}
      sizes={sizes}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
