import { HudFlightState, LanguageCode, SceneId } from '../types/game';

export interface ChapterGuideEntry {
  id: 'menu' | SceneId;
  codeLabel: string;
  titleRu: string;
  titleEn: string;
  goalRu: string;
  goalEn: string;
  stepsRu: string[];
  stepsEn: string[];
  loreRu: string;
  loreEn: string;
}

export const CHAPTER_FIELD_GUIDES: ChapterGuideEntry[] = [
  {
    id: '1_1',
    codeLabel: '1.1',
    titleRu: 'Глава 1 · Раскопки во дворе Саккары',
    titleEn: 'Chapter 1 · Saqqara Courtyard Excavation',
    goalRu: 'Прочтите все реплики и осмотрите 3 архивные иллюстрации.',
    goalEn: 'Read every chronicle line and inspect all 3 archival plates.',
    stepsRu: [
      'Нажимайте «Дальше» под текстом на левой странице, чтобы раскрыть все 9 реплик.',
      'Переключите все 3 кнопки «Иллюстрация 1–3» на правой странице, чтобы изучить модель сокола и скол.',
      'Когда кнопка «Следующая глава» загорится золотом — нажмите её.',
    ],
    stepsEn: [
      'Click "Next" beneath the left page to reveal all 9 dialogue lines.',
      'Select all 3 "Plate 1–3" buttons on the right page to examine the sycamore falcon and split.',
      'Click "Next Chapter" once all conditions are fulfilled.',
    ],
    loreRu:
      'В 1898 году в гробнице Пади-Имене под Саккарой нашли резную фигурку из сикоморы (~III век до н. э.). У неё нет лап, зато под хвостом вырезан вертикальный киль — как у современного планёра.',
    loreEn:
      'Excavated in 1898 from the tomb of Pa-di-Imen near Saqqara (c. 3rd century BC), the sycamore wood falcon has no feet and carries a vertical tail fin unknown on any Egyptian bird.',
  },
  {
    id: '1_2',
    codeLabel: '1.2',
    titleRu: 'Глава 2 · Мастерская и сборка аппарата',
    titleEn: 'Chapter 2 · Workshop & Glider Assembly',
    goalRu: 'Осмотрите 3 схемы, дочитайте 5 реплик и подтвердите 3 узла планёра.',
    goalEn: 'Inspect 3 schematics, read all 5 lines, and verify all 3 glider nodes.',
    stepsRu: [
      'Прочитайте все 5 реплик на левой странице.',
      'Откройте все 3 иллюстрации справа (особенно «Плавник над свечой»).',
      'Внизу правой страницы нажмите «Подтвердить узел» для всех трёх пунктов: Крыло, Вес и Плавник-руль.',
    ],
    stepsEn: [
      'Read all 5 dialogue entries on the left page.',
      'View all 3 archival schematics on the right page.',
      'At the bottom right, click "Verify Node" for Wing Profile, Forward Ballast Weight, and Tail-Fin Rudder.',
    ],
    loreRu:
      'Мансур фиксирует угол вертикального хвостового плавника воском над свечой — простая настройка триммера, позволяющая деревянному крылу держаться против северного ветра.',
    loreEn:
      'Mansur sets the vertical tail-fin angle with heated wax over a candle flame — an early aerodynamic trim mechanism for flying against the north wind.',
  },
  {
    id: '1_3',
    codeLabel: '1.3',
    titleRu: 'Глава 3 · Рассветные испытания над плато',
    titleEn: 'Chapter 3 · Dawn Flight Trials',
    goalRu: 'Взлетите против ветра, облетите оба поста и пройдите вертикальную тень.',
    goalEn: 'Launch into the north wind, pass both border posts, skirt the glare, and enter the anomaly.',
    stepsRu: [
      'Сначала дочитайте предполётный диалог и нажмите «Начать испытательный полёт».',
      'Летите вперёд по золотым вехам (ориентир-компас вверху показывает расстояние и направление).',
      'Избегайте оранжево-медного теплового столба справа — он сбрасывает на чекпоинт.',
      'Последняя цель — чёрная колеблющаяся «вертикальная тень» над гробницей. Пролетите сквозь неё.',
    ],
    stepsEn: [
      'Finish the pre-flight dialogue and click "Launch Trial Flight".',
      'Follow the sighted marker pennants (top HUD compass shows distance and direction).',
      'Skirt around the warm amber sunrise plume on the right flank.',
      'Fly straight through the final hovering black vertical shadow anomaly above the tomb.',
    ],
    loreRu:
      'Сквозная вертикальная тень не отбрасывает следа на песок: она выступает первой трещиной между реальным небом Саккары и слоями древней памяти.',
    loreEn:
      'The vertical shadow casts no silhouette on the limestone plateau — it marks the first threshold between waking Saqqara and the layered sky of myth.',
  },
  {
    id: '1_4',
    codeLabel: '1.4',
    titleRu: 'Глава 4 · Нил и три задачи калибровки',
    titleEn: 'Chapter 4 · Nile Thermals & Calibration',
    goalRu: 'Выполните 3 миссии: потоки, слалом между ладьями и курс против ветра.',
    goalEn: 'Complete 3 missions: Nile thermals, boat slalom, and headwind rudder calibration.',
    stepsRu: [
      'Точки 1–2: входите в тёплые восходящие потоки (+ПОТОК в HUD поднимает высоту сам).',
      'Точки 3–4: пройдите слалом над рекой между парусами фелук.',
      'Точки 5–6: выровняйте курс строго на север против встречного ветра и выйдите к порталу на воде.',
    ],
    stepsEn: [
      'Marks 1–2: ride the shimmering Nile thermals (+THERMAL boosts lift automatically).',
      'Marks 3–4: weave smoothly between the felucca sails along the river.',
      'Marks 5–6: hold steady into the north headwind to reach the Nile water-glass portal.',
    ],
    loreRu:
      'Рыбацкие фелуки на Ниле с треугольными латинскими парусами веками использовали те же тяги северного ветра и речных потоков, что и планёр Мансура.',
    loreEn:
      'Nile feluccas harness the same steady north wind and warm riverbank thermals that keep Mansur’s sycamore wing aloft.',
  },
  {
    id: '1_5',
    codeLabel: '1.5',
    titleRu: 'Глава 5 · Портал Дуата и Звёздный след',
    titleEn: 'Chapter 5 · Duat Portal & Starry Trail',
    goalRu: 'Войдите в водное стекло Нила и пролетите по золотому звёздному следу.',
    goalEn: 'Enter the Nile water-glass portal and follow the golden Starry Trail.',
    stepsRu: [
      'Пройдите сквозь зеркальный портал впереди.',
      'Держитесь вдоль светящейся золотой дуги Звёздного следа: не уходите далеко вбок (|X| > 48м), чтобы не сбиться с трассы.',
      'Пройдите через все 3 звёздных регистра мимо Солнечной ладьи к плотному слою воздуха (Мемфис).',
    ],
    stepsEn: [
      'Glide straight into the water-glass portal ahead.',
      'Follow the luminous golden Starry Trail arc without drifting far sideways.',
      'Pass all 3 star registers beside the Solar Barque to break into dense air over Memphis.',
    ],
    loreRu:
      'Ночное небо Дуата — это не пустота, а карта маршрута Солнечной ладьи Ра, окружённая безмолвными силуэтами звёздных божеств.',
    loreEn:
      'The Duat sky maps the nocturnal voyage of Ra’s Solar Barque, watched over by towering silhouettes of star-crowned deities.',
  },
  {
    id: '1_6',
    codeLabel: '1.6',
    titleRu: 'Глава 6 · Живой Мемфис и стая ибисов',
    titleEn: 'Chapter 6 · Living Memphis & Ibis Flock',
    goalRu: 'Следуйте за белыми ибисами, не трогайте жрецов внизу и уклоняйтесь от стрел.',
    goalEn: 'Follow the white ibis flock, spare the neutral priests, and dodge tethered arrows.',
    stepsRu: [
      'Впереди летит стая белых ибисов — держитесь её курса над храмом Птаха и каналами.',
      'Снизу стоят белые фигуры жрецов — не снижайтесь к ним вплотную.',
      'С берегов летят враждебные стрелы с верёвками: держите среднюю или верхнюю высоту (26–38м) и обходите их сбоку.',
    ],
    stepsEn: [
      'A flock of white ibises flies ahead — match their path above the Temple of Ptah and city canals.',
      'Leave the white-robed priests on the quays undisturbed below.',
      'Keep mid-to-high altitude (26–38m) and bank gently around the tethered bronze arrows launched from the banks.',
    ],
    loreRu:
      'Жители древнего Мемфиса принимают безногого деревянного сокола за предвестие без произнесённых заклятий и пытаются сбить его арканами с верёвками.',
    loreEn:
      'Seeing a footless falcon steal their wind without ritual words, the harbor guards of Memphis loose tethered arrows to drag the craft down.',
  },
  {
    id: '1_7',
    codeLabel: '1.7',
    titleRu: 'Глава 7 · Колосс Сет и Знак Гора (Как пройти)',
    titleEn: 'Chapter 7 · Colossus Set & Horus Sign (Walkthrough)',
    goalRu: 'Пробейте 7 светящихся разломов тела Сета на скорости ≥ 78 м/с и удержите крыло перед Гором.',
    goalEn: 'Pierce all 7 glowing weak points across Set’s colossal body at speed ≥ 78 m/s, then hold steady for Horus.',
    stepsRu: [
      'БОЙ НА СКОРОСТИ (HIT-AND-RUN): По центру бури возвышается исполинский 480-метровый Сет. Пролетайте сквозь золотые разломы его тела на высокой скорости (≥ 78 м/с) и сразу уходите в отрыв. Медленное кружение рядом с Сетом (< 78 м/с) провоцирует сокрушительный взмах лапы!',
      'ФАЗА I «Нижние разломы» (3 точки): Пролетите через арку между ног Колосса, пробейте трещину левого колена и разлом нижней груди. От ударной волны уходите за скальную гряду в штиль (или бреющим полётом / выше 175 м).',
      'КАТАПУЛЬТЫ У СТОП И МАНЁВР: Две золотые восходящие катапульты у ног Сета и центральный столб подбрасывают планёр вверх (до 500 м) прямо к плечам и голове. Любое уклонение — только манёвром (вверх, вниз, за скалу): резкий уход мимо замахнувшейся лапы даёт ускорение.',
      'ФАЗА II «Плечи и грудь» (3 точки): Взлетайте через катапульты и пробейте левый плечевой сустав, правый плечевой сустав и сердцевину груди, уклоняясь манёвром от песчаных копий.',
      'ФАЗА IIIA «Корона на лбу» (1 точка): Взлетите на высоту ~405 м и на полной скорости пробейте золотое око короны Сета.',
      'ФАЗА IIIB «Тишина Гора» (4.5 сек) И ФИНАЛ: После пробития короны ветер сам удержит планёр. Держите крен и тангаж в допуске ±12° всего 4.5 секунды, затем нажмите [E], чтобы принять Знак Гора и увидеть 5-кадровый финал Части I.',
    ],
    stepsEn: [
      'HIT-AND-RUN SPEED COMBAT: A 480m full-body Colossus Set looms ahead. Fly straight through his glowing weak points at attack speed (≥ 78 m/s) and break away—stalling slowly near Set triggers a sweeping swat!',
      'PHASE I "Lower Fissures" (3 targets): Fly through the Canyon Arch between Set’s legs, pierce his Left Knee Fissure, and strike the Lower Torso Fissure. Counter shockwaves by slipping behind a sandstone mesa (or climbing above 175 m).',
      'FOOT CATAPULTS & MANEUVER EVASION: Two side Foot Catapult plumes and the central updraft launch you skyward (up to 500 m) toward Set’s shoulders and crown. Every dodge is pure flight—climb, dive, or bank past a sweeping arm for a Near-Miss boost.',
      'PHASE II "Shoulders & Sternum" (3 targets): Launch up the Catapults to shatter Set’s Left Shoulder, Right Shoulder, and Upper Sternum Core while banking clear of Sand Spears.',
      'PHASE IIIA "Crown Breach" (1 target): Climb to ~405 m and pierce the golden Third-Eye Crown atop Set’s head.',
      'PHASE IIIB "Horus Calm" (4.5s) & FINALE: Once the Crown shatters, keep roll and pitch steady within ±12° for 4.5 seconds, then press [E] to accept Horus’s Wing-Sign and enter the 5-shot Part I Finale.',
    ],
    loreRu:
      'Исполинский Сет пытается раздавить дерзкий планёр ладонью и песчаными вихрями, но каждый стремительный проход и уклонение приближает тишину Гора над пустыней.',
    loreEn:
      'Set towers four hundred meters above the Red Land; only fearless speed through his fissures and clean evasion past his sweeping arms earns the still sky of Horus.',
  },
  {
    id: 'hook_part_2',
    codeLabel: 'II',
    titleRu: 'Стеллаж-каталог · Переход к Части II',
    titleEn: 'Workshop Shelf · Part II Hook',
    goalRu: 'Часть I завершена: аппарат и глиняное показание сохранены на 1-й полке.',
    goalEn: 'Part I complete: the Saqqara Bird and clay wing-imprint are archived on Shelf Slot 1.',
    stepsRu: [
      'Нажмите «Выбор главы» в главном меню, чтобы переиграть любую открытую главу.',
      'Откройте «Стеллаж-каталог», чтобы осмотреть 1-й слот и 9 зарезервированных эпох.',
    ],
    stepsEn: [
      'Use "Chapter Select" in the main menu to replay any unlocked chapter.',
      'Review Shelf Slot 1 and the 9 upcoming historical flying chronicles.',
    ],
    loreRu:
      '«Прости. Я не удержал птицу.» — первая запись на стеллаже, связывающая Саккару с Виманой Бходжи и восемью последующими эпохами.',
    loreEn:
      '"Forgive me. I could not hold the bird." — the first testimony upon the shelf linking Saqqara to the Vimana of Bhoja and nine future skies.',
  },
];

export function resolveChapterGuide(sceneId: SceneId | 'menu'): ChapterGuideEntry {
  if (sceneId === 'menu') {
    return CHAPTER_FIELD_GUIDES.find((g) => g.id === '1_7') ?? CHAPTER_FIELD_GUIDES[0];
  }
  return CHAPTER_FIELD_GUIDES.find((g) => g.id === sceneId) ?? CHAPTER_FIELD_GUIDES[0];
}

export function buildLiveBossHint(
  hud: HudFlightState | undefined,
  lang: LanguageCode
): string | null {
  if (!hud || hud.sceneId !== '1_7') return null;
  const isRu = lang === 'ru';
  if (hud.bossBreathingText) {
    return isRu
      ? 'Передышка (3.5 сек) — наберите скорость или войдите в катапульту у стоп Сета!'
      : 'Breathing beat (3.5s) — gather speed or enter a Foot Catapult!';
  }
  if (hud.bossSilenceWindow) {
    if (hud.bossHorusPromptReady) {
      return isRu
        ? 'Гор поднял крыло! Нажмите [E] или [Пробел] (либо кнопку внизу), чтобы принять знак и завершить Часть I.'
        : 'Horus raised his wing! Press [E] or [Space] (or click the prompt) to accept the sign and complete Part I.';
    }
    return isRu
      ? `Фаза IIIB: Держите ровные рули (крен и тангаж ±12°) ${(hud.bossSteadinessSec ?? 0).toFixed(1)}/4.5с. Не нажимайте Порыв!`
      : `Phase IIIB: Hold steady controls (roll & pitch ±12°) ${(hud.bossSteadinessSec ?? 0).toFixed(1)}/4.5s. Do not press Surge!`;
  }
  if (hud.bossAntiStallWarning) {
    return isRu
      ? `ОПАСНОСТЬ ЗАМЕДЛЕНИЯ (${hud.speed} м/с < 78): ускорьтесь пикированием или уйдите в сторону!`
      : `STALL WARNING (${hud.speed} m/s < 78): dive for speed or bank clear!`;
  }
  const target = hud.bossTargetLabel ?? '';
  const rem = hud.bossWeakPointsRemaining ?? 1;
  const tot = hud.bossWeakPointsTotal ?? 3;
  if (hud.bossPhase === 1) {
    return isRu
      ? `Фаза I (осталось ${rem}/${tot}): летите сквозь «${target}» на скорости ≥ 78 м/с (сейчас ${hud.speed}). От лап уходите манёвром вверх/вниз, от волны — за скалу.`
      : `Phase I (${rem}/${tot} left): pierce "${target}" at ≥ 78 m/s (now ${hud.speed}). Climb or dive past sweeping arms and slip behind mesas for shockwaves.`;
  }
  if (hud.bossPhase === 2) {
    return isRu
      ? `Фаза II (осталось ${rem}/${tot}): поднимитесь на катапультах у стоп Сета и пробейте «${target}» на скорости ≥ 78 м/с, уходя от песчаных копий.`
      : `Phase II (${rem}/${tot} left): launch via Foot Catapults and strike "${target}" at ≥ 78 m/s while dodging Sand Spears.`;
  }
  return isRu
    ? `Фаза IIIA (Корона Сета): взлетите на ~405 м по катапульте и пробейте «${target}» на скорости ≥ 78 м/с!`
    : `Phase IIIA (Set’s Crown): catapult to ~405 m and pierce "${target}" at ≥ 78 m/s!`;
}
