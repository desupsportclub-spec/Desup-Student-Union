/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SITE_CONFIG } from '../config/site';
import { ImageAsset } from '../types';

export interface UploadOptions {
  folder?: string;
  maxDimension?: number; // max width or height in px (e.g. 1440, 1200, 600)
  maxSizeMB?: number; // target max binary size in MB
  alt?: string;
}

const DIRECT_BASE64_DEFAULT_MB = 0.26;
const CLOUDINARY_DEFAULT_MB = 0.5;
const DIRECT_BASE64_HARD_CEILING_BYTES = 380 * 1024; // ~506 KB base64 string max per image (safely below 1 MiB Firestore doc cap)
const PASSTHROUGH_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

let cachedWebpEncodeSupport: boolean | null = null;

/**
 * Checks whether the browser canvas actually encodes image/webp (Safari/iOS silently returns PNG).
 */
export function supportsWebpEncode(): boolean {
  if (cachedWebpEncodeSupport !== null) return cachedWebpEncodeSupport;
  if (typeof document === 'undefined') {
    cachedWebpEncodeSupport = false;
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const dataUrl = canvas.toDataURL('image/webp', 0.8);
    cachedWebpEncodeSupport = dataUrl.startsWith('data:image/webp');
  } catch {
    cachedWebpEncodeSupport = false;
  }
  return cachedWebpEncodeSupport;
}

function getPreferredMimeType(): 'image/webp' | 'image/jpeg' {
  return supportsWebpEncode() ? 'image/webp' : 'image/jpeg';
}

export function getDataUrlByteSize(url?: string): number {
  if (!url) return 0;
  return new TextEncoder().encode(url).length;
}

export function estimateDocumentUtf8Bytes(docObj: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(docObj)).length;
  } catch {
    return 0;
  }
}

/**
 * Reads image dimensions from a File or Data URL.
 */
export async function getImageDimensions(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    };
    img.onerror = () => {
      resolve({ width: 800, height: 600 });
    };
    img.src = src;
  });
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function loadDrawableFromBlob(blob: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width || 800,
        height: bitmap.height || 600,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || 800,
        height: img.naturalHeight || 600,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองเลือกไฟล์ JPG, PNG หรือ WebP'));
    };
    img.src = url;
  });
}

/**
 * Multi-step (0.5x halving) canvas downscaler prevents aliasing/pixelation when shrinking
 * high-resolution camera photos (> 2x reduction) down to portrait/card dimensions.
 */
function renderResampledCanvas(
  source: CanvasImageSource,
  origW: number,
  origH: number,
  targetW: number,
  targetH: number,
  fillWhiteBg: boolean
): HTMLCanvasElement | null {
  let currSource: CanvasImageSource = source;
  let currW = origW;
  let currH = origH;
  const tempCanvases: HTMLCanvasElement[] = [];

  try {
    while (currW * 0.5 > targetW * 1.15 && currH * 0.5 > targetH * 1.15) {
      const nextW = Math.max(targetW, Math.round(currW * 0.5));
      const nextH = Math.max(targetH, Math.round(currH * 0.5));
      const stepCanvas = document.createElement('canvas');
      stepCanvas.width = nextW;
      stepCanvas.height = nextH;
      const stepCtx = stepCanvas.getContext('2d');
      if (!stepCtx) break;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.drawImage(currSource, 0, 0, nextW, nextH);
      tempCanvases.push(stepCanvas);
      currSource = stepCanvas;
      currW = nextW;
      currH = nextH;
    }

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = targetW;
    finalCanvas.height = targetH;
    const ctx = finalCanvas.getContext('2d');
    if (!ctx) return null;

    if (fillWhiteBg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(currSource, 0, 0, targetW, targetH);
    return finalCanvas;
  } finally {
    // Release intermediate stepping canvases cleanly
    for (const c of tempCanvases) {
      c.width = 0;
      c.height = 0;
    }
  }
}

async function compressBlobNative(
  inputBlob: Blob,
  maxDimension: number,
  targetBytes: number
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const mimeType = getPreferredMimeType();
  const drawable = await loadDrawableFromBlob(inputBlob);

  try {
    const origW = Math.max(1, drawable.width);
    const origH = Math.max(1, drawable.height);

    // Keep original file untouched (no generational loss) if already within dimension & size limits
    if (
      Math.max(origW, origH) <= maxDimension &&
      inputBlob.size <= targetBytes &&
      PASSTHROUGH_IMAGE_TYPES.has(inputBlob.type)
    ) {
      return {
        blob: inputBlob,
        mimeType: inputBlob.type,
        width: origW,
        height: origH,
      };
    }

    const baseScale = Math.min(1, maxDimension / Math.max(origW, origH));

    const dimensionScales = [1, 0.85, 0.72, 0.58];
    const primaryQualitySteps = [0.92, 0.86, 0.8, 0.72];
    const fallbackQualitySteps = [0.84, 0.76, 0.68];

    let bestBlob: Blob | null = null;
    let bestWidth = Math.max(1, Math.round(origW * baseScale));
    let bestHeight = Math.max(1, Math.round(origH * baseScale));

    for (let sIdx = 0; sIdx < dimensionScales.length; sIdx++) {
      const dimScale = baseScale * dimensionScales[sIdx];
      const w = Math.max(1, Math.round(origW * dimScale));
      const h = Math.max(1, Math.round(origH * dimScale));

      const canvas = renderResampledCanvas(
        drawable.source,
        origW,
        origH,
        w,
        h,
        mimeType === 'image/jpeg'
      );
      if (!canvas) break;

      const qList = sIdx === 0 ? primaryQualitySteps : fallbackQualitySteps;
      for (const q of qList) {
        const out = await canvasToBlobAsync(canvas, mimeType, q);
        if (!out) continue;
        if (!bestBlob || out.size < bestBlob.size) {
          bestBlob = out;
          bestWidth = w;
          bestHeight = h;
        }
        if (out.size <= targetBytes) {
          canvas.width = 0;
          canvas.height = 0;
          return { blob: out, mimeType, width: w, height: h };
        }
      }
      canvas.width = 0;
      canvas.height = 0;
    }

    if (bestBlob) {
      return { blob: bestBlob, mimeType, width: bestWidth, height: bestHeight };
    }

    return {
      blob: inputBlob,
      mimeType,
      width: origW,
      height: origH,
    };
  } finally {
    drawable.cleanup();
  }
}

/**
 * Compresses an image File quickly on the main thread (no Safari WebP->PNG WebWorker stalls).
 */
export async function compressImageFile(file: File, options?: UploadOptions): Promise<File> {
  const maxDimension = options?.maxDimension || 1440;
  const maxSizeMB =
    options?.maxSizeMB ??
    (SITE_CONFIG.imageProvider === 'cloudinary' ? CLOUDINARY_DEFAULT_MB : DIRECT_BASE64_DEFAULT_MB);
  const targetBytes = Math.max(40 * 1024, Math.round(maxSizeMB * 1024 * 1024));
  const preferredMime = getPreferredMimeType();
  const baseName = (file.name || 'image').replace(/\.[^/.]+$/, '');

  try {
    const result = await compressBlobNative(file, maxDimension, targetBytes);
    const ext =
      result.mimeType === 'image/png'
        ? 'png'
        : result.mimeType === 'image/webp'
        ? 'webp'
        : 'jpg';
    return new File([result.blob], `${baseName}.${ext}`, { type: result.mimeType });
  } catch (nativeErr) {
    const ext = preferredMime === 'image/webp' ? 'webp' : 'jpg';
    // Fallback to dynamic browser-image-compression without WebWorker (avoids Safari stalls)
    try {
      const { default: imageCompression } = await import('browser-image-compression');
      const compressedBlob = await Promise.race([
        imageCompression(file, {
          maxSizeMB,
          maxWidthOrHeight: maxDimension,
          useWebWorker: false,
          fileType: preferredMime,
          initialQuality: 0.9,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Image compression timeout')), 12000)
        ),
      ]);
      return new File([compressedBlob], `${baseName}.${ext}`, { type: preferredMime });
    } catch {
      console.warn('Client compression failed:', nativeErr);
      throw new Error('ไม่สามารถประมวลผลไฟล์รูปภาพนี้ได้ กรุณาลองเลือกไฟล์ JPG หรือ PNG');
    }
  }
}

/**
 * Convert Blob/File to Base64 Data URL.
 */
export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านข้อมูลรูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

/**
 * Re-compresses an existing data URL image stored in Firestore to shrink document size.
 */
export async function recompressDataUrl(
  dataUrl: string,
  options: UploadOptions = {}
): Promise<ImageAsset> {
  const maxDimension = options.maxDimension || 640;
  const maxSizeMB = options.maxSizeMB || 0.14;
  const targetBytes = Math.min(
    DIRECT_BASE64_HARD_CEILING_BYTES,
    Math.max(35 * 1024, Math.round(maxSizeMB * 1024 * 1024))
  );

  const res = await fetch(dataUrl);
  const srcBlob = await res.blob();
  const compressed = await compressBlobNative(srcBlob, maxDimension, targetBytes);
  const nextDataUrl = await fileToDataUrl(compressed.blob);

  return {
    url: nextDataUrl,
    width: compressed.width,
    height: compressed.height,
    alt: options.alt || '',
  };
}

/**
 * Main Upload Function.
 * Adapts between direct_base64 and unsigned Cloudinary uploads with fast native compression.
 */
export async function uploadImage(file: File, options: UploadOptions = {}): Promise<ImageAsset> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('ไฟล์รูปภาพใหญ่เกินไป กรุณาเลือกรูปที่มีขนาดไม่เกิน 15MB');
  }

  const maxDimension = options.maxDimension || 1440;
  const provider = SITE_CONFIG.imageProvider;
  const useCloudinary =
    provider === 'cloudinary' &&
    Boolean(SITE_CONFIG.cloudinary.cloudName && SITE_CONFIG.cloudinary.uploadPreset);

  const requestedMaxMB =
    options.maxSizeMB ?? (useCloudinary ? CLOUDINARY_DEFAULT_MB : DIRECT_BASE64_DEFAULT_MB);

  const compressedFile = await compressImageFile(file, {
    ...options,
    maxDimension,
    maxSizeMB: requestedMaxMB,
  });

  if (useCloudinary) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const formData = new FormData();
      formData.append('file', compressedFile);
      formData.append('upload_preset', SITE_CONFIG.cloudinary.uploadPreset);
      if (options.folder) {
        formData.append('folder', options.folder);
      }

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${SITE_CONFIG.cloudinary.cloudName}/image/upload`,
        { method: 'POST', body: formData, signal: controller.signal }
      );

      if (!response.ok) {
        throw new Error(`Cloudinary upload failed: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        url: data.secure_url || data.url,
        width: data.width,
        height: data.height,
        alt: options.alt || file.name.replace(/\.[^/.]+$/, ''),
      };
    } catch (err) {
      console.warn('Cloudinary upload failed, falling back to direct compressed storage:', err);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Enforce ceiling before converting to Base64 so Firestore 1 MiB document limit is never breached
  let finalBlob: Blob = compressedFile;
  if (finalBlob.size > DIRECT_BASE64_HARD_CEILING_BYTES) {
    const tighter = await compressBlobNative(
      finalBlob,
      Math.min(maxDimension, 1000),
      Math.min(DIRECT_BASE64_HARD_CEILING_BYTES, Math.round(requestedMaxMB * 1024 * 1024))
    );
    finalBlob = tighter.blob;
  }

  if (finalBlob.size > 650 * 1024) {
    throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกินกว่าที่ฐานข้อมูลรองรับ กรุณาเลือกรูปภาพที่มีความละเอียดน้อยลง');
  }

  const dataUrl = await fileToDataUrl(finalBlob);
  const dimensions = await getImageDimensions(dataUrl);

  return {
    url: dataUrl,
    width: dimensions.width,
    height: dimensions.height,
    alt: options.alt || file.name.replace(/\.[^/.]+$/, ''),
  };
}

/**
 * Helper to build ImageAsset from external link.
 */
export async function createAssetFromUrl(url: string, alt: string): Promise<ImageAsset> {
  const dimensions = await getImageDimensions(url);
  return {
    url,
    width: dimensions.width,
    height: dimensions.height,
    alt: alt || 'รูปภาพ',
  };
}
