/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'desup_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : String(error);

  const normalized = message.toLowerCase();
  return (
    normalized.includes('importing a module script failed') ||
    normalized.includes('failed to fetch dynamically imported module') ||
    normalized.includes('error loading dynamically imported module') ||
    normalized.includes('loading chunk') ||
    normalized.includes('chunkloaderror') ||
    normalized.includes('unable to preload css')
  );
}

export function tryReloadOnceForChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const rawLast = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReloadAt = rawLast ? Number(rawLast) : 0;
    const now = Date.now();
    if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > CHUNK_RELOAD_COOLDOWN_MS) {
      window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // Ignore sessionStorage restrictions in private browsing
  }
  return false;
}

export function clearChunkReloadMarker(): void {
  if (typeof window === 'undefined') return;
  try {
    const rawLast = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (!rawLast) return;
    const lastReloadAt = Number(rawLast);
    if (!Number.isFinite(lastReloadAt) || Date.now() - lastReloadAt > CHUNK_RELOAD_COOLDOWN_MS) {
      window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Wraps React.lazy with automatic transient retry and a single guarded reload
 * when stale ES module / chunk URLs fail to load (e.g. Safari "Importing a module script failed.").
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await factory();
      clearChunkReloadMarker();
      return mod;
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }

      // Wait briefly and retry once in case of a transient network/server hiccup
      await new Promise((resolve) => setTimeout(resolve, 350));

      try {
        const retried = await factory();
        clearChunkReloadMarker();
        return retried;
      } catch (secondError) {
        if (isChunkLoadError(secondError) && tryReloadOnceForChunkError()) {
          // Keep Suspense pending while browser reloads to the fresh module graph
          return new Promise<{ default: T }>(() => {});
        }
        throw secondError;
      }
    }
  });
}
