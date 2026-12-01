/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ArrowSquareOut, Play, YoutubeLogo } from '@phosphor-icons/react';
import {
  buildYouTubeNoCookieEmbedUrl,
  buildYouTubePosterUrl,
  buildYouTubeWatchUrl,
} from '../../lib/songUtils';

interface LiteYouTubePlayerProps {
  youtubeId: string;
  title: string;
  playAriaLabel: string;
  openOnYoutubeLabel: string;
  isPlaying?: boolean;
  onPlay?: () => void;
}

/**
 * Privacy-enhanced Lite YouTube player:
 * Renders YouTube poster thumbnail first and mounts youtube-nocookie iframe only on click.
 */
export const LiteYouTubePlayer: React.FC<LiteYouTubePlayerProps> = ({
  youtubeId,
  title,
  playAriaLabel,
  openOnYoutubeLabel,
  isPlaying: controlledPlaying,
  onPlay,
}) => {
  const [internalPlaying, setInternalPlaying] = useState(false);
  const [posterQuality, setPosterQuality] = useState<'maxresdefault' | 'hqdefault'>(
    'maxresdefault'
  );

  useEffect(() => {
    setPosterQuality('maxresdefault');
    setInternalPlaying(false);
  }, [youtubeId]);

  const isPlaying = controlledPlaying !== undefined ? controlledPlaying : internalPlaying;
  const handlePlay = () => {
    if (onPlay) {
      onPlay();
    } else {
      setInternalPlaying(true);
    }
  };

  const posterUrl = buildYouTubePosterUrl(youtubeId, posterQuality);
  const embedUrl = buildYouTubeNoCookieEmbedUrl(youtubeId, true);
  const watchUrl = buildYouTubeWatchUrl(youtubeId);

  return (
    <div className="space-y-2.5">
      <div className="relative aspect-video w-full overflow-hidden rounded-sm bg-anchor-bg-deep border border-gold-border/30">
        {isPlaying && embedUrl ? (
          <iframe
            key={youtubeId}
            src={embedUrl}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="w-full h-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={handlePlay}
            aria-label={playAriaLabel}
            className="group/play relative w-full h-full block text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gold cursor-pointer"
          >
            {posterUrl && (
              <img
                src={posterUrl}
                alt={title}
                loading="lazy"
                decoding="async"
                onError={() => {
                  if (posterQuality === 'maxresdefault') {
                    setPosterQuality('hqdefault');
                  }
                }}
                onLoad={(e) => {
                  if (
                    posterQuality === 'maxresdefault' &&
                    e.currentTarget.naturalWidth > 0 &&
                    e.currentTarget.naturalWidth <= 120
                  ) {
                    setPosterQuality('hqdefault');
                  }
                }}
                className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/play:scale-[1.03]"
              />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-anchor-bg-deep/75 via-anchor-bg-deep/20 to-anchor-bg-deep/15 group-hover/play:via-anchor-bg-deep/30 transition-colors flex items-center justify-center">
              <div className="relative flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute w-20 h-20 sm:w-24 sm:h-24 rounded-full border border-gold-light/40 group-hover/play:scale-110 transition-transform duration-500"
                />
                <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gold text-anchor-bg-deep shadow-2xl border border-gold-light/70 flex items-center justify-center group-hover/play:bg-gold-light group-hover/play:scale-105 transition-all duration-300">
                  <Play size={26} weight="fill" className="ml-0.5" />
                </span>
              </div>
            </div>
          </button>
        )}
      </div>

      {watchUrl && (
        <div className="flex justify-end">
          <a
            href={watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-gold-text hover:text-accent hover:underline transition-colors"
          >
            <YoutubeLogo size={15} weight="light" />
            <span>{openOnYoutubeLabel}</span>
            <ArrowSquareOut size={12} weight="light" />
          </a>
        </div>
      )}
    </div>
  );
};
