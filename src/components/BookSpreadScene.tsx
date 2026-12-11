import React, { useState } from 'react';
import { Check, ChevronRight, Eye, HelpCircle, Maximize2, Minimize2, Pause } from 'lucide-react';
import { getUiStrings, isRtlLanguage } from '../i18n/translations';
import {
  CHAPTER_1_1_GRAPHICS,
  CHAPTER_1_1_LINES,
  CHAPTER_1_2_GRAPHICS,
  CHAPTER_1_2_LINES,
  localizeSpeaker,
  localizeStageDirection,
  pickDialogueText,
} from '../story/part1';
import { ChapterProgressFlags, LanguageCode, SceneId } from '../types/game';
import { soundEngine } from '../audio/soundEngine';
import { ArchivalIllustration } from './ArchivalGraphics';
import { MusicMiniPlayer } from './MusicMiniPlayer';

interface BookSpreadSceneProps {
  sceneId: '1_1' | '1_2';
  language: LanguageCode;
  flags: ChapterProgressFlags;
  canAdvance: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
  onAdvanceLine: (sceneId: '1_1' | '1_2', nextCount: number) => void;
  onViewGraphic: (sceneId: '1_1' | '1_2', graphicId: string) => void;
  onVerifyNode: (node: 'wing' | 'weight' | 'fin') => void;
  onNextChapter: (targetId: SceneId) => void;
}

export const BookSpreadScene: React.FC<BookSpreadSceneProps> = ({
  sceneId,
  language,
  flags,
  canAdvance,
  isFullscreen,
  onToggleFullscreen,
  onOpenGuide,
  onOpenMenu,
  onAdvanceLine,
  onViewGraphic,
  onVerifyNode,
  onNextChapter,
}) => {
  const ui = getUiStrings(language);
  const isRu = language === 'ru';
  const rtl = isRtlLanguage(language);

  const lines = sceneId === '1_1' ? CHAPTER_1_1_LINES : CHAPTER_1_2_LINES;
  const graphics = sceneId === '1_1' ? CHAPTER_1_1_GRAPHICS : CHAPTER_1_2_GRAPHICS;
  const playedCount = sceneId === '1_1' ? flags.linesPlayed1_1 : flags.linesPlayed1_2;
  const viewedGraphics = sceneId === '1_1' ? flags.graphicsViewed1_1 : flags.graphicsViewed1_2;

  const [selectedGraphicIdx, setSelectedGraphicIdx] = useState(0);
  const [highlightedNode, setHighlightedNode] = useState<'wing' | 'weight' | 'fin' | null>(null);
  const [showCanonical, setShowCanonical] = useState(false);
  const [lanternPos, setLanternPos] = useState<{ x: number; y: number }>({ x: 50, y: 45 });
  const [scaleDraft, setScaleDraft] = useState(0);

  const activeGraphic = graphics[selectedGraphicIdx] ?? graphics[0];
  const visibleLinesCount = Math.max(1, playedCount);
  const allLinesPlayed = playedCount >= lines.length;
  const allGraphicsViewed = viewedGraphics.length >= graphics.length;

  const handleSelectGraphic = (idx: number) => {
    soundEngine.playUiClick();
    setSelectedGraphicIdx(idx);
    const g = graphics[idx];
    if (g) onViewGraphic(sceneId, g.id);
  };

  const handleRevealNextLine = () => {
    soundEngine.playUiClick();
    if (playedCount < lines.length) {
      const next = playedCount === 0 ? 2 : Math.min(lines.length, playedCount + 1);
      onAdvanceLine(sceneId, next);
      // Automatically mark currently shown graphic as viewed when reading
      if (activeGraphic && !viewedGraphics.includes(activeGraphic.id)) {
        onViewGraphic(sceneId, activeGraphic.id);
      }
    }
  };

  const handleProceed = () => {
    if (!canAdvance) return;
    soundEngine.playCheckpoint();
    onNextChapter(sceneId === '1_1' ? '1_2' : '1_3');
  };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-20 flex flex-col bg-[#0f0c09]/92 text-[#efe6d5] p-3 sm:p-6 overflow-hidden"
    >
      {/* Top Bar (Quiet, world-matched, Fullscreen + Menu) */}
      <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#c8964a]/25 shrink-0">
        <div className="min-w-0">
          <div className="text-xs tracking-widest uppercase text-[#c8964a] font-mono-tabular">
            {isRu ? 'ЧАСТЬ 1 · ЕГИПЕТ · ПТИЦА ИЗ САККАРЫ' : 'PART 1 · EGYPT · THE SAQQARA BIRD'}
          </div>
          <h1 className="font-display text-lg sm:text-2xl text-[#f7ebd4] truncate">
            {sceneId === '1_1'
              ? isRu
                ? 'Глава 1 · Раскопки'
                : 'Chapter 1 · Excavation'
              : isRu
                ? 'Глава 2 · Исследование и создание'
                : 'Chapter 2 · Study & Construction'}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <MusicMiniPlayer language={language} variant="book" />
          {language !== 'ru' && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setShowCanonical((v) => !v);
              }}
              className="px-3 py-2 text-xs rounded border border-[#c8964a]/35 bg-[#1b1610] hover:bg-[#2a2117] text-[#e5cfa9] transition-colors whitespace-nowrap"
            >
              {showCanonical ? 'RU ✓' : 'RU'}
            </button>
          )}
          <button
            type="button"
            data-testid="open-guide-btn"
            onClick={onOpenGuide}
            aria-label={ui.guideHintButton}
            title={ui.guideHintButton}
            className="px-2.5 py-2 text-xs font-mono-tabular rounded border border-[#c8964a]/45 bg-[#1b1610] hover:bg-[#2a2117] text-[#ffd993] flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4" />
            <span>F1</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? ui.exitFullscreen : ui.fullscreen}
            className="p-2.5 rounded border border-[#c8964a]/35 bg-[#1b1610] hover:bg-[#2a2117] text-[#efe6d5] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onOpenMenu();
            }}
            aria-label={ui.paused}
            className="px-3 py-2 text-xs font-medium rounded border border-[#c8964a]/35 bg-[#1b1610] hover:bg-[#2a2117] text-[#efe6d5] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{ui.returnToMenu}</span>
          </button>
        </div>
      </div>

      {/* Two-Page Book Spread */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 py-4 max-w-6xl w-full mx-auto">
        {/* Left Page: Chronicle Dialogue */}
        <section className="flex flex-col min-h-0 rounded-lg border border-[#c8964a]/30 bg-[#17120d] p-4 sm:p-6">
          <div className="text-xs text-[#b89f78] pb-3 mb-3 border-b border-[#c8964a]/20">
            {sceneId === '1_1'
              ? isRu
                ? 'Двор гробничной мастерской, конец дня. Ветер тянет пыль с плато, над ящиками с находками качается керосиновый фонарь.'
                : 'Courtyard of the tomb workshop, end of day. Wind draws dust from the plateau; a kerosene lantern sways above the crates.'
              : isRu
                ? 'Токарная мастерская при экспедиции, ночь. По столам разложены: сикомора, бронзовый пинцет, свеча, склянка воска.'
                : 'Expedition turning workshop, night. Laid across the tables: sycamore wood, bronze tweezers, a candle, and a vial of wax.'}
          </div>

          <div className="flex-1 overflow-y-auto scroll-parchment space-y-3.5 pr-2">
            {lines.slice(0, visibleLinesCount).map((entry) => (
              <div key={entry.id} className="leading-relaxed text-sm sm:text-base">
                {entry.isStageOnly ? (
                  <p className="italic text-[#cdb896]">{pickDialogueText(entry, language)}</p>
                ) : (
                  <div>
                    <span className="font-display text-xs sm:text-sm tracking-wide text-[#e2b05e]">
                      {localizeSpeaker(entry.speaker, language)}
                    </span>
                    {entry.stageDirection && (
                      <span className="italic text-xs sm:text-sm text-[#9e8969] mx-1.5">
                        ({localizeStageDirection(entry.stageDirection, language)})
                      </span>
                    )}
                    <span className="text-[#f5ebd9]">: {pickDialogueText(entry, language)}</span>
                  </div>
                )}
                {showCanonical && language !== 'ru' && (
                  <p className="text-xs text-[#9e8a6b] mt-0.5 italic">{entry.canonicalRu}</p>
                )}
              </div>
            ))}
          </div>

          <div className="pt-4 mt-3 border-t border-[#c8964a]/20 flex items-center justify-between gap-3">
            <span className="text-xs font-mono-tabular text-[#a99374]">
              {Math.min(visibleLinesCount, lines.length)} / {lines.length}
            </span>
            {!allLinesPlayed && (
              <button
                type="button"
                onClick={handleRevealNextLine}
                className="px-4 py-2.5 text-sm font-semibold rounded bg-[#c8964a] hover:bg-[#d9a85c] text-[#120e0a] transition-colors flex items-center gap-1.5"
              >
                <span>{ui.next}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>

        {/* Right Page: Archival Graphics + Chapter 1_2 Node Verification */}
        <section className="flex flex-col min-h-0 rounded-lg border border-[#c8964a]/30 bg-[#17120d] p-4 sm:p-6 overflow-y-auto scroll-parchment">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {graphics.map((g, idx) => {
              const seen = viewedGraphics.includes(g.id);
              const active = idx === selectedGraphicIdx;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSelectGraphic(idx)}
                  className={`px-3 py-1.5 text-xs rounded border transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'border-[#e5b567] bg-[#2c2217] text-[#fff1d6]'
                      : 'border-[#c8964a]/25 bg-[#120e0a] text-[#bda684] hover:text-[#f5ebd9]'
                  }`}
                >
                  {seen ? <Check className="w-3.5 h-3.5 text-[#7ec47a]" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>
                    {isRu ? `Иллюстрация ${idx + 1}` : `Plate ${idx + 1}`}
                  </span>
                </button>
              );
            })}
          </div>

          {activeGraphic && (
            <div className="space-y-2.5">
              <div
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                  const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                  if (sceneId === '1_1') {
                    setLanternPos({ x, y });
                  } else {
                    setScaleDraft(((x - 50) / 50) * 6.5);
                  }
                }}
                onPointerLeave={() => {
                  setLanternPos({ x: 50, y: 45 });
                  setScaleDraft(0);
                }}
                className="relative rounded overflow-hidden"
              >
                <ArchivalIllustration
                  graphicId={activeGraphic.id}
                  language={language}
                  highlightedNode={sceneId === '1_2' ? highlightedNode : null}
                />
                {sceneId === '1_1' && (
                  <div
                    aria-hidden="true"
                    data-testid="excavation-lantern-beam"
                    className="pointer-events-none absolute inset-0 transition-opacity duration-150"
                    style={{
                      background: `radial-gradient(circle 145px at ${lanternPos.x}% ${lanternPos.y}%, rgba(255, 218, 140, 0.2), rgba(226, 154, 64, 0.06) 44%, rgba(14, 10, 6, 0.5) 75%)`,
                    }}
                  />
                )}
                {sceneId === '1_2' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at 82% 18%, rgba(255, 198, 108, 0.14), rgba(10, 8, 6, 0.28) 70%)',
                    }}
                  />
                )}
              </div>
              <div>
                <h2 className="font-display text-sm sm:text-base text-[#f0d8af]">
                  {isRu ? activeGraphic.titleRu : activeGraphic.titleEn}
                </h2>
                <p className="text-xs sm:text-sm text-[#bfa886] mt-0.5">
                  {isRu ? activeGraphic.captionRu : activeGraphic.captionEn}
                </p>
              </div>
            </div>
          )}

          {/* Mandatory 3-Node Verification Mechanic in Chapter 1_2 + Candle-Draft Balance Scale */}
          {sceneId === '1_2' && (() => {
            const vCount =
              (flags.verifiedNodes1_2.wing ? 1 : 0) +
              (flags.verifiedNodes1_2.weight ? 1 : 0) +
              (flags.verifiedNodes1_2.fin ? 1 : 0);
            const baseTilt = vCount === 3 ? 0 : (3 - vCount) * 4.2 * (flags.verifiedNodes1_2.wing ? -0.6 : 1);
            const beamDeg = baseTilt + scaleDraft * (vCount === 3 ? 0.22 : 0.75);
            return (
              <div className="mt-4 pt-4 border-t border-[#c8964a]/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs uppercase tracking-wider text-[#e2b05e] font-medium">
                    {ui.verifyNodesTitle}
                  </div>
                  <div
                    data-testid="workshop-balance-scale"
                    title={isRu ? 'Весы равновесия (реагируют на порыв свечи)' : 'Balance scale (sensitive to candle draft)'}
                    className="flex items-center gap-2 text-[10.5px] font-mono-tabular text-[#cdb896]"
                  >
                    <svg width="58" height="20" viewBox="0 0 58 20" className="overflow-visible">
                      <line x1="29" y1="18" x2="29" y2="6" stroke="#c8964a" strokeWidth="1.4" />
                      <line x1="22" y1="18" x2="36" y2="18" stroke="#c8964a" strokeWidth="1.4" />
                      <g
                        style={{
                          transform: `rotate(${beamDeg.toFixed(1)}deg)`,
                          transformOrigin: '29px 6px',
                          transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      >
                        <line x1="8" y1="6" x2="50" y2="6" stroke={vCount === 3 ? '#9de096' : '#f0c77c'} strokeWidth="1.6" />
                        <circle cx="8" cy="11" r="2.6" fill={vCount === 3 ? '#9de096' : '#c8964a'} />
                        <circle cx="50" cy="11" r="2.6" fill={vCount === 3 ? '#9de096' : '#c8964a'} />
                      </g>
                    </svg>
                    <span>{vCount === 3 ? (isRu ? 'РОВНО' : 'BALANCED') : `${beamDeg > 0 ? '+' : ''}${beamDeg.toFixed(1)}°`}</span>
                  </div>
                </div>
              {(
                [
                  { key: 'wing', label: ui.nodeWing },
                  { key: 'weight', label: ui.nodeWeight },
                  { key: 'fin', label: ui.nodeFin },
                ] as const
              ).map((item) => {
                const verified = flags.verifiedNodes1_2[item.key];
                return (
                  <div
                    key={item.key}
                    onMouseEnter={() => setHighlightedNode(item.key)}
                    onMouseLeave={() => setHighlightedNode(null)}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded border border-[#c8964a]/25 bg-[#120e0a]"
                  >
                    <span className="text-xs sm:text-sm text-[#eadbc2]">{item.label}</span>
                    <button
                      type="button"
                      disabled={verified}
                      onClick={() => {
                        soundEngine.playWoodFlutter();
                        setHighlightedNode(item.key);
                        onVerifyNode(item.key);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded whitespace-nowrap transition-colors ${
                        verified
                          ? 'bg-[#2c4228] text-[#9de096] border border-[#5d8f56]/50 cursor-default'
                          : 'bg-[#c8964a] hover:bg-[#dba95d] text-[#120e0a]'
                      }`}
                    >
                      {verified ? ui.confirmed : ui.confirmNode}
                    </button>
                  </div>
                );
              })}
              </div>
            );
          })()}

          {/* Completion Checklist Status & Next Chapter Action */}
          <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#c8964a]/20">
            <div className="text-xs text-[#9e8969]">
              {!allGraphicsViewed
                ? isRu
                  ? `Осмотрите все иллюстрации (${viewedGraphics.length}/${graphics.length})`
                  : `Inspect all plates (${viewedGraphics.length}/${graphics.length})`
                : !allLinesPlayed
                  ? isRu
                    ? 'Прочтите все реплики сцены'
                    : 'Read all dialogue lines'
                  : canAdvance
                    ? isRu
                      ? 'Условия главы выполнены'
                      : 'Chapter conditions fulfilled'
                    : isRu
                      ? 'Подтвердите все три узла аппарата'
                      : 'Verify all three glider nodes'}
            </div>

            <button
              type="button"
              disabled={!canAdvance}
              onClick={handleProceed}
              className={`px-5 py-2.5 text-sm font-semibold rounded transition-all flex items-center gap-2 whitespace-nowrap ${
                canAdvance
                  ? 'bg-[#c8964a] hover:bg-[#dfb062] text-[#120e0a] shadow-lg shadow-[#c8964a]/20'
                  : 'bg-[#261f17] text-[#6e5e48] border border-[#c8964a]/15 cursor-not-allowed'
              }`}
            >
              <span>{ui.proceedChapter}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
