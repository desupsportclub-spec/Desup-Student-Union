/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Play,
  MusicNotes,
  CaretDown,
  ArrowSquareOut,
  YoutubeLogo,
  FilmSlate,
} from '@phosphor-icons/react';
import { SongCategory, SongItem } from '../../types';
import { SeoHead } from '../../components/common/SeoHead';
import {
  SectionEyebrow,
  LotusDivider,
  ManuscriptBorder,
  OgeeArchWatermark,
} from '../../components/common/Ornament';
import { FallbackLangBadge } from '../../components/common/FallbackLangBadge';
import { useLanguage } from '../../context/LanguageContext';
import { pick } from '../../lib/l10n';
import {
  getCachedSongsSync,
  loadPublishedSongs,
} from '../../lib/publicDataService';
import {
  SONG_CATEGORIES,
  buildYouTubeNoCookieEmbedUrl,
  buildYouTubePosterUrl,
  buildYouTubeWatchUrl,
  formatTrackNumber,
  isValidYouTubeId,
} from '../../lib/songUtils';

interface LiteYouTubePlayerProps {
  youtubeId: string;
  title: string;
  isPlaying: boolean;
  onPlay: () => void;
  playAriaLabel: string;
  openOnYoutubeLabel: string;
}

const LiteYouTubePlayer: React.FC<LiteYouTubePlayerProps> = ({
  youtubeId,
  title,
  isPlaying,
  onPlay,
  playAriaLabel,
  openOnYoutubeLabel,
}) => {
  const [posterQuality, setPosterQuality] = useState<'maxresdefault' | 'hqdefault'>(
    'maxresdefault'
  );

  useEffect(() => {
    setPosterQuality('maxresdefault');
  }, [youtubeId]);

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
            onClick={onPlay}
            aria-label={playAriaLabel}
            className="group/play relative w-full h-full block text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-gold cursor-pointer"
          >
            {posterUrl && (
              <img
                src={posterUrl}
                alt={title}
                loading="eager"
                decoding="async"
                onError={() => {
                  if (posterQuality === 'maxresdefault') {
                    setPosterQuality('hqdefault');
                  }
                }}
                onLoad={(e) => {
                  // YouTube returns a 120x90 gray placeholder when maxresdefault does not exist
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

            {/* Editorial vignette overlay */}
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

export const AboutSongs: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const prefersReduced = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const playerSectionRef = useRef<HTMLDivElement>(null);

  const initialSongs = getCachedSongsSync();
  const [songs, setSongs] = useState<SongItem[]>(() => initialSongs || []);
  const [loading, setLoading] = useState(!initialSongs);
  const [loadError, setLoadError] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    searchParams.get('song')
  );
  const [selectedCategory, setSelectedCategory] = useState<'all' | SongCategory>('all');
  const [isPlaying, setIsPlaying] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);

  const fetchSongs = (forceRefresh = false) => {
    setLoadError(false);
    if (!getCachedSongsSync() || forceRefresh) {
      setLoading(true);
    }
    loadPublishedSongs((items) => {
      setSongs(items);
      setLoading(false);
    }, forceRefresh)
      .catch((err) => {
        console.warn('Could not load songs:', err);
        if (!getCachedSongsSync()) {
          setLoadError(true);
        }
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchSongs(false);
  }, []);

  // Sync URL query ?song={id} into selectedId if user navigates externally or switches songs
  const querySongId = searchParams.get('song');
  useEffect(() => {
    if (querySongId && querySongId !== selectedId) {
      setSelectedId(querySongId);
      setIsPlaying(false);
      setLyricsOpen(false);
    }
  }, [querySongId]);

  const activeSong = useMemo<SongItem | null>(() => {
    if (songs.length === 0) return null;
    if (selectedId) {
      const matched = songs.find((s) => s.id === selectedId);
      if (matched) return matched;
    }
    const featuredSong = songs.find((s) => s.featured);
    return featuredSong || songs[0];
  }, [songs, selectedId]);

  const filteredSongs = useMemo(() => {
    if (selectedCategory === 'all') return songs;
    return songs.filter((s) => s.category === selectedCategory);
  }, [songs, selectedCategory]);

  const handleSelectTrack = (song: SongItem) => {
    if (!song.id) return;
    setSelectedId(song.id);
    setLyricsOpen(false);
    setIsPlaying(isValidYouTubeId(song.youtubeId));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('song', song.id!);
        return next;
      },
      { replace: true }
    );
    playerSectionRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const activeTitle = activeSong ? pick(activeSong.title, lang) : { text: '', isFallback: false };
  const activeCredits = activeSong?.credits
    ? pick(activeSong.credits, lang)
    : { text: '', isFallback: false };
  const activeDesc = activeSong?.description
    ? pick(activeSong.description, lang)
    : { text: '', isFallback: false };
  const activeLyrics = activeSong?.lyrics
    ? pick(activeSong.lyrics, lang)
    : { text: '', isFallback: false };
  const hasLyrics = activeLyrics.text.trim().length > 0;
  const activeHasFallback =
    activeTitle.isFallback ||
    activeCredits.isFallback ||
    activeDesc.isFallback ||
    activeLyrics.isFallback;

  const activeYoutubeId =
    activeSong && isValidYouTubeId(activeSong.youtubeId) ? activeSong.youtubeId.trim() : null;

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8 sm:space-y-12">
      <SeoHead titleKey="seo.pages.songs.title" descriptionKey="seo.pages.songs.desc" />

      {/* Editorial Page Header */}
      <header className="text-center max-w-2xl mx-auto space-y-3 border-b border-gold-border/25 pb-6 sm:pb-8">
        <div className="flex justify-center">
          <SectionEyebrow
            enText={t('songs.eyebrowEn')}
            thText={t('songs.eyebrowTh')}
            className="justify-center"
          />
        </div>

        <h1 className="font-[family-name:var(--font-sarabun)] text-3xl sm:text-4xl md:text-5xl font-extrabold text-heading tracking-tight">
          {t('songs.title')}
        </h1>

        <LotusDivider className="mx-auto my-3" />

        <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
          {t('songs.intro')}
        </p>

        {/* Subtle self-drawing architectural hairline */}
        <svg
          aria-hidden="true"
          viewBox="0 0 240 8"
          className="w-40 h-2 mx-auto text-gold-text/60"
          fill="none"
        >
          <motion.path
            d="M4 4 H236"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            initial={prefersReduced ? false : { pathLength: 0, opacity: 0.2 }}
            whileInView={{ pathLength: 1, opacity: 0.8 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
      </header>

      {/* Main Content */}
      {loading && songs.length === 0 ? (
        <div className="space-y-8 animate-pulse">
          <div className="bg-surface border border-gold-border/20 p-5 sm:p-8 rounded-sm space-y-5">
            <div className="aspect-video w-full bg-bg-alt rounded-sm" />
            <div className="h-7 w-2/3 bg-bg-alt rounded-sm" />
            <div className="h-4 w-1/2 bg-bg-alt rounded-sm" />
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-20 bg-surface border border-gold-border/15 rounded-sm" />
            ))}
          </div>
        </div>
      ) : loadError && songs.length === 0 ? (
        <div className="p-12 text-center border border-gold-border/30 rounded-sm bg-surface space-y-4">
          <p className="font-serif text-lg text-heading">{t('songs.loadError')}</p>
          <button
            type="button"
            onClick={() => fetchSongs(true)}
            className="px-5 py-2 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
          >
            {t('songs.retryBtn')}
          </button>
        </div>
      ) : songs.length === 0 ? (
        <div className="p-14 text-center border border-dashed border-gold-border/35 rounded-sm bg-surface/65 space-y-2.5">
          <MusicNotes size={36} weight="light" className="mx-auto text-gold-text/75" />
          <p className="font-serif text-xl text-heading">{t('songs.emptyTitle')}</p>
          <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto">
            {t('songs.emptyDesc')}
          </p>
        </div>
      ) : (
        <>
          {/* Featured / Active Song Showcase */}
          {activeSong && (
            <section
              ref={playerSectionRef}
              className="scroll-mt-28 space-y-6"
              aria-label={activeTitle.text}
            >
              <ManuscriptBorder className="p-4 sm:p-6 md:p-8 overflow-hidden">
                <OgeeArchWatermark className="hidden sm:block absolute -right-4 -bottom-6 w-40 h-52 opacity-[0.06]" />

                <div className="relative z-10 space-y-6">
                  {/* Top Metadata Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gold-border/20">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[11px] uppercase tracking-[0.18em] font-semibold text-gold-text">
                        {activeSong.featured ? t('songs.featuredBadge') : t('songs.nowPlaying')}
                      </span>
                      <span aria-hidden="true" className="text-gold-text/40 text-xs">
                        ·
                      </span>
                      <span className="text-xs font-medium text-text-muted">
                        {t(`songs.categories.${activeSong.category}`)}
                      </span>
                    </div>
                    <FallbackLangBadge show={activeHasFallback} />
                  </div>

                  {/* 16:9 Player or No-Video Placeholder */}
                  {activeYoutubeId ? (
                    <LiteYouTubePlayer
                      youtubeId={activeYoutubeId}
                      title={activeTitle.text}
                      isPlaying={isPlaying}
                      onPlay={() => setIsPlaying(true)}
                      playAriaLabel={t('songs.playVideoAria', { title: activeTitle.text })}
                      openOnYoutubeLabel={t('songs.openOnYoutube')}
                    />
                  ) : (
                    <div className="aspect-video w-full rounded-sm border border-gold-border/30 bg-bg-alt/80 flex flex-col items-center justify-center text-center p-6 sm:p-10 relative overflow-hidden">
                      <OgeeArchWatermark className="w-36 h-44 opacity-[0.08] absolute" />
                      <div className="relative z-10 max-w-md space-y-2.5">
                        <div className="w-12 h-12 mx-auto rounded-sm bg-surface border border-gold-border/35 flex items-center justify-center text-gold-text">
                          <FilmSlate size={24} weight="light" />
                        </div>
                        <p className="text-[11px] uppercase tracking-[0.18em] font-semibold text-gold-text">
                          {t('songs.noVideoBadge')}
                        </p>
                        <h3 className="font-serif text-lg sm:text-xl font-semibold text-heading">
                          {t('songs.noVideoTitle')}
                        </h3>
                        <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
                          {t('songs.noVideoDesc')}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Song Title, Credits, Description */}
                  <div className="space-y-3 pt-1">
                    <h2 className="font-[family-name:var(--font-sarabun)] text-2xl sm:text-3xl font-extrabold text-heading leading-snug">
                      {activeTitle.text}
                    </h2>

                    {activeCredits.text.trim() && (
                      <p className="text-xs sm:text-sm text-gold-text font-medium leading-relaxed">
                        <span className="text-text-muted font-normal mr-1.5">
                          {t('songs.creditsLabel')}:
                        </span>
                        {activeCredits.text}
                      </p>
                    )}

                    {activeDesc.text.trim() && (
                      <p className="text-sm text-text leading-relaxed whitespace-pre-line">
                        {activeDesc.text}
                      </p>
                    )}

                    {/* Collapsible Lyrics Accordion (Rendered ONLY when lyrics exist) */}
                    {hasLyrics && (
                      <div className="pt-3 border-t border-gold-border/20">
                        <button
                          type="button"
                          onClick={() => setLyricsOpen((prev) => !prev)}
                          aria-expanded={lyricsOpen}
                          className="inline-flex items-center gap-2 px-4 py-2 border border-gold-border/40 bg-bg-alt/60 hover:bg-brand-soft hover:border-gold text-heading text-xs sm:text-sm font-semibold rounded-sm transition-colors cursor-pointer"
                        >
                          <MusicNotes size={16} weight="light" className="text-gold-text" />
                          <span>
                            {lyricsOpen ? t('songs.hideLyrics') : t('songs.showLyrics')}
                          </span>
                          <CaretDown
                            size={14}
                            weight="bold"
                            className={`text-gold-text transition-transform duration-200 ${
                              lyricsOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        <AnimatePresence initial={false}>
                          {lyricsOpen && (
                            <motion.div
                              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                              className="overflow-hidden"
                            >
                              <div className="mt-4 px-5 py-7 sm:px-10 sm:py-9 bg-surface border border-gold-border/35 rounded-sm shadow-editorial-sm text-center">
                                <p className="font-[family-name:var(--font-sarabun)] text-base sm:text-lg leading-[2] text-heading whitespace-pre-line max-w-2xl mx-auto">
                                  {activeLyrics.text}
                                </p>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                </div>
              </ManuscriptBorder>
            </section>
          )}

          {/* Tracklist Catalog Section */}
          <section className="space-y-5" aria-labelledby="songs-playlist-heading">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-gold-border/25 pb-4">
              <div>
                <h2
                  id="songs-playlist-heading"
                  className="font-[family-name:var(--font-sarabun)] text-xl sm:text-2xl font-bold text-heading"
                >
                  {t('songs.playlistHeading')}
                </h2>
                <p className="text-xs text-text-muted mt-0.5 tabular-nums">
                  {t('songs.playlistCount', { count: filteredSongs.length })}
                </p>
              </div>

              {/* Category Filter Controls */}
              <div
                role="tablist"
                aria-label={t('songs.playlistHeading')}
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'all'}
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3 py-1.5 text-xs rounded-sm border transition-colors cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-brand text-brand-contrast border-brand font-semibold'
                      : 'bg-surface border-gold-border/30 text-text-muted hover:text-heading hover:border-gold'
                  }`}
                >
                  {t('songs.allCategories')}
                </button>
                {SONG_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 text-xs rounded-sm border transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'bg-brand text-brand-contrast border-brand font-semibold'
                        : 'bg-surface border-gold-border/30 text-text-muted hover:text-heading hover:border-gold'
                    }`}
                  >
                    {t(`songs.categories.${cat}`)}
                  </button>
                ))}
              </div>
            </div>

            {filteredSongs.length > 0 ? (
              <div className="space-y-2.5">
                {filteredSongs.map((song, idx) => {
                  const songTitle = pick(song.title, lang);
                  const isActive = activeSong?.id === song.id;
                  const trackThumb = isValidYouTubeId(song.youtubeId)
                    ? buildYouTubePosterUrl(song.youtubeId, 'hqdefault')
                    : null;

                  return (
                    <button
                      key={song.id || idx}
                      type="button"
                      onClick={() => handleSelectTrack(song)}
                      className={`song-row-card relative overflow-hidden w-full text-left p-3 sm:p-4 rounded-sm border transition-all flex items-center gap-3 sm:gap-5 cursor-pointer group ${
                        isActive
                          ? 'bg-brand-soft/65 border-gold border-l-[3px] border-l-gold shadow-editorial-sm'
                          : 'bg-surface border-gold-border/25 hover:border-gold/70 hover:bg-surface-elevated'
                      }`}
                    >
                      {/* Thai Numeral Index */}
                      <span
                        className={`w-7 sm:w-9 shrink-0 text-center font-serif text-base sm:text-lg font-bold tabular-nums ${
                          isActive ? 'text-gold-text' : 'text-text-muted group-hover:text-gold-text'
                        }`}
                      >
                        {formatTrackNumber(idx, lang)}
                      </span>

                      {/* Small 16:9 Thumbnail or No-Video Tile */}
                      <div className="w-24 sm:w-32 aspect-video shrink-0 rounded-xs overflow-hidden border border-gold-border/30 bg-bg-alt relative flex items-center justify-center">
                        {trackThumb ? (
                          <img
                            src={trackThumb}
                            alt={songTitle.text}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="px-1.5 text-center space-y-0.5">
                            <MusicNotes
                              size={16}
                              weight="light"
                              className="mx-auto text-gold-text/75"
                            />
                            <span className="block text-[9px] leading-tight text-text-muted line-clamp-1">
                              {t('songs.noVideoBadge')}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Song Info */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium text-gold-text">
                            {t(`songs.categories.${song.category}`)}
                          </span>
                          {song.featured && (
                            <span className="text-[10px] uppercase tracking-wider font-semibold text-accent">
                              · {t('songs.featuredBadge')}
                            </span>
                          )}
                          <FallbackLangBadge show={songTitle.isFallback} />
                        </div>

                        <h3 className="font-[family-name:var(--font-sarabun)] text-sm sm:text-base font-bold text-heading truncate group-hover:text-accent transition-colors">
                          {songTitle.text}
                        </h3>
                      </div>

                      {/* Active Wave Indicator or Play Icon */}
                      <div className="shrink-0 flex items-center gap-2 pr-1">
                        {isActive ? (
                          <div
                            aria-hidden="true"
                            className="flex items-end gap-[3px] h-4 px-1"
                          >
                            <span className="song-wave-bar w-[2.5px] h-full bg-gold rounded-full" />
                            <span className="song-wave-bar song-wave-bar-delay-1 w-[2.5px] h-full bg-gold rounded-full" />
                            <span className="song-wave-bar song-wave-bar-delay-2 w-[2.5px] h-full bg-gold rounded-full" />
                          </div>
                        ) : (
                          <span className="w-8 h-8 rounded-full border border-gold-border/35 bg-bg-alt/60 group-hover:bg-brand group-hover:border-brand group-hover:text-brand-contrast text-gold-text flex items-center justify-center transition-colors">
                            <Play size={14} weight="fill" className="ml-0.5" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-10 text-center border border-dashed border-gold-border/30 rounded-sm bg-surface/60 space-y-3">
                <p className="font-serif text-base text-heading">
                  {t('songs.emptyCategoryTitle')}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="px-4 py-1.5 bg-brand text-brand-contrast text-xs rounded-sm hover:bg-brand-hover transition-colors cursor-pointer"
                >
                  {t('songs.clearFilter')}
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
