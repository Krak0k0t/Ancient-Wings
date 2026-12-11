import React, { useMemo, useState } from 'react';
import { BookOpen, Compass, HelpCircle, Maximize2, Minimize2, ShieldAlert, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  buildLiveBossHint,
  CHAPTER_FIELD_GUIDES,
  resolveChapterGuide,
} from '../data/fieldGuide';
import { getUiStrings, isRtlLanguage } from '../i18n/translations';
import { HudFlightState, LanguageCode, SceneId } from '../types/game';

interface FieldGuideModalProps {
  currentSceneId: SceneId | 'menu';
  hud?: HudFlightState;
  inFlight: boolean;
  language: LanguageCode;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

type GuideTab = 'current' | 'chapters' | 'controls';

export const FieldGuideModal: React.FC<FieldGuideModalProps> = ({
  currentSceneId,
  hud,
  inFlight,
  language,
  isFullscreen,
  onToggleFullscreen,
  onClose,
}) => {
  const ui = getUiStrings(language);
  const isRu = language === 'ru';
  const rtl = isRtlLanguage(language);

  const initialTab: GuideTab = 'current';
  const [tab, setTab] = useState<GuideTab>(initialTab);
  const [selectedChapterId, setSelectedChapterId] = useState<SceneId | 'menu'>(
    currentSceneId === 'menu' ? '1_7' : currentSceneId
  );

  const activeEntry = useMemo(
    () => resolveChapterGuide(tab === 'chapters' ? selectedChapterId : currentSceneId),
    [tab, selectedChapterId, currentSceneId]
  );

  const liveBossHint = useMemo(
    () => (inFlight && hud?.sceneId === '1_7' ? buildLiveBossHint(hud, language) : null),
    [inFlight, hud, language]
  );

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      data-testid="field-guide-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090705]/92 p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-lg border border-[#c8964a]/45 bg-[#15110c] text-[#efe6d5] overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-[#c8964a]/25 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <HelpCircle className="w-5 h-5 text-[#e5b567] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-[#c8964a]">
                [F1] · {ui.guideBadgeLabel}
              </div>
              <h2 className="font-display text-lg sm:text-xl text-[#f7ebd4] truncate">
                {ui.guideTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                onToggleFullscreen();
              }}
              aria-label={isFullscreen ? ui.exitFullscreen : ui.fullscreen}
              className="min-w-[44px] min-h-[44px] p-2.5 rounded border border-[#c8964a]/30 bg-[#1d1711] hover:bg-[#2a2118] flex items-center justify-center"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              data-testid="field-guide-close"
              onClick={() => {
                soundEngine.playUiClick();
                onClose();
              }}
              aria-label={ui.close}
              className="min-w-[44px] min-h-[44px] px-3 py-2 rounded border border-[#c8964a]/45 bg-[#241b12] hover:bg-[#33271a] text-xs font-semibold text-[#f7ebd4] flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">{ui.close}</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 px-4 sm:px-6 py-2.5 border-b border-[#c8964a]/20 bg-[#110e0a] shrink-0">
          <button
            type="button"
            data-testid="guide-tab-current"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('current');
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded text-xs sm:text-sm font-medium border transition-colors flex items-center gap-1.5 ${
              tab === 'current'
                ? 'border-[#e5b567] bg-[#2c2217] text-[#fff1d6]'
                : 'border-[#c8964a]/25 bg-[#18130d] text-[#bfa886] hover:text-[#f5ebd9]'
            }`}
          >
            <Compass className="w-4 h-4 text-[#e5b567]" />
            <span>
              {currentSceneId === 'menu'
                ? isRu
                  ? 'Босс Сет (Глава 7) · Памятка'
                  : 'Set Boss (Ch. 7) Guide'
                : isRu
                  ? 'Что делать сейчас'
                  : 'Current Chapter'}
            </span>
          </button>

          <button
            type="button"
            data-testid="guide-tab-chapters"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('chapters');
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded text-xs sm:text-sm font-medium border transition-colors flex items-center gap-1.5 ${
              tab === 'chapters'
                ? 'border-[#e5b567] bg-[#2c2217] text-[#fff1d6]'
                : 'border-[#c8964a]/25 bg-[#18130d] text-[#bfa886] hover:text-[#f5ebd9]'
            }`}
          >
            <BookOpen className="w-4 h-4 text-[#e5b567]" />
            <span>{isRu ? 'Все главы 1.1–1.7' : 'All Chapters 1.1–1.7'}</span>
          </button>

          <button
            type="button"
            data-testid="guide-tab-controls"
            onClick={() => {
              soundEngine.playUiClick();
              setTab('controls');
            }}
            className={`min-h-[40px] px-3.5 py-2 rounded text-xs sm:text-sm font-medium border transition-colors flex items-center gap-1.5 ${
              tab === 'controls'
                ? 'border-[#e5b567] bg-[#2c2217] text-[#fff1d6]'
                : 'border-[#c8964a]/25 bg-[#18130d] text-[#bfa886] hover:text-[#f5ebd9]'
            }`}
          >
            <ShieldAlert className="w-4 h-4 text-[#e5b567]" />
            <span>{isRu ? 'Управление и Лор' : 'Controls & Lore'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scroll-parchment p-4 sm:p-6 space-y-4">
          {tab === 'chapters' && (
            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-[#c8964a]/20">
              {CHAPTER_FIELD_GUIDES.map((entry) => {
                const selected = entry.id === selectedChapterId;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`guide-chapter-btn-${entry.id}`}
                    onClick={() => {
                      soundEngine.playUiClick();
                      setSelectedChapterId(entry.id);
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded border text-xs font-mono-tabular transition-colors ${
                      selected
                        ? 'border-[#e5b567] bg-[#2c2217] text-[#fff1d6]'
                        : 'border-[#c8964a]/25 bg-[#110e0a] text-[#bfa886] hover:text-[#f5ebd9]'
                    }`}
                  >
                    {entry.codeLabel}
                  </button>
                );
              })}
            </div>
          )}

          {(tab === 'current' || tab === 'chapters') && (
            <div className="space-y-4">
              {/* Live Telemetry Banner in Active Flight */}
              {liveBossHint && hud && (
                <div className="rounded-lg border border-[#e5b567]/60 bg-[#251b10] p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular text-[#f4c675]">
                    <span>
                      {isRu
                        ? `СЕЙЧАС В БОЮ · ФАЗА ${hud.bossPhase}/3 · ВОЛНА ${hud.bossWaveIndex ?? 1}/${hud.bossWaveTotal ?? 1}`
                        : `LIVE STATUS · PHASE ${hud.bossPhase}/3 · WAVE ${hud.bossWaveIndex ?? 1}/${hud.bossWaveTotal ?? 1}`}
                    </span>
                    <span>
                      {ui.altLabel}: {hud.altitude}m · {ui.speedLabel}: {hud.speed}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-medium text-[#fff1d6] leading-relaxed">
                    {liveBossHint}
                  </p>
                </div>
              )}

              {/* Primary Chapter Card */}
              <div className="rounded-lg border border-[#c8964a]/35 bg-[#1b150e] p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="font-display text-lg sm:text-xl text-[#f7ebd4]">
                    {isRu ? activeEntry.titleRu : activeEntry.titleEn}
                  </h3>
                  <p className="text-sm text-[#e7c589] mt-1">
                    {isRu ? activeEntry.goalRu : activeEntry.goalEn}
                  </p>
                </div>

                <ol className="space-y-2.5 text-sm text-[#f0e5d1] leading-relaxed">
                  {(isRu ? activeEntry.stepsRu : activeEntry.stepsEn).map((step, idx) => (
                    <li
                      key={idx}
                      className="flex gap-3 rounded border border-[#c8964a]/20 bg-[#120e0a] p-3"
                    >
                      <span className="font-mono-tabular text-xs font-bold text-[#e5b567] pt-0.5 shrink-0">
                        0{idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="pt-2 border-t border-[#c8964a]/20 text-xs sm:text-sm italic text-[#bfa886] leading-relaxed">
                  <span className="not-italic font-semibold text-[#d9a654]">
                    {isRu ? 'Заметка хроники: ' : 'Chronicle note: '}
                  </span>
                  {isRu ? activeEntry.loreRu : activeEntry.loreEn}
                </div>
              </div>

            </div>
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-[#c8964a]/35 bg-[#1b150e] p-4 space-y-3">
                <h3 className="font-display text-base sm:text-lg text-[#f7ebd4]">
                  {isRu ? 'Как управлять планёром' : 'Glider Flight Controls'}
                </h3>
                <ul className="space-y-2 text-xs sm:text-sm text-[#e8d9be] leading-relaxed">
                  <li>
                    <strong className="text-[#e5b567]">[F]</strong> —{' '}
                    {isRu
                      ? 'Вкл/выкл наведение курсором мыши (ведёт нос планёра за прицелом).'
                      : 'Toggle Cursor Aim steering (guides nose smoothly toward reticle).'}
                  </li>
                  <li>
                    <strong className="text-[#e5b567]">WASD / Стрелки</strong> —{' '}
                    {isRu
                      ? 'Ручной тангаж вверх/вниз и поворот вертикального плавника-руля.'
                      : 'Manual pitch climb/dive and vertical tail-fin rudder turn.'}
                  </li>
                  <li>
                    <strong className="text-[#e5b567]">ПКМ / Пробел</strong> —{' '}
                    {isRu
                      ? 'Порыв крыла (резкий набор высоты и скорости). НЕ жмите в Фазе III Сета!'
                      : 'Wing Surge (sudden lift & speed boost). DO NOT press in Set Phase III!'}
                  </li>
                  <li>
                    <strong className="text-[#e5b567]">ЛКМ / Колесо / C</strong> —{' '}
                    {isRu
                      ? 'Орбита камеры, зум и возврат камеры за хвост планёра.'
                      : 'Orbit camera, zoom, and reset camera behind the tail.'}
                  </li>
                  <li>
                    <strong className="text-[#e5b567]">F1 / P / R</strong> —{' '}
                    {isRu
                      ? 'F1: Эта подсказка (везде) · P: Пауза · R: Перезапуск полёта с начала главы.'
                      : 'F1: This Field Guide (everywhere) · P: Pause · R: Restart current flight.'}
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-[#c8964a]/35 bg-[#1b150e] p-4 space-y-3">
                <h3 className="font-display text-base sm:text-lg text-[#f7ebd4]">
                  {isRu ? 'Исторический прототип и миф' : 'Historical Prototype & Myth'}
                </h3>
                <p className="text-xs sm:text-sm text-[#e8d9be] leading-relaxed">
                  {isRu
                    ? 'Птица из Саккары — реальный артефакт из гробницы Пади-Имене (экспонат Каирского музея, ~200 г. до н. э.). Деревянная модель размахом 18 см лишена лап, имеет аэродинамический профиль крыла с положительной подъёмной силой и вертикальный стабилизатор вместо птичьего горизонтального веера перьев.'
                    : 'The Saqqara Bird is a real sycamore wood artifact excavated in 1898 from Pa-di-Imen’s tomb (Cairo Museum, c. 200 BC). With an 18 cm cambered wingspan, zero feet, and a vertical tail stabilizer, it behaves like a hand-launched glider rather than a bird statue.'}
                </p>
                <p className="text-xs sm:text-sm text-[#cbb694] leading-relaxed">
                  {isRu
                    ? 'В хронике «Древние крылья» испытательный полёт Мансура прорезает границу между рассветным Нилом, ночным Дуатом, живым Мемфисом и бурей Сета — оставляя на полке мастерской первое из десяти показаний Свидетелей.'
                    : 'In Ancient Wings, Mansur’s dawn test flight pierces the seam between Saqqara, nocturnal Duat, living Memphis, and Set’s sandstorm — unlocking Slot 1 of the ten-era workshop catalog.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#c8964a]/20 bg-[#110e0a] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-[#9e8969] font-mono-tabular">
            {isRu ? 'Esc или F1 — закрыть подсказку' : 'Press Esc or F1 to close'}
          </span>
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onClose();
            }}
            className="min-h-[40px] px-4 py-2 rounded bg-[#c8964a] hover:bg-[#dfb062] text-[#120e0a] text-xs sm:text-sm font-semibold"
          >
            {inFlight ? ui.resume : ui.close}
          </button>
        </div>
      </div>
    </div>
  );
};
