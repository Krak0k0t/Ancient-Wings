import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { BGM_TRACKS, MiniPlayerSnapshot, soundEngine, TrackPlaybackMode } from '../audio/soundEngine';
import { LanguageCode } from '../types/game';

interface MusicMiniPlayerProps {
  language: LanguageCode;
  variant: 'menu' | 'book' | 'hud';
}

export const MusicMiniPlayer: React.FC<MusicMiniPlayerProps> = ({ language, variant }) => {
  const isRu = language === 'ru';
  const [snap, setSnap] = useState<MiniPlayerSnapshot>(() => soundEngine.getPlayerState());
  const [mobileOpen, setMobileOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return soundEngine.subscribe(() => setSnap(soundEngine.getPlayerState()));
  }, []);

  // Close mobile popover when clicking outside
  useEffect(() => {
    if (!mobileOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setMobileOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [mobileOpen]);

  const currentTrackMeta =
    BGM_TRACKS.find((t) => t.id === snap.activeTrack) ?? BGM_TRACKS[0];
  const isSilence = snap.activeTrack === null;
  const trackLabel = isSilence
    ? isRu
      ? 'Тишина Гора'
      : 'Silence of Horus'
    : isRu
      ? currentTrackMeta.titleRu
      : currentTrackMeta.titleEn;
  const modeLabel =
    snap.mode === 'auto'
      ? isRu
        ? 'Авто'
        : 'Auto'
      : isRu
        ? 'Ручн.'
        : 'Manual';

  const handleToggleAuto = () => {
    soundEngine.playUiClick();
    const nextMode: TrackPlaybackMode = snap.mode === 'auto' ? currentTrackMeta.id : 'auto';
    soundEngine.setTrackMode(nextMode);
  };

  return (
    <div ref={popoverRef} className="relative pointer-events-auto shrink-0">
      {/* Mobile Compact 44x44 Trigger (< 640px) — zero sticky bar clutter */}
      <button
        type="button"
        tabIndex={-1}
        data-testid="music-miniplayer-mobile-trigger"
        onClick={(e) => {
          e.currentTarget.blur();
          soundEngine.unlock();
          soundEngine.playUiClick();
          setMobileOpen((v) => !v);
        }}
        aria-label={isRu ? 'Музыкальный плеер' : 'Music Player'}
        className={`sm:hidden w-11 h-11 rounded border flex items-center justify-center transition-colors ${
          snap.isPlaying && !snap.muted
            ? 'border-[#e0ad58]/70 bg-[#231b11] text-[#ffd790]'
            : 'border-[#c8964a]/35 bg-[#130f0b]/90 text-[#efe6d5]'
        }`}
      >
        <Music className="w-4 h-4" />
      </button>

      {/* Mobile Expandable Popover Drawer */}
      {mobileOpen && (
        <div
          data-testid="music-miniplayer-mobile-drawer"
          className="sm:hidden fixed right-2.5 top-14 z-40 w-[min(17.5rem,calc(100vw-1.25rem))] rounded-lg border border-[#c8964a]/45 bg-[#14100b] p-3 space-y-2.5 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#b5976a]">
                {isRu ? 'Саундтрек' : 'Soundtrack'} · {modeLabel}
              </div>
              <div className="text-xs font-medium text-[#f5ebd9] truncate" title={trackLabel}>
                {trackLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleAuto}
              className="px-2 py-1 text-[10px] font-mono-tabular rounded border border-[#c8964a]/35 bg-[#1e170f] text-[#e5cfa9] shrink-0"
            >
              {modeLabel}
            </button>
          </div>

          {/* Track Quick Selector */}
          <div className="grid grid-cols-2 gap-1.5">
            {BGM_TRACKS.map((t) => {
              const selected = snap.activeTrack === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playUiClick();
                    soundEngine.setTrackMode(t.id);
                  }}
                  className={`px-2 py-1.5 rounded text-[11px] truncate border text-left transition-colors ${
                    selected
                      ? 'border-[#d9a654] bg-[#2a2013] text-[#fff1d6]'
                      : 'border-[#c8964a]/25 bg-[#19140e] text-[#b8a383]'
                  }`}
                >
                  {isRu ? t.titleRu : t.titleEn}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#c8964a]/20">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.cycleTrack(-1);
                }}
                aria-label={isRu ? 'Предыдущий трек' : 'Previous track'}
                className="w-9 h-9 rounded border border-[#c8964a]/30 bg-[#1b150e] flex items-center justify-center text-[#efe6d5]"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.togglePlayPause();
                }}
                aria-label={snap.isPlaying ? 'Pause' : 'Play'}
                className="w-9 h-9 rounded border border-[#d9a654]/60 bg-[#c8964a] flex items-center justify-center text-[#120d09]"
              >
                {snap.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.cycleTrack(1);
                }}
                aria-label={isRu ? 'Следующий трек' : 'Next track'}
                className="w-9 h-9 rounded border border-[#c8964a]/30 bg-[#1b150e] flex items-center justify-center text-[#efe6d5]"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => soundEngine.setMuted(!snap.muted)}
              aria-label="Mute"
              className="w-9 h-9 rounded border border-[#c8964a]/30 bg-[#1b150e] flex items-center justify-center text-[#efe6d5]"
            >
              {snap.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* Desktop Sleek Single-Line Mini-Player (>= 640px) */}
      <div
        data-testid="music-miniplayer-desktop"
        className={`hidden sm:flex items-center gap-2 rounded border border-[#c8964a]/35 bg-[#130f0b]/90 px-2.5 py-1.5 ${
          variant === 'hud' ? 'max-w-[18.5rem]' : 'max-w-[20.5rem]'
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.unlock();
            soundEngine.togglePlayPause();
          }}
          aria-label={snap.isPlaying ? 'Pause music' : 'Play music'}
          className="w-7 h-7 rounded bg-[#c8964a] hover:bg-[#dfb062] text-[#120d09] flex items-center justify-center shrink-0 transition-colors"
        >
          {snap.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        </button>

        <div className="min-w-0 flex-1 pr-1">
          <div className="text-[11px] font-medium text-[#f5ebd9] truncate leading-tight" title={trackLabel}>
            {trackLabel}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular text-[#b89f78] leading-tight">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                handleToggleAuto();
              }}
              className="hover:text-[#ffd993] transition-colors"
              title={isRu ? 'Автопереключение по главе / Ручной выбор' : 'Auto chapter theme / Manual track lock'}
            >
              [{modeLabel}]
            </button>
            <span className="truncate opacity-80">
              {isRu ? currentTrackMeta.subtitleRu : currentTrackMeta.subtitleEn}
            </span>
          </div>
        </div>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.unlock();
            soundEngine.cycleTrack(1);
          }}
          aria-label={isRu ? 'Сменить трек' : 'Next track'}
          title={isRu ? 'Сменить трек' : 'Switch track'}
          className="p-1.5 rounded border border-[#c8964a]/25 bg-[#1b150e] hover:bg-[#2a2016] text-[#efe6d5] transition-colors shrink-0"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            soundEngine.setMuted(!snap.muted);
          }}
          aria-label={snap.muted ? 'Unmute' : 'Mute'}
          className="p-1.5 rounded border border-[#c8964a]/25 bg-[#1b150e] hover:bg-[#2a2016] text-[#efe6d5] transition-colors shrink-0"
        >
          {snap.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};
