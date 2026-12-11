import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Crosshair,
  HelpCircle,
  Maximize2,
  Minimize2,
  Navigation,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { SET_MIN_ATTACK_SPEED, SET_PHASE3_EARNED_CALM_SEC } from '../game/setBossLogic';
import { getUiStrings, isRtlLanguage } from '../i18n/translations';
import { HudFlightState, LanguageCode, SceneId } from '../types/game';
import { MusicMiniPlayer } from './MusicMiniPlayer';

interface FlightHudProps {
  hud: HudFlightState;
  language: LanguageCode;
  isPaused: boolean;
  isFullscreen: boolean;
  showTouchControls: boolean;
  nextSceneId: SceneId | null;
  onToggleFullscreen: () => void;
  onTogglePause: () => void;
  onRestartFlight: () => void;
  onToggleCursorAim: () => void;
  onResetCamera: () => void;
  onOpenGuide: () => void;
  onOpenChapterSelect: () => void;
  onOpenSettings: () => void;
  onOpenShelf: () => void;
  onReturnToMenu: () => void;
  onNextChapter: (targetId: SceneId) => void;
  onAcceptHorusSign?: () => void;
  onTouchInput: (x: number, y: number, surge: boolean) => void;
}

const WeakPointStatusHUD: React.FC<{
  phase: 1 | 2 | 3;
  remaining: number;
  total: number;
  targetLabel: string | null;
  crownExposed: boolean;
  isRu: boolean;
}> = ({ phase, remaining, total, targetLabel, crownExposed, isRu }) => {
  const broken = Math.max(0, total - remaining);
  const phaseTag =
    phase === 1
      ? isRu
        ? 'I · НОГИ/ТОРС'
        : 'I · LOWER BODY'
      : phase === 2
        ? isRu
          ? 'II · ПЛЕЧИ'
          : 'II · SHOULDERS'
        : isRu
          ? 'III · КОРОНА'
          : 'III · CROWN';

  return (
    <div data-testid="set-weakpoints-hud" className="inline-flex flex-wrap items-center gap-1.5 pt-0.5">
      <span
        className={`px-1.5 py-0.5 rounded border text-[9.5px] sm:text-[10.5px] font-mono-tabular ${
          crownExposed
            ? 'border-[#ffe082]/85 bg-[#332208] text-[#ffe99d]'
            : 'border-[#f4a84d]/65 bg-[#26180c] text-[#ffd694]'
        }`}
      >
        {phaseTag}
      </span>
      <span className="inline-flex items-center gap-1" title={targetLabel ?? ''}>
        {Array.from({ length: Math.max(1, total) }).map((_, idx) => {
          const isBroken = idx < broken;
          return (
            <span
              key={idx}
              className={`w-2.5 h-2.5 rotate-45 border transition-colors ${
                isBroken
                  ? 'border-[#8a7558]/50 bg-[#2a2219] opacity-45'
                  : crownExposed
                    ? 'border-[#fff1a8] bg-[#ffd15c]'
                    : 'border-[#ffbd6b] bg-[#ff7b3d]'
              }`}
            />
          );
        })}
      </span>
      {targetLabel && (
        <span className="text-[10px] sm:text-[11px] font-medium text-[#f5ebd9] line-clamp-1">
          {targetLabel}
        </span>
      )}
    </div>
  );
};

export const FlightHud: React.FC<FlightHudProps> = React.memo(({
  hud,
  language,
  isPaused,
  isFullscreen,
  showTouchControls,
  nextSceneId,
  onToggleFullscreen,
  onTogglePause,
  onRestartFlight,
  onToggleCursorAim,
  onResetCamera,
  onOpenGuide,
  onOpenChapterSelect,
  onOpenSettings,
  onOpenShelf,
  onReturnToMenu,
  onNextChapter,
  onAcceptHorusSign,
  onTouchInput,
}) => {
  const ui = getUiStrings(language);
  const rtl = isRtlLanguage(language);
  const isRu = language === 'ru';
  const padRef = useRef<HTMLDivElement | null>(null);
  const reticleRef = useRef<HTMLDivElement | null>(null);
  const reticleVisibleRef = useRef(false);
  const [stickOffset, setStickOffset] = useState({ x: 0, y: 0 });
  const [reticleVisible, setReticleVisible] = useState(false);
  const [confirmChapterSelect, setConfirmChapterSelect] = useState(false);

  useEffect(() => {
    if (!isPaused) {
      setConfirmChapterSelect(false);
    }
  }, [isPaused]);

  useEffect(() => {
    if (!hud.cursorAimEnabled || isPaused) {
      if (reticleVisibleRef.current) {
        reticleVisibleRef.current = false;
        setReticleVisible(false);
      }
      return;
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (!reticleVisibleRef.current) {
        reticleVisibleRef.current = true;
        setReticleVisible(true);
      }
      if (reticleRef.current) {
        reticleRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [hud.cursorAimEnabled, isPaused]);

  const handlePadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / rect.height) * 2 - 1)));
    setStickOffset({ x: nx * 24, y: -ny * 24 });
    onTouchInput(nx, ny, false);
  };

  const handlePadReset = () => {
    setStickOffset({ x: 0, y: 0 });
    onTouchInput(0, 0, false);
  };

  const weakRemaining = hud.bossWeakPointsRemaining ?? 0;
  const weakTotal = hud.bossWeakPointsTotal ?? 3;

  if (hud.finale?.active && !isPaused) {
    const f = hud.finale;
    const interactiveShot = f.shot === 'settle' || f.shot === 'testimony';
    return (
      <div
        dir={rtl ? 'rtl' : 'ltr'}
        data-testid="finale-cinema-layer"
        data-finale-shot={f.shot}
        className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8"
      >
        {/* Shot 4 Warm Amber Memory Flash (zero buttons, pure light cue) */}
        {f.memoryFlashStrength > 0.01 && (
          <div
            data-testid="finale-memory-flash"
            aria-hidden="true"
            className="fixed inset-0 pointer-events-none transition-opacity duration-100"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(255, 224, 152, 0.42), rgba(236, 158, 62, 0.24) 55%, rgba(40, 18, 6, 0.08) 100%)',
              opacity: f.memoryFlashStrength,
            }}
          />
        )}

        {/* Top row remains completely empty in finale: camera tells the story, HUD is silent */}
        <div />

        {/* Shot 5 Part 1 Title Card -> Next Chapter button strictly appears AFTER title */}
        {f.titleVisible && (
          <div
            data-testid="finale-title-card"
            className="my-auto mx-auto flex flex-col items-center text-center gap-4 px-4"
          >
            <div className="text-xs font-mono-tabular tracking-[0.28em] text-[#d5b57c]/85 uppercase">
              1 / 10
            </div>
            <h2
              className="font-display text-2xl sm:text-4xl text-[#f7ebd4] tracking-wide"
              style={{ textShadow: '0 2px 18px rgba(0, 0, 0, 0.88)' }}
            >
              {isRu
                ? 'Часть 1 · Птица из Саккары — завершена'
                : 'Part 1 · The Saqqara Bird — Complete'}
            </h2>
            {f.showAdvanceButton && nextSceneId && (
              <div className="pointer-events-auto pt-3">
                <button
                  type="button"
                  data-testid="finale-next-chapter-btn"
                  onClick={() => onNextChapter(nextSceneId)}
                  className="px-6 py-2.5 rounded border border-[#e5b567]/65 bg-[#c8964a]/90 hover:bg-[#dfb062] text-[#120e0a] font-semibold text-sm sm:text-base shadow-xl flex items-center gap-2 transition-colors"
                >
                  <span>{ui.proceedChapter}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom Area: Borderless Verbatim Subtitles, Shot 4 minimal beads, subtle Hold-to-Skip */}
        <div className="mt-auto flex items-end justify-between gap-4">
          {interactiveShot && showTouchControls ? (
            <div
              ref={padRef}
              onPointerDown={handlePadMove}
              onPointerMove={handlePadMove}
              onPointerUp={handlePadReset}
              onPointerCancel={handlePadReset}
              className="pointer-events-auto w-24 h-24 rounded-full border border-[#c8964a]/35 bg-[#14100b]/55 relative flex items-center justify-center touch-none"
            >
              <div
                style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
                className="w-9 h-9 rounded-full bg-[#c8964a]/75 border border-[#ffe4b5]"
              />
            </div>
          ) : f.shot === 'testimony' ? (
            <div
              data-testid="finale-testimony-pips"
              className="flex items-center gap-2.5 pb-1 opacity-90"
            >
              <span
                className={`w-3 h-3 rounded-full border transition-all duration-500 ${
                  f.clayInspected
                    ? 'bg-[#ffd782] border-[#fff0c2] shadow-[0_0_10px_rgba(255,215,130,0.9)]'
                    : f.inspectingTarget === 'clay'
                      ? 'bg-[#f2a84b]/75 border-[#ffd993] scale-125'
                      : 'bg-[#120d08]/45 border-[#f4d49e]/75 ring-1 ring-black/40'
                }`}
              />
              <span
                className={`w-3 h-3 rounded-full border transition-all duration-500 ${
                  f.starsInspected
                    ? 'bg-[#ffd782] border-[#fff0c2] shadow-[0_0_10px_rgba(255,215,130,0.9)]'
                    : f.inspectingTarget === 'stars'
                      ? 'bg-[#f2a84b]/75 border-[#ffd993] scale-125'
                      : 'bg-[#120d08]/45 border-[#f4d49e]/75 ring-1 ring-black/40'
                }`}
              />
            </div>
          ) : (
            <div />
          )}

          {f.subtitleText ? (
            <p
              data-testid="finale-subtitle"
              className="mx-auto max-w-2xl text-center text-base sm:text-xl text-[#f7ebd4] leading-relaxed font-normal px-2"
              style={{
                textShadow: '0 2px 10px rgba(0, 0, 0, 0.95), 0 0 22px rgba(0, 0, 0, 0.78)',
              }}
            >
              {f.subtitleText}
            </p>
          ) : (
            <div />
          )}

          {f.canSkip ? (
            <div
              data-testid="finale-skip-hint"
              className="flex flex-col items-end gap-1 min-w-[78px] opacity-65"
            >
              <span className="text-[10px] font-mono-tabular tracking-wider text-[#ead8b8]">
                {isRu ? '[Пробел] ▸▸' : '[Space] ▸▸'}
              </span>
              <div className="w-16 h-0.5 bg-[#ffffff]/15 overflow-hidden rounded-full">
                <div
                  className="h-full bg-[#f4c675] transition-all duration-75"
                  style={{ width: `${Math.round(f.holdSkipProgress * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <div />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-5"
    >
      {/* Luminous Gold-Cyan Screen Edge Confirmation on Near-Miss Arm Dodge or High-Speed Mesa Skim */}
      {(hud.bossNearMissFlash || hud.bossSafeInNiche) && (
        <div
          data-testid="niche-safe-border"
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 border-4 transition-opacity duration-200 ${
            hud.bossNearMissFlash ? 'border-[#ffd97d]/85' : 'border-[#72e6b8]/65'
          }`}
          style={{
            boxShadow: hud.bossNearMissFlash
              ? 'inset 0 0 56px rgba(255, 215, 110, 0.44)'
              : 'inset 0 0 42px rgba(105, 226, 175, 0.30)',
          }}
        />
      )}

      {/* Active Cursor Aim Reticle & Subtle Center Reference (only shown when Cursor Aim is active) */}
      {hud.cursorAimEnabled && !isPaused && !showTouchControls && (
        <>
          <div
            aria-hidden="true"
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#e5b567]/45 pointer-events-none"
          />
          <div
            ref={reticleRef}
            aria-hidden="true"
            style={{
              transform: 'translate3d(50vw, 50vh, 0)',
              opacity: reticleVisible ? 0.95 : 0.45,
            }}
            className="fixed top-0 left-0 -ml-4 -mt-4 w-8 h-8 pointer-events-none flex items-center justify-center transition-opacity duration-150"
          >
            <span className="w-7 h-7 rounded-full border border-[#e5b567]/80 flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-[#fff1d6]" />
            </span>
          </div>
        </>
      )}
      {/* Center-Flank Vertical Speed (left) & Altitude (right) Tapes with Layer Threshold Ticks (desktop) */}
      {!isPaused && !hud.bossSilenceWindow && (() => {
        const isBoss = hud.sceneId === '1_7';
        const maxAlt = isBoss ? 500 : 120;
        const maxSpd = isBoss ? 220 : 65;
        const altPct = Math.max(0, Math.min(100, (hud.altitude / maxAlt) * 100));
        const spdPct = Math.max(0, Math.min(100, (hud.speed / maxSpd) * 100));
        const atkSpdPct = Math.round((SET_MIN_ATTACK_SPEED / maxSpd) * 100);
        const speedOk = !isBoss || hud.speed >= SET_MIN_ATTACK_SPEED;
        return (
          <div aria-hidden="true" data-testid="center-flight-tapes" className="hidden sm:block pointer-events-none fixed inset-0 z-10">
            {/* Left Tape: Speed */}
            <div className="fixed top-1/2 left-[23%] -translate-y-1/2 flex items-center gap-1.5 opacity-80">
              <div className="text-right font-mono-tabular leading-none" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}>
                <div className="text-[9px] tracking-widest text-[#e6d0ab]/75">{ui.speedLabel}</div>
                <div className={`text-sm font-semibold ${speedOk ? 'text-[#f7ebd4]' : 'text-[#ff9b7d]'}`}>
                  {hud.speed}
                </div>
              </div>
              <div className="relative w-2 h-40 border-r border-[#f2d6a2]/55 bg-[#0f0b07]/25">
                {isBoss && (
                  <span
                    className="absolute right-0 w-3 h-[1.5px] bg-[#9be7a8]/90"
                    style={{ bottom: `${atkSpdPct}%` }}
                  />
                )}
                <span
                  className={`absolute -right-[3px] w-2.5 h-1.5 rounded-l-sm transition-all duration-75 ${
                    speedOk ? 'bg-[#ffe2a6]' : 'bg-[#ff7f59]'
                  }`}
                  style={{ bottom: `calc(${spdPct}% - 3px)` }}
                />
              </div>
            </div>

            {/* Right Tape: Altitude with Layer Ticks */}
            <div className="fixed top-1/2 right-[23%] -translate-y-1/2 flex items-center gap-1.5 opacity-80">
              <div className="relative w-2 h-40 border-l border-[#f2d6a2]/55 bg-[#0f0b07]/25">
                {isBoss ? (
                  <>
                    {/* 50m low-layer shelter tick */}
                    <span className="absolute left-0 w-3 h-[1.5px] bg-[#e5b567]/95" style={{ bottom: '10%' }} />
                    {/* 150-220m upper corridor band */}
                    <span className="absolute left-0 w-1.5 bg-[#f4c675]/35" style={{ bottom: '30%', height: '14%' }} />
                    {/* 250m Upper Silence tick */}
                    <span className="absolute left-0 w-3 h-[1.5px] bg-[#9ad0ff]/95" style={{ bottom: '50%' }} />
                  </>
                ) : (
                  <>
                    {/* Low/Mid/High air-layer ticks (22m, 52m) */}
                    <span className="absolute left-0 w-2.5 h-[1px] bg-[#e5b567]/85" style={{ bottom: '18%' }} />
                    <span className="absolute left-0 w-2.5 h-[1px] bg-[#9ad0ff]/85" style={{ bottom: '43%' }} />
                  </>
                )}
                <span
                  className="absolute -left-[3px] w-2.5 h-1.5 rounded-r-sm bg-[#ffe2a6] transition-all duration-75"
                  style={{ bottom: `calc(${altPct}% - 3px)` }}
                />
              </div>
              <div className="text-left font-mono-tabular leading-none" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}>
                <div className="text-[9px] tracking-widest text-[#e6d0ab]/75">{ui.altLabel}</div>
                <div className="text-sm font-semibold text-[#f7ebd4]">{hud.altitude}m</div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Top Perimeter Row: Airy Translucent Telemetry Strip + Utility Controls */}
      <div data-testid="flight-hud-top" className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left: World-Matched Flight Instruments & Objective (translucent, soft edge) */}
        <div
          className="pointer-events-auto min-w-0 flex-1 max-w-lg rounded bg-[#130f0b]/48 px-2.5 py-1.5 sm:px-3.5 sm:py-2 space-y-0.5 sm:space-y-1"
          style={{ textShadow: '0 1px 6px rgba(0,0,0,0.78)' }}
        >
          <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[9.5px] sm:text-[11px] leading-tight font-mono-tabular uppercase tracking-wider text-[#f0c77c]">
            <span>{isRu ? `ГЛ.${hud.sceneId.replace('_', '.')}` : `CH.${hud.sceneId.replace('_', '.')}`}</span>
            {!hud.bossName && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  <span className="hidden sm:inline">{ui.checkpointLabel} </span>
                  {hud.checkpointIndex}/{hud.totalCheckpoints}
                </span>
              </>
            )}
            {hud.bossName && !hud.bossSilenceWindow && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#f4c675]">
                  {isRu
                    ? `Разломы ${Math.max(0, weakTotal - weakRemaining)}/${weakTotal}`
                    : `Fissures ${Math.max(0, weakTotal - weakRemaining)}/${weakTotal}`}
                </span>
              </>
            )}
            {hud.bossName && hud.bossSilenceWindow && (
              <>
                <span aria-hidden="true">·</span>
                <span className={hud.bossSteadinessOk ? 'text-[#9be7a8]' : 'text-[#ff8e6b]'}>
                  {isRu
                    ? `Ровность ${(hud.bossSteadinessSec ?? 0).toFixed(1)}/${SET_PHASE3_EARNED_CALM_SEC.toFixed(1)}с`
                    : `Steady ${(hud.bossSteadinessSec ?? 0).toFixed(1)}/${SET_PHASE3_EARNED_CALM_SEC.toFixed(1)}s`}
                </span>
              </>
            )}
            {typeof hud.waypointDistanceM === 'number' && !hud.canAdvanceScene && !hud.bossSilenceWindow && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#f3cd85]">
                  <Navigation
                    className="w-3 h-3 transition-transform duration-100"
                    style={{ transform: `rotate(${hud.waypointBearingDeg ?? 0}deg)` }}
                  />
                  <span>{hud.waypointDistanceM}m</span>
                </span>
              </>
            )}
          </div>

          {hud.sceneId === '1_7' && !hud.bossSilenceWindow ? (
            <WeakPointStatusHUD
              phase={hud.bossPhase === 0 ? 1 : hud.bossPhase}
              remaining={weakRemaining}
              total={weakTotal}
              targetLabel={hud.bossTargetLabel ?? null}
              crownExposed={Boolean(hud.bossCrownExposed)}
              isRu={isRu}
            />
          ) : (
            <div className="text-[10.5px] sm:text-xs leading-tight font-medium text-[#f5ebd9] line-clamp-1 sm:line-clamp-none">
              {hud.taskLabel}
            </div>
          )}

          {hud.bossManeuverHint && (
            <div
              className={`text-[10px] sm:text-[11px] leading-tight line-clamp-1 sm:line-clamp-none ${
                hud.bossTargetOk === true
                  ? 'text-[#9be7a8]'
                  : hud.bossTargetOk === false
                    ? 'text-[#ffb89e]'
                    : 'text-[#e5c17d]'
              }`}
            >
              {hud.bossManeuverHint}
            </div>
          )}

          {hud.modelCardNote && (
            <div className="hidden sm:block text-[11px] italic text-[#d8be92] pt-0.5">
              {hud.modelCardNote}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-2.5 sm:gap-x-4 gap-y-0.5 pt-0.5 sm:pt-1 text-[10px] sm:text-xs leading-tight font-mono-tabular text-[#cbb899]">
            <span>
              {ui.altLabel}{' '}
              <strong className="text-[#f7ebd4]">{hud.altitude}m</strong>
            </span>
            <span>
              {ui.speedLabel}{' '}
              <strong
                className={
                  hud.sceneId === '1_7' && !hud.bossSilenceWindow
                    ? hud.speed >= SET_MIN_ATTACK_SPEED
                      ? 'text-[#9be7a8]'
                      : 'text-[#ff9b7d]'
                    : 'text-[#f7ebd4]'
                }
              >
                {hud.speed}
              </strong>
            </span>
            <span className="hidden sm:inline">
              {ui.rudderLabel} <strong className="text-[#f7ebd4]">{hud.rudderAngleDeg}°</strong>
            </span>
            <span className="hidden sm:inline">
              {ui.wingLabel} <strong className="text-[#f7ebd4]">{hud.wingAngleDeg}°</strong>
            </span>
            {hud.inThermal && (
              <span className="px-1.5 py-0.5 rounded border border-[#f5be49]/50 bg-[#2d210f] text-[9.5px] sm:text-[10px] text-[#ffe19c]">
                {hud.bossCatapultReady ? (isRu ? '+КАТАПУЛЬТА' : '+CATAPULT') : isRu ? '+ПОТОК' : '+THERMAL'}
              </span>
            )}
            {hud.bossNearMissFlash && (
              <span className="px-1.5 py-0.5 rounded border border-[#ffd97d]/70 bg-[#36260a] text-[9.5px] sm:text-[10px] text-[#fff0b3]">
                {isRu ? 'УКЛОНЕНИЕ!' : 'NEAR MISS!'}
              </span>
            )}
            {hud.bossAntiStallWarning && (
              <span className="px-1.5 py-0.5 rounded border border-[#ff6b4a]/75 bg-[#33130b] text-[9.5px] sm:text-[10px] text-[#ffbda8]">
                {isRu ? 'СКОРОСТЬ!' : 'KEEP MOVING!'}
              </span>
            )}
            <button
              type="button"
              tabIndex={-1}
              data-testid="cursor-aim-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleCursorAim();
              }}
              className={`hidden sm:flex px-2 py-0.5 rounded border text-[11px] items-center gap-1 transition-colors ${
                hud.cursorAimEnabled
                  ? 'border-[#e5b567]/60 bg-[#2c2113] text-[#ffd993]'
                  : 'border-[#c8964a]/25 bg-[#19140e] text-[#9e8c72]'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              <span>{hud.cursorAimEnabled ? ui.cursorAimOn : ui.cursorAimOff} [F]</span>
            </button>
          </div>
        </div>

        {/* Top-Right: Compact Utility Controls + Responsive Music Mini-Player */}
        <div className="pointer-events-auto flex flex-wrap sm:flex-nowrap justify-end max-w-[8.75rem] sm:max-w-none items-center gap-1 sm:gap-1.5 shrink-0">
          <MusicMiniPlayer language={language} variant="hud" />
          <button
            type="button"
            tabIndex={-1}
            data-testid="open-guide-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGuide();
            }}
            aria-label={ui.guideHintButton}
            title={ui.guideHintButton}
            className="px-1.5 py-1.5 sm:px-2.5 sm:py-2 rounded border border-[#e5b567]/55 bg-[#20170e]/90 hover:bg-[#2d2013] text-[#ffd993] text-[10px] sm:text-xs font-mono-tabular flex items-center gap-1 shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>F1</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="reset-camera-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetCamera();
            }}
            aria-label={ui.resetCamera}
            title={`${ui.resetCamera} [C]`}
            className="p-1.5 sm:p-2.5 rounded border border-[#c8964a]/35 bg-[#130f0b]/85 hover:bg-[#241c13] text-[#efe6d5]"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick();
              onRestartFlight();
            }}
            aria-label={ui.restartFlight}
            title={`${ui.restartFlight} [R]`}
            className="p-1.5 sm:p-2.5 rounded border border-[#c8964a]/35 bg-[#130f0b]/85 hover:bg-[#241c13] text-[#efe6d5]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? ui.exitFullscreen : ui.fullscreen}
            className="p-1.5 sm:p-2.5 rounded border border-[#c8964a]/35 bg-[#130f0b]/85 hover:bg-[#241c13] text-[#efe6d5]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              soundEngine.playUiClick();
              onTogglePause();
            }}
            aria-label={ui.paused}
            className="p-1.5 sm:p-2.5 rounded border border-[#c8964a]/35 bg-[#130f0b]/85 hover:bg-[#241c13] text-[#efe6d5]"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Upper-Sky Notices (docked cleanly under top-left cluster on desktop — never occludes Set's face or 3D glider) */}
      <div className="mt-1 sm:mt-2 mb-auto flex flex-col items-center sm:items-start gap-1.5">
        {hud.bossTelegraph?.active && !hud.bossBreathingText && (
          <div
            data-testid="set-telegraph-banner"
            className="w-60 sm:w-80 rounded border border-[#e59c48]/65 bg-[#1a1109]/90 px-3 py-1.5 space-y-1"
          >
            <div className="flex items-center justify-between text-[10.5px] sm:text-[11px] font-mono-tabular uppercase tracking-wide text-[#ffd694]">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-sm font-bold text-[#ff9f4d]">
                  {hud.bossTelegraph.direction === 'arm_left'
                    ? '↰'
                    : hud.bossTelegraph.direction === 'arm_right'
                      ? '↱'
                      : hud.bossTelegraph.direction === 'spears'
                        ? '✦'
                        : hud.bossTelegraph.direction === 'top_down'
                          ? '↓'
                          : hud.bossTelegraph.direction === 'bottom_up'
                            ? '↑'
                            : hud.bossTelegraph.direction === 'radial_ring'
                              ? '◎'
                              : '→'}
                </span>
                <span>{hud.bossTelegraph.label}</span>
              </span>
              {typeof hud.bossTelegraph.bearingDeg === 'number' && (
                <Navigation
                  className="w-3.5 h-3.5 text-[#ffd993]"
                  style={{ transform: `rotate(${hud.bossTelegraph.bearingDeg}deg)` }}
                />
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#2e1e11] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#f09b42] to-[#ff4d2e] transition-all duration-100"
                style={{ width: `${Math.round(Math.max(4, Math.min(100, hud.bossTelegraph.progress * 100)))}%` }}
              />
            </div>
          </div>
        )}

        {hud.bossFailureReason && (
          <div
            data-testid="set-failure-reason"
            className="px-4 py-1.5 rounded border border-[#ff7a52]/75 bg-[#26110b]/94 text-xs sm:text-sm font-medium text-[#ffc0ab] text-center"
          >
            {hud.bossFailureReason}
          </div>
        )}

        {hud.bossBreathingText && (
          <div className="px-5 py-2 rounded border border-[#d9a654]/50 bg-[#14100b]/92 text-xs sm:text-sm text-[#f7ebd4] text-center">
            {hud.bossBreathingText}
          </div>
        )}

        {hud.checkpointFlash && (
          <div className="px-4 py-1.5 rounded border border-[#e09d48]/50 bg-[#1a130c]/90 text-xs sm:text-sm text-[#ffdba3]">
            {hud.checkpointFlash}
          </div>
        )}

        {hud.nearAnomaly && (
          <div className="px-4 py-1.5 rounded border border-[#8e857a]/55 bg-[#131110]/88 text-xs text-[#e6dfd3]">
            {isRu ? 'Вертикальная тень над гробницей — пройдите сквозь неё' : 'Vertical shadow above the tomb — fly through it'}
          </div>
        )}
      </div>

      {/* Lower-Sky Actions (Phase 3 Steadiness / Horus Wing Sign / Advance CTA) */}
      <div className="mt-auto mb-2 flex flex-col items-center gap-2">
        {hud.bossSilenceWindow && !hud.canAdvanceScene && (
          <div className="flex flex-col items-center gap-2">
            {!hud.bossHorusPromptReady ? (
              <div
                data-testid="set-steadiness-meter"
                className={`w-64 sm:w-80 px-4 py-2 rounded border text-xs space-y-1.5 ${
                  hud.bossSteadinessOk === false
                    ? 'border-[#ff6a45]/80 bg-[#26110c]/94 text-[#ffb8a3]'
                    : 'border-[#7ec4ff]/55 bg-[#0f161f]/90 text-[#e3f2ff]'
                }`}
              >
                <div className="flex items-center justify-between font-mono-tabular">
                  <span>
                    {hud.bossSteadinessOk === false
                      ? isRu
                        ? 'Резкое движение!'
                        : 'Control jerk detected!'
                      : isRu
                        ? 'Ровность рулей (±12°)'
                        : 'Rudder Steadiness (±12°)'}
                  </span>
                  <span>
                    {(hud.bossSteadinessSec ?? 0).toFixed(1)} / {SET_PHASE3_EARNED_CALM_SEC.toFixed(1)}s · {hud.bossRollDeg ?? 0}°/{hud.bossPitchDeg ?? 0}°
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#1a2533] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.bossSteadinessOk === false ? 'bg-[#ff5e3a]' : 'bg-[#8ad1ff]'
                    }`}
                    style={{ width: `${Math.min(100, Math.round(((hud.bossSteadinessSec ?? 0) / SET_PHASE3_EARNED_CALM_SEC) * 100))}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                data-testid="horus-wing-sign-btn"
                aria-label={isRu ? 'Принять знак Гора [E]' : 'Accept Horus wing sign [E]'}
                onClick={() => {
                  soundEngine.playCheckpoint();
                  onAcceptHorusSign?.();
                }}
                className="pointer-events-auto w-12 h-12 rounded-md border-2 border-[#ffe6a8]/90 bg-[#140e07]/45 hover:bg-[#c8964a]/35 text-[#fff0c4] font-mono-tabular font-semibold text-lg flex items-center justify-center shadow-[0_0_24px_rgba(255,218,130,0.45)] animate-pulse transition-colors"
              >
                E
              </button>
            )}
          </div>
        )}

        {hud.canAdvanceScene && nextSceneId && (
          <div className="pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                soundEngine.playCheckpoint();
                onNextChapter(nextSceneId);
              }}
              className="px-6 py-3 rounded font-semibold text-sm sm:text-base bg-[#c8964a] hover:bg-[#dfb062] text-[#120e0a] shadow-xl flex items-center gap-2"
            >
              <span>{ui.proceedChapter}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Row: Verbatim Dialogue Subtitle & Optional Mobile Touch Controls */}
      <div className="flex items-end justify-between gap-4">
        {showTouchControls ? (
          <div
            ref={padRef}
            onPointerDown={handlePadMove}
            onPointerMove={handlePadMove}
            onPointerUp={handlePadReset}
            onPointerCancel={handlePadReset}
            className="pointer-events-auto w-28 h-28 rounded-full border border-[#c8964a]/45 bg-[#14100b]/80 relative flex items-center justify-center touch-none"
          >
            <div
              style={{ transform: `translate(${stickOffset.x}px, ${stickOffset.y}px)` }}
              className="w-11 h-11 rounded-full bg-[#c8964a]/85 border border-[#ffe4b5]"
            />
          </div>
        ) : (
          <div />
        )}

        {hud.activeDialogue ? (
          hud.sceneId === '1_7' ? (
            <p
              data-testid="boss-storm-subtitle"
              className="mx-auto max-w-2xl text-center text-sm sm:text-lg text-[#f7ebd4] leading-relaxed font-normal px-3 pb-1"
              style={{
                textShadow: '0 2px 12px rgba(0, 0, 0, 0.96), 0 0 24px rgba(0, 0, 0, 0.82)',
              }}
            >
              {hud.activeDialogue.text}
            </p>
          ) : (
            <div className="mx-auto max-w-2xl rounded bg-[#120e0a]/62 px-5 py-2.5 text-center space-y-0.5">
              <div className="font-display text-xs tracking-wider text-[#e2b05e]">
                {hud.activeDialogue.speaker}
                {hud.activeDialogue.stage ? (
                  <span className="italic font-sans text-[#b8a282] mx-1.5">
                    ({hud.activeDialogue.stage})
                  </span>
                ) : null}
              </div>
              <p
                className="text-sm sm:text-base text-[#f7ebd4] leading-snug"
                style={{ textShadow: '0 1px 8px rgba(0,0,0,0.85)' }}
              >
                {hud.activeDialogue.text}
              </p>
            </div>
          )
        ) : (
          <div className="mx-auto hidden sm:block px-3 py-0.5 rounded bg-[#120e0a]/42 text-[10.5px] font-mono-tabular text-[#eadbc2]/85">
            {ui.controlHint}
          </div>
        )}

        {showTouchControls ? (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTouchInput(0, 0, true);
            }}
            className="pointer-events-auto w-20 h-20 rounded-full border border-[#c8964a]/60 bg-[#c8964a]/85 active:bg-[#e5b567] text-[#120e0a] font-semibold text-xs"
          >
            {isRu ? 'ПОРЫВ' : 'SURGE'}
          </button>
        ) : (
          <div />
        )}
      </div>

      {/* Pause Modal Overlay */}
      {isPaused && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#090705]/80 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#c8964a]/40 bg-[#16120d] p-6 space-y-4">
            {confirmChapterSelect ? (
              <>
                <h2 className="font-display text-xl text-[#f7ebd4] text-center">
                  {ui.confirmChapterLeaveTitle}
                </h2>
                <p className="text-sm text-[#d9c7a8] text-center leading-relaxed">
                  {ui.confirmChapterLeaveBody}
                </p>
                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="confirm-chapter-select-btn"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setConfirmChapterSelect(false);
                      onOpenChapterSelect();
                    }}
                    className="w-full py-2.5 px-4 rounded bg-[#c8964a] hover:bg-[#dfb062] text-[#120e0a] font-semibold text-sm"
                  >
                    {ui.confirmProceed}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setConfirmChapterSelect(false);
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/35 bg-[#1e1812] hover:bg-[#2a2118] text-[#efe6d5] text-sm"
                  >
                    {ui.cancel}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="font-display text-2xl text-[#f7ebd4] text-center">{ui.paused}</h2>
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onTogglePause();
                    }}
                    className="w-full py-2.5 px-4 rounded bg-[#c8964a] hover:bg-[#dfb062] text-[#120e0a] font-semibold text-sm"
                  >
                    {ui.resume}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onRestartFlight();
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/35 bg-[#1e1812] hover:bg-[#2a2118] text-[#efe6d5] text-sm"
                  >
                    {ui.restartFlight} [R]
                  </button>
                  <button
                    type="button"
                    data-testid="pause-guide-btn"
                    onClick={onOpenGuide}
                    className="w-full py-2.5 px-4 rounded border border-[#e5b567]/50 bg-[#241b11] hover:bg-[#322517] text-[#ffe1a6] text-sm font-medium flex items-center justify-center gap-2"
                  >
                    <HelpCircle className="w-4 h-4" />
                    <span>{ui.guideHintButton}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="pause-chapter-select-btn"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setConfirmChapterSelect(true);
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/35 bg-[#1e1812] hover:bg-[#2a2118] text-[#efe6d5] text-sm"
                  >
                    {ui.chapterSelect}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onOpenShelf();
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/35 bg-[#1e1812] hover:bg-[#2a2118] text-[#efe6d5] text-sm"
                  >
                    {ui.shelfCatalog}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onOpenSettings();
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/35 bg-[#1e1812] hover:bg-[#2a2118] text-[#efe6d5] text-sm"
                  >
                    {ui.settings}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      onReturnToMenu();
                    }}
                    className="w-full py-2.5 px-4 rounded border border-[#c8964a]/25 bg-[#120e0a] hover:bg-[#221a12] text-[#ccb796] text-sm"
                  >
                    {ui.returnToMenu}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
