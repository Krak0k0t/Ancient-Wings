import React from 'react';
import { LanguageCode, SceneId } from '../types/game';

interface ChapterTransitionOverlayProps {
  targetSceneId: SceneId;
  language: LanguageCode;
  progress: number; // 0..1 across the 8-12s live 3D camera transition
}

interface TransitionCopy {
  titleRu: string;
  titleEn: string;
  epigraphRu: string;
  epigraphEn: string;
}

const TRANSITION_MICROBLOCKS: Partial<Record<SceneId, TransitionCopy>> = {
  '1_2': {
    titleRu: 'Глава 2 · Исследование и создание',
    titleEn: 'Chapter 2 · Study & Construction',
    epigraphRu: 'Настоящих нет. Настоящее прошло, осталось чучело.',
    epigraphEn: 'There are no real ones left. The real thing passed away; only the husk remains.',
  },
  '1_3': {
    titleRu: 'Глава 3 · Испытания',
    titleEn: 'Chapter 3 · Trials',
    epigraphRu: 'Ветер был северный. Пойдёшь против него.',
    epigraphEn: 'The wind was from the north. You will fly against it.',
  },
  '1_4': {
    titleRu: 'Глава 4 · Геймплей: Полёты над Нилом',
    titleEn: 'Chapter 4 · Flights Over the Nile',
    epigraphRu: 'Небо помнит каждого, кто держал крыло.',
    epigraphEn: 'The sky remembers everyone who held a wing.',
  },
};

export const ChapterTransitionOverlay: React.FC<ChapterTransitionOverlayProps> = ({
  targetSceneId,
  language,
  progress,
}) => {
  const isRu = language === 'ru';
  const copy = TRANSITION_MICROBLOCKS[targetSceneId];
  if (!copy) return null;

  // Gentle fade-in and fade-out over the continuous live 3D canvas (never opaque black!)
  const clamped = Math.max(0, Math.min(1, progress));
  const textOpacity =
    clamped < 0.14
      ? clamped / 0.14
      : clamped > 0.86
        ? (1 - clamped) / 0.14
        : 1;

  return (
    <div
      data-testid="chapter-transition-overlay"
      style={{ opacity: Math.max(0, Math.min(1, textOpacity)) }}
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-10 transition-opacity duration-200"
    >
      {/* Top Frame Thin Editorial Title */}
      <div className="pt-1 border-b border-[#d9a654]/30 pb-2.5 max-w-xl">
        <div className="text-[11px] font-mono-tabular uppercase tracking-[0.2em] text-[#d9a654]">
          {isRu ? 'ЧАСТЬ 1 · ЕГИПЕТ' : 'PART 1 · EGYPT'}
        </div>
        <h2 className="font-display text-lg sm:text-2xl text-[#f7ebd4] mt-0.5 drop-shadow">
          {isRu ? copy.titleRu : copy.titleEn}
        </h2>
      </div>

      {/* Centered Epigraph Without Attribution Over Live 3D Atmosphere */}
      <div className="my-auto mx-auto max-w-2xl text-center px-4">
        <div className="inline-block rounded bg-[#100d09]/68 border border-[#c8964a]/25 px-6 py-4">
          <p className="font-display text-base sm:text-xl text-[#f5ebd9] tracking-wide leading-relaxed">
            {isRu ? copy.epigraphRu : copy.epigraphEn}
          </p>
        </div>
      </div>

      {/* Subtle Bottom Linear Hairline */}
      <div className="w-full max-w-md mx-auto">
        <div className="h-[2px] w-full bg-[#241c13]/70 overflow-hidden">
          <div
            className="h-full bg-[#c8964a]"
            style={{ width: `${Math.round(clamped * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
};
