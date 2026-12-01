/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { useLocation, useRouteError } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Home } from 'lucide-react';
import { Emblem } from './Emblem';
import { isChunkLoadError, tryReloadOnceForChunkError } from '../../lib/lazyWithRetry';

export const RouteErrorFallback: React.FC = () => {
  const error = useRouteError();
  const location = useLocation();
  const { t } = useTranslation();
  const isChunkError = isChunkLoadError(error);

  useEffect(() => {
    if (isChunkError) {
      tryReloadOnceForChunkError();
    }
  }, [isChunkError]);

  const homeHref =
    location.pathname === '/en' || location.pathname.startsWith('/en/') ? '/en' : '/';

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg text-text px-6 py-16">
      <div className="w-full max-w-lg rounded-2xl border border-gold/40 bg-surface p-8 sm:p-10 text-center shadow-xl">
        <div className="mx-auto mb-5 flex items-center justify-center">
          <Emblem size={56} />
        </div>

        <p className="text-xs font-serif uppercase tracking-[0.22em] text-gold-text mb-2">
          {t('routeError.eyebrow')}
        </p>

        <h1 className="text-xl sm:text-2xl font-serif font-semibold text-heading mb-3">
          {isChunkError ? t('routeError.chunkTitle') : t('routeError.genericTitle')}
        </h1>

        <p className="text-sm text-muted leading-relaxed mb-8">
          {isChunkError ? t('routeError.chunkDesc') : t('routeError.genericDesc')}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-medium text-on-brand hover:opacity-90 transition-opacity cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>{t('routeError.reloadBtn')}</span>
          </button>

          <a
            href={homeHref}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-bg px-5 py-2.5 text-sm font-medium text-heading hover:border-gold transition-colors"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>{t('routeError.homeBtn')}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
