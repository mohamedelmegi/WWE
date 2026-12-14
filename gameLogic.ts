import {
  ARROW_LABELS,
  SUPPORT_CARDS,
  TIER_CONFIG,
  TIER_ORDER,
  WRESTLER_TEMPLATES,
} from '../data/wrestlers';
import { RTG_STAGES } from '../data/rtgEvent';
import {
  BaseStats,
  DraftTile,
  MitbState,
  PlayerCard,
  RtgState,
  RumbleState,
  SaveState,
  StatKey,
  SupportCard,
  TierId,
  UclState,
  WrestlerTemplate,
} from '../types/game';

const SAVE_KEY = 'wwe_supercard_arena_v4';

export function uid(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatStat(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }
  return String(value);
}

export function getTemplate(templateId: string): WrestlerTemplate {
  return WRESTLER_TEMPLATES.find((w) => w.id === templateId) || WRESTLER_TEMPLATES[0];
}

export function getSupport(supportId: string): SupportCard | undefined {
  return SUPPORT_CARDS.find((s) => s.id === supportId);
}

export function getCardStats(card: PlayerCard): BaseStats {
  const tpl = getTemplate(card.templateId);
  const tierCfg = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
  const levelBonus = 1 + card.level * 0.032;
  const proMultiplier = card.isPro ? (card.isPerfectPro ? 1.55 : 1.38) : 1.0;

  return {
    pow: Math.round((tpl.baseStats.pow / 100) * tierCfg.multiplier * 120 * levelBonus * proMultiplier),
    tgh: Math.round((tpl.baseStats.tgh / 100) * tierCfg.multiplier * 120 * levelBonus * proMultiplier),
    spd: Math.round((tpl.baseStats.spd / 100) * tierCfg.multiplier * 120 * levelBonus * proMultiplier),
    cha: Math.round((tpl.baseStats.cha / 100) * tierCfg.multiplier * 120 * levelBonus * proMultiplier),
  };
}

export function getCardFinisherBonus(card: PlayerCard): number {
  const s = getCardStats(card);
  const avg = (s.pow + s.tgh + s.spd + s.cha) / 4;
  return Math.round(avg * 0.14);
}

export function getCardOverall(card: PlayerCard): number {
  const s = getCardStats(card);
  return s.pow + s.tgh + s.spd + s.cha;
}

export function getTbgChargeMultiplier(charges: number): number {
  if (charges <= 0) return 0.52;
  if (charges === 1) return 0.78;
  if (charges === 2) return 1.04;
  return 1.32; // Full 3/3 Red Charge max boost!
}

export function getTagCompatibility(cardA: PlayerCard, cardB: PlayerCard): {
  isMatch: boolean;
  bonusRate: number;
  label: string;
} {
  const tplA = getTemplate(cardA.templateId);
  const tplB = getTemplate(cardB.templateId);
  const isPair = ARROW_LABELS[tplA.arrow].pair === tplB.arrow;
  if (isPair) {
    return { isMatch: true, bonusRate: 0.12, label: 'تناغم زوجي ممتاز (+12%)' };
  }
  if (tplA.arrow === tplB.arrow) {
    return { isMatch: false, bonusRate: 0.04, label: 'تناغم متوسط (+4%)' };
  }
  return { isMatch: false, bonusRate: 0, label: 'بدون تناغم أسهم' };
}

export function getTierPowerBenchmark(tier: TierId): number {
  const cfg = TIER_CONFIG[tier] || TIER_CONFIG.brawler;
  return Math.round(cfg.multiplier * 4 * 120 * 4.8);
}

export function getDeckAverageTier(cards: PlayerCard[]): TierId {
  if (cards.length === 0) return 'brawler';
  const totalPower = cards.reduce((acc, c) => acc + getCardOverall(c), 0);
  const baseAvgIdx = Math.round(
    cards.reduce((sum, c) => sum + Math.max(0, TIER_ORDER.indexOf(c.tier)), 0) / cards.length
  );

  // Power-based tier promotion: leveling up & PRO combines advance your Tier all the way to ROYAL RUMBLE '26
  let powerIdx = 0;
  for (let i = 0; i < TIER_ORDER.length; i++) {
    if (totalPower >= getTierPowerBenchmark(TIER_ORDER[i])) {
      powerIdx = i;
    }
  }

  const finalIdx = Math.min(TIER_ORDER.length - 1, Math.max(baseAvgIdx, powerIdx));
  return TIER_ORDER[finalIdx];
}

export function getDeckTierProgress(cards: PlayerCard[]): {
  currentTier: TierId;
  nextTier: TierId | null;
  percent: number;
  totalPower: number;
  nextThreshold: number;
} {
  const totalPower = cards.reduce((acc, c) => acc + getCardOverall(c), 0);
  const currentTier = getDeckAverageTier(cards);
  const idx = TIER_ORDER.indexOf(currentTier);
  const nextTier = idx < TIER_ORDER.length - 1 ? TIER_ORDER[idx + 1] : null;
  if (!nextTier) {
    return {
      currentTier,
      nextTier: null,
      percent: 100,
      totalPower,
      nextThreshold: getTierPowerBenchmark(currentTier),
    };
  }
  const curBench = getTierPowerBenchmark(currentTier);
  const nextBench = getTierPowerBenchmark(nextTier);
  const rawPct = ((totalPower - curBench) / Math.max(1, nextBench - curBench)) * 100;
  return {
    currentTier,
    nextTier,
    percent: Math.min(99, Math.max(5, Math.round(rawPct))),
    totalPower,
    nextThreshold: nextBench,
  };
}

export function getXpToNextLevel(card: PlayerCard): number {
  const tierIdx = Math.max(0, TIER_ORDER.indexOf(card.tier));
  return Math.round(55 + card.level * 20 + tierIdx * 28);
}

export function getCardFeedXpValue(card: PlayerCard): number {
  const tierIdx = Math.max(0, TIER_ORDER.indexOf(card.tier));
  return Math.round((85 + tierIdx * 105) * (1 + card.level * 0.22) * (card.isPro ? 1.8 : 1));
}

export function getCardSellValue(card: PlayerCard): number {
  const tierIdx = Math.max(0, TIER_ORDER.indexOf(card.tier));
  return Math.round((45 + tierIdx * 38) * (1 + card.level * 0.05) * (card.isPro ? 1.75 : 1));
}

export function applyXpToCard(card: PlayerCard, gainedXp: number): PlayerCard {
  const tierCfg = TIER_CONFIG[card.tier] || TIER_CONFIG.brawler;
  const maxLvl = tierCfg.maxLevel;
  let level = card.level;
  let xp = card.xp + gainedXp;

  while (level < maxLvl) {
    const needed = getXpToNextLevel({ ...card, level, xp });
    if (xp >= needed) {
      xp -= needed;
      level += 1;
    } else {
      break;
    }
  }

  if (level >= maxLvl) {
    xp = 0;
  }

  return { ...card, level, xp };
}

export function createCard(
  templateId: string,
  tier: TierId,
  level = 0,
  isPro = false,
  isPerfectPro = false,
  customImageUrl?: string
): PlayerCard {
  return {
    instanceId: uid(),
    templateId,
    tier,
    level,
    xp: 0,
    isPro,
    isPerfectPro,
    ...(customImageUrl ? { customImageUrl } : {}),
    createdAt: Date.now(),
  };
}

export function rollTierForBoardLevel(boardLevel: number, guaranteedMinTier?: TierId): TierId {
  const minIdx = guaranteedMinTier ? Math.max(0, TIER_ORDER.indexOf(guaranteedMinTier)) : 0;
  const boost = Math.min(4, Math.floor((boardLevel - 1) / 2));
  const weights: Record<TierId, number> = {
    brawler: Math.max(4, 24 - boost * 5),
    swarm: Math.max(8, 28 - boost * 4),
    biomech: 24,
    behemoth: 16 + boost * 3,
    forged: 8 + boost * 3,
    titan: 4 + boost * 2,
    wrestlemania: 2 + boost,
    halloffame: 1 + Math.floor(boost / 2),
    royalrumble26: boost >= 3 ? 1 : 0,
    hoard: boost >= 3 ? 1 : 0,
    immortal: boost >= 4 ? 1 : 0,
  };

  const validTiers = TIER_ORDER.slice(minIdx);
  const totalWeight = validTiers.reduce((acc, t) => acc + weights[t], 0);
  let r = Math.random() * totalWeight;
  for (const t of validTiers) {
    r -= weights[t];
    if (r <= 0) return t;
  }
  return validTiers[validTiers.length - 1];
}

export function generateDraftBoard(boardLevel: number): DraftTile[] {
  const resetSlot = Math.floor(Math.random() * 20);
  const tiles: DraftTile[] = [];

  for (let i = 0; i < 20; i++) {
    if (i === resetSlot) {
      tiles.push({
        id: i,
        revealed: false,
        rewardType: 'reset_shard',
        creditsAmount: 150 + boardLevel * 35,
      });
      continue;
    }

    const roll = Math.random();
    if (roll < 0.44) {
      const tpl = WRESTLER_TEMPLATES[Math.floor(Math.random() * WRESTLER_TEMPLATES.length)];
      const tier = rollTierForBoardLevel(boardLevel);
      tiles.push({
        id: i,
        revealed: false,
        rewardType: 'card',
        card: createCard(tpl.id, tier, 0),
      });
    } else if (roll < 0.56) {
      const sup = SUPPORT_CARDS[Math.floor(Math.random() * SUPPORT_CARDS.length)];
      tiles.push({
        id: i,
        revealed: false,
        rewardType: 'support',
        supportId: sup.id,
      });
    } else if (roll < 0.70) {
      tiles.push({
        id: i,
        revealed: false,
        rewardType: 'credits',
        creditsAmount: 110 + Math.floor(Math.random() * 95) + boardLevel * 25,
      });
    } else {
      tiles.push({
        id: i,
        revealed: false,
        rewardType: 'xp_pack',
        xpAmount: 1500 + Math.floor(Math.random() * 1300) + boardLevel * 80,
      });
    }
  }
  return tiles;
}

export function generateOpponentDeck(playerDeck: PlayerCard[]): {
  challengerName: string;
  cards: PlayerCard[];
  supports: SupportCard[];
} {
  const challengerNames = [
    'فريق ذا بلودلاين',
    'تحالف الفوضى',
    'نخبة راسلمينيا',
    'أبطال رو المباشر',
    'قوة سماكداون',
    'أساطير قاعة المشاهير',
  ];
  const challengerName = challengerNames[Math.floor(Math.random() * challengerNames.length)];

  const avgOverall =
    playerDeck.reduce((acc, c) => acc + getCardOverall(c), 0) / Math.max(1, playerDeck.length);

  const shuffledTpls = [...WRESTLER_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, 4);

  const cards = shuffledTpls.map((tpl) => {
    let bestTier: TierId = 'swarm';
    let bestLevel = 0;
    let bestDiff = Infinity;

    for (const tier of TIER_ORDER) {
      const cfg = TIER_CONFIG[tier];
      for (let lvl = 0; lvl <= cfg.maxLevel; lvl += 4) {
        const candidate = createCard(tpl.id, tier, lvl, false);
        const ovr = getCardOverall(candidate);
        const target = avgOverall * (0.9 + Math.random() * 0.2);
        const diff = Math.abs(ovr - target);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestTier = tier;
          bestLevel = lvl;
        }
      }
    }
    return createCard(tpl.id, bestTier, bestLevel, false);
  });

  const sup1 = SUPPORT_CARDS[Math.floor(Math.random() * SUPPORT_CARDS.length)];
  return { challengerName, cards, supports: [sup1] };
}

export function generateRtgOpponent(
  playerDeck: PlayerCard[],
  difficulty: 1 | 3 | 5,
  stageIndex: number
): {
  challengerName: string;
  cards: PlayerCard[];
  supports: SupportCard[];
} {
  const namesByDiff: Record<1 | 3 | 5, string[]> = {
    1: ['تحدي الافتتاح (+1)', 'فرقة الصاعدين (+1)', 'حلبة الصاعدين (+1)'],
    3: ['حراس الطريق (+3)', 'كتيبة التحدي (+3)', 'فرسان الحلبة (+3)'],
    5: ['أسياد المجد (+5)', 'ملوك الحدث (+5)', 'أساطير الطريق إلى المجد (+5)'],
  };
  const pool = namesByDiff[difficulty];
  const challengerName = pool[Math.floor(Math.random() * pool.length)];

  // Lookup active stage config
  const stage = RTG_STAGES[Math.min(stageIndex, RTG_STAGES.length - 1)] || RTG_STAGES[0];
  const stageTier = stage.tier;
  const stageTierIdx = Math.max(0, TIER_ORDER.indexOf(stageTier));

  // Determine opponent card tiers based on user rule:
  // - +1: Easy opponents strictly below the stage's target tier
  // - +3: Balanced opponents from the tier before or two tiers below the stage tier
  // - +5: Stage target card's tier mixed with the tier directly preceding it, balanced stats
  let tierPool: TierId[];
  let maxLevelFraction: number;

  if (difficulty === 1) {
    if (stageTierIdx === 0) {
      tierPool = [TIER_ORDER[0]];
    } else {
      const tierMinus1 = TIER_ORDER[Math.max(0, stageTierIdx - 1)];
      const tierMinus2 = TIER_ORDER[Math.max(0, stageTierIdx - 2)];
      tierPool = [tierMinus2, tierMinus1];
    }
    maxLevelFraction = 0.25;
  } else if (difficulty === 3) {
    if (stageTierIdx === 0) {
      tierPool = [TIER_ORDER[0]];
    } else {
      const tierMinus1 = TIER_ORDER[Math.max(0, stageTierIdx - 1)];
      const tierMinus2 = TIER_ORDER[Math.max(0, stageTierIdx - 2)];
      tierPool = [tierMinus2, tierMinus1];
    }
    maxLevelFraction = 0.5;
  } else {
    // difficulty === 5: target stage tier mixed with tier directly preceding it
    const tierMinus1 = TIER_ORDER[Math.max(0, stageTierIdx - 1)];
    tierPool = stageTierIdx === 0 ? [stageTier] : [tierMinus1, stageTier];
    maxLevelFraction = 0.65; // balanced competitive level, exciting and winnable without an impossible wall
  }

  const shuffledTpls = [...WRESTLER_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, 4);
  const cards = shuffledTpls.map((tpl, idx) => {
    const tier = tierPool[idx % tierPool.length];
    const cfg = TIER_CONFIG[tier] || TIER_CONFIG.brawler;
    const maxLvl = Math.max(1, Math.round(cfg.maxLevel * maxLevelFraction));
    const lvl = Math.floor(Math.random() * maxLvl);
    return createCard(tpl.id, tier, lvl, false);
  });

  const sup1 = SUPPORT_CARDS[Math.floor(Math.random() * SUPPORT_CARDS.length)];
  return { challengerName, cards, supports: difficulty >= 3 ? [sup1] : [] };
}


export function createDefaultRtgState(): RtgState {
  return {
    currentStageIndex: 0,
    currentPoints: 0,
    claimedStages: [],
    completedRuns: 0,
    titleMatches: 10,
    totalPointsEarned: 0,
    titleTicketsV2Granted: true,
  };
}

export function createDefaultMitbState(roster: PlayerCard[]): MitbState {
  const top7 = [...roster]
    .sort((a, b) => getCardOverall(b) - getCardOverall(a))
    .slice(0, 7)
    .map((c) => c.instanceId);
  return {
    coins: 0,
    briefcasesWon: 0,
    runsPlayed: 0,
    claimedRewardIds: [],
    purchaseCounts: {},
    squadIds: top7,
  };
}

export function createDefaultUclState(): UclState {
  return {
    points: 0,
    matchesWon: 0,
    matchesPlayed: 0,
    goalsScored: 0,
    savesMade: 0,
    claimedRewardIds: [],
    purchaseCounts: {},
  };
}

export function createDefaultRumbleState(roster: PlayerCard[]): RumbleState {
  const top12 = [...roster]
    .sort((a, b) => getCardOverall(b) - getCardOverall(a))
    .slice(0, 12)
    .map((c) => c.instanceId);
  return {
    squadIds: top12,
    runsPlayed: 0,
    wins: 0,
    bestStreak: 0,
    weeklyPoints: 0,
    weeklyWins: 0,
    weeklyBestStreak: 0,
    claimedRewardWeekIds: [],
  };
}

export function generateMitbOpponents(
  playerSquad: PlayerCard[],
  difficulty: 'normal' | 'hard'
): {
  challengerName: string;
  cards: PlayerCard[];
} {
  const names =
    difficulty === 'hard'
      ? ['حراس الخزنة الناريون', 'تحالف حقيبة الأبطال', 'أسياد السلم الذهبي']
      : ['منافسو الحقيبة', 'فرقة المتسلقين', 'تحدي Mine the Bank'];
  const challengerName = names[Math.floor(Math.random() * names.length)];

  const avgOverall =
    playerSquad.reduce((acc, c) => acc + getCardOverall(c), 0) / Math.max(1, playerSquad.length);

  // Cap opponent tiers so they never exceed player's maximum squad tier, preventing impossible bosses
  const maxSquadTierIdx = Math.max(
    0,
    ...playerSquad.map((c) => TIER_ORDER.indexOf(c.tier))
  );
  const allowedTiers = TIER_ORDER.slice(0, maxSquadTierIdx + 1);

  // Multipliers scaled so hard mode is challenging but fair (capped at 1.00x), never impossible
  const multipliers =
    difficulty === 'hard'
      ? [0.80, 0.85, 0.89, 0.93, 0.97, 1.00]
      : [0.70, 0.75, 0.80, 0.85, 0.89, 0.94];

  const shuffledTpls = [...WRESTLER_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, 6);
  const cards = shuffledTpls.map((tpl, idx) => {
    const targetOverall = avgOverall * (multipliers[idx] ?? 0.94);
    let bestTier: TierId = allowedTiers[0];
    let bestLevel = 0;
    let bestDiff = Infinity;

    for (const tier of allowedTiers) {
      const cfg = TIER_CONFIG[tier];
      for (let lvl = 0; lvl <= cfg.maxLevel; lvl += 2) {
        const candidate = createCard(tpl.id, tier, lvl, false);
        const ovr = getCardOverall(candidate);
        const diff = Math.abs(ovr - targetOverall);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestTier = tier;
          bestLevel = lvl;
        }
      }
    }
    return createCard(tpl.id, bestTier, bestLevel, false);
  });

  // Return cards (apex will be placed at index 0 after caller sorts descending by overall)
  return {
    challengerName,
    cards,
  };
}

export function checkFinisherProc(
  cards: PlayerCard[],
  activeStats: StatKey[]
): { cardName: string; finisher: string; bonus: number } | undefined {
  for (const card of cards) {
    const tpl = getTemplate(card.templateId);
    const statMatches = tpl.finisherStats.some((s) => activeStats.includes(s));
    if (statMatches && Math.random() < 0.45) {
      return {
        cardName: tpl.nameEn,
        finisher: tpl.finisher,
        bonus: getCardFinisherBonus(card),
      };
    }
  }
  return undefined;
}

export function calculateDraftPicksReward(params: {
  didWin: boolean;
  isDraw?: boolean;
  cleanSweep?: boolean;
  currentWinMilestone?: number;
}): {
  basePicks: number;
  finalPicks: number;
  hitTenBonus: boolean;
  nextMilestone: number;
} {
  const { didWin, isDraw = false, cleanSweep = false, currentWinMilestone = 0 } = params;
  if (isDraw) {
    return {
      basePicks: 2,
      finalPicks: 2,
      hitTenBonus: false,
      nextMilestone: currentWinMilestone,
    };
  }
  if (!didWin) {
    return {
      basePicks: 1,
      finalPicks: 1,
      hitTenBonus: false,
      nextMilestone: 0,
    };
  }
  const basePicks = cleanSweep ? 4 : 3;
  const incremented = currentWinMilestone + 1;
  if (incremented >= 3) {
    return {
      basePicks,
      finalPicks: 10,
      hitTenBonus: true,
      nextMilestone: 0,
    };
  }
  return {
    basePicks,
    finalPicks: basePicks,
    hitTenBonus: false,
    nextMilestone: incremented,
  };
}

export function createInitialSaveState(): SaveState {
  // Rich 14-card starter collection featuring the newly added WWE Superstars
  const jey = createCard('jey_uso', 'behemoth', 5);
  const bianca = createCard('bianca_belair', 'forged', 2);
  const roman = createCard('roman_reigns', 'behemoth', 6);
  const randy = createCard('randy_orton', 'biomech', 8);
  const bron = createCard('bron_breakker', 'biomech', 5);
  const tiffany = createCard('tiffany_stratton', 'swarm', 8);
  const eddie = createCard('eddie_guerrero', 'biomech', 6);
  const carmelo = createCard('carmelo_hayes', 'swarm', 7);
  const logan = createCard('logan_paul', 'swarm', 5);
  const jimmy = createCard('jimmy_uso', 'swarm', 6);
  const ethan = createCard('ethan_page', 'brawler', 8);
  const cody = createCard('cody_rhodes', 'biomech', 4);
  const randyDup = createCard('randy_orton', 'biomech', 5); // Duplicate ready for PRO Combine!
  const seth = createCard('seth_rollins', 'swarm', 4);

  const roster = [
    bianca,
    jey,
    roman,
    randy,
    bron,
    eddie,
    tiffany,
    carmelo,
    jimmy,
    logan,
    cody,
    seth,
    ethan,
    randyDup,
  ];

  return {
    roster,
    deckIds: [bianca.instanceId, jey.instanceId, roman.instanceId, randy.instanceId],
    supportIds: ['sup_chair', 'sup_belt'],
    ownedSupports: ['sup_chair', 'sup_table', 'sup_belt'],
    credits: 650,
    graded: 0,
    xpBank: 900,
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    draftPicks: 4,
    draftBoard: generateDraftBoard(2),
    draftBoardLevel: 2,
    soundEnabled: true,
    rtg: createDefaultRtgState(),
    mitb: createDefaultMitbState(roster),
    ucl: createDefaultUclState(),
    rumble: createDefaultRumbleState(roster),
    matchesPlayed: 0,
    proCombinesCount: 0,
    claimedContracts: [],
    mitbLastClaimMatch: -3,
    repeatableWinsClaimedAt: 0,
    tbgCharges: 3,
    winMilestoneStreak: 0,
    playerName: 'بطل الحلبة',
    avatarTemplateId: roman.templateId,
    gameTitle: 'سوبر كارد الحلبة',
    hasEnteredSetup: false,
    customTeam: {
      teamName: 'فريق الأساطير',
      emblemTemplateId: roman.templateId,
      motto: 'قوة وسيطرة على حلبة السوبركارد',
      level: 1,
      xp: 0,
      slots: [
        { role: 'man_1', titleAr: 'المصارع الأول (رجل)', cardInstanceId: roman.instanceId },
        { role: 'man_2', titleAr: 'المصارع الثاني (رجل)', cardInstanceId: jey.instanceId },
        { role: 'woman', titleAr: 'المصارعة المميزة (سيدة)', cardInstanceId: bianca.instanceId },
      ],
      createdAt: Date.now(),
    },
  };
}

function sanitizeCard(card: PlayerCard): PlayerCard {
  const validTier: TierId = TIER_CONFIG[card.tier] ? card.tier : 'swarm';
  const validTemplate = WRESTLER_TEMPLATES.some((w) => w.id === card.templateId)
    ? card.templateId
    : WRESTLER_TEMPLATES[0].id;
  return {
    ...card,
    instanceId: String(card.instanceId || uid()),
    templateId: validTemplate,
    tier: validTier,
    level: Number.isFinite(card.level) ? Math.max(0, card.level) : 0,
    xp: Number.isFinite(card.xp) ? Math.max(0, card.xp) : 0,
    isPro: Boolean(card.isPro),
    isPerfectPro: Boolean(card.isPerfectPro),
    customImageUrl:
      typeof card.customImageUrl === 'string' && card.customImageUrl.trim().length > 0
        ? card.customImageUrl.trim()
        : undefined,
  };
}

export function loadSaveState(): SaveState {
  if (typeof window === 'undefined') return createInitialSaveState();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    if (!Array.isArray(parsed.roster) || parsed.roster.length < 4) {
      return createInitialSaveState();
    }

    const sanitizedRoster = parsed.roster.map(sanitizeCard);
    const validDeckIds = Array.isArray(parsed.deckIds)
      ? parsed.deckIds.filter((id) => sanitizedRoster.some((c) => c.instanceId === id))
      : [];
    const safeDeckIds =
      validDeckIds.length >= 4
        ? validDeckIds.slice(0, 4)
        : [...sanitizedRoster]
            .sort((a, b) => getCardOverall(b) - getCardOverall(a))
            .slice(0, 4)
            .map((c) => c.instanceId);

    const safeBoardLevel =
      typeof parsed.draftBoardLevel === 'number' && parsed.draftBoardLevel > 0
        ? parsed.draftBoardLevel
        : 2;
    const safeBoard =
      Array.isArray(parsed.draftBoard) && parsed.draftBoard.length > 0
        ? parsed.draftBoard.map((tile) => ({
            ...tile,
            card: tile.card ? sanitizeCard(tile.card) : undefined,
          }))
        : generateDraftBoard(safeBoardLevel);

    const defaultRtg = createDefaultRtgState();
    const rawRtg = {
      ...defaultRtg,
      ...(parsed.rtg ?? {}),
      claimedStages: Array.isArray(parsed.rtg?.claimedStages) ? parsed.rtg.claimedStages : [],
      titleMatches: parsed.rtg?.titleMatches ?? 10,
      totalPointsEarned: parsed.rtg?.totalPointsEarned ?? 0,
    };
    if (!rawRtg.titleTicketsV2Granted) {
      rawRtg.titleMatches = Math.max(10, rawRtg.titleMatches + 7);
      rawRtg.titleTicketsV2Granted = true;
    }
    if (rawRtg.claimedStages.includes(10) && rawRtg.currentStageIndex < 10) {
      rawRtg.currentStageIndex = 10;
    }

    const defaultMitb = createDefaultMitbState(sanitizedRoster);
    const validSquadIds = (parsed.mitb?.squadIds ?? []).filter((id) =>
      sanitizedRoster.some((c) => c.instanceId === id)
    );
    const mergedMitb: MitbState = {
      ...defaultMitb,
      ...(parsed.mitb ?? {}),
      claimedRewardIds: Array.isArray(parsed.mitb?.claimedRewardIds)
        ? parsed.mitb.claimedRewardIds
        : [],
      purchaseCounts: parsed.mitb?.purchaseCounts ?? {},
      squadIds:
        validSquadIds.length >= 6
          ? validSquadIds.slice(0, 7)
          : defaultMitb.squadIds,
    };

    const validAvatar =
      typeof parsed.avatarTemplateId === 'string' &&
      sanitizedRoster.some((c) => c.templateId === parsed.avatarTemplateId)
        ? parsed.avatarTemplateId
        : sanitizedRoster[0]?.templateId;

    const defaultUcl = createDefaultUclState();
    const mergedUcl: UclState = {
      ...defaultUcl,
      ...(parsed.ucl ?? {}),
      points: typeof parsed.ucl?.points === 'number' ? Math.max(0, parsed.ucl.points) : 0,
      matchesWon: typeof parsed.ucl?.matchesWon === 'number' ? Math.max(0, parsed.ucl.matchesWon) : 0,
      matchesPlayed:
        typeof parsed.ucl?.matchesPlayed === 'number' ? Math.max(0, parsed.ucl.matchesPlayed) : 0,
      goalsScored:
        typeof parsed.ucl?.goalsScored === 'number' ? Math.max(0, parsed.ucl.goalsScored) : 0,
      savesMade: typeof parsed.ucl?.savesMade === 'number' ? Math.max(0, parsed.ucl.savesMade) : 0,
      claimedRewardIds: Array.isArray(parsed.ucl?.claimedRewardIds)
        ? parsed.ucl.claimedRewardIds
        : [],
      purchaseCounts: parsed.ucl?.purchaseCounts ?? {},
    };

    const defaultRumble = createDefaultRumbleState(sanitizedRoster);
    const validRumbleSquad = (parsed.rumble?.squadIds ?? []).filter((id) =>
      sanitizedRoster.some((c) => c.instanceId === id)
    );
    const mergedRumble: RumbleState = {
      ...defaultRumble,
      ...(parsed.rumble ?? {}),
      squadIds:
        validRumbleSquad.length >= 4
          ? validRumbleSquad.slice(0, 12)
          : defaultRumble.squadIds,
      runsPlayed:
        typeof parsed.rumble?.runsPlayed === 'number' ? Math.max(0, parsed.rumble.runsPlayed) : 0,
      wins: typeof parsed.rumble?.wins === 'number' ? Math.max(0, parsed.rumble.wins) : 0,
      bestStreak:
        typeof parsed.rumble?.bestStreak === 'number' ? Math.max(0, parsed.rumble.bestStreak) : 0,
      weeklyPoints:
        typeof parsed.rumble?.weeklyPoints === 'number'
          ? Math.max(0, parsed.rumble.weeklyPoints)
          : 0,
      weeklyWins:
        typeof parsed.rumble?.weeklyWins === 'number' ? Math.max(0, parsed.rumble.weeklyWins) : 0,
      weeklyBestStreak:
        typeof parsed.rumble?.weeklyBestStreak === 'number'
          ? Math.max(0, parsed.rumble.weeklyBestStreak)
          : 0,
      claimedRewardWeekIds: Array.isArray(parsed.rumble?.claimedRewardWeekIds)
        ? parsed.rumble.claimedRewardWeekIds
        : [],
    };

    const fallback = createInitialSaveState();
    return {
      ...fallback,
      ...parsed,
      graded:
        typeof parsed.graded === 'number' && Number.isFinite(parsed.graded)
          ? Math.max(0, parsed.graded)
          : 0,
      roster: sanitizedRoster,
      deckIds: safeDeckIds,
      supportIds: Array.isArray(parsed.supportIds) ? parsed.supportIds : fallback.supportIds,
      ownedSupports: Array.isArray(parsed.ownedSupports)
        ? parsed.ownedSupports
        : fallback.ownedSupports,
      draftBoard: safeBoard,
      draftBoardLevel: safeBoardLevel,
      matchesPlayed: parsed.matchesPlayed ?? (parsed.wins ?? 0) + (parsed.losses ?? 0),
      proCombinesCount: parsed.proCombinesCount ?? 0,
      claimedContracts: Array.isArray(parsed.claimedContracts) ? parsed.claimedContracts : [],
      mitbLastClaimMatch: parsed.mitbLastClaimMatch ?? -3,
      repeatableWinsClaimedAt: parsed.repeatableWinsClaimedAt ?? 0,
      tbgCharges: typeof parsed.tbgCharges === 'number' ? parsed.tbgCharges : 3,
      winMilestoneStreak:
        typeof parsed.winMilestoneStreak === 'number' ? parsed.winMilestoneStreak : 0,
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
          ? parsed.playerName.trim().slice(0, 24)
          : 'بطل الحلبة',
      avatarTemplateId: validAvatar,
      gameTitle:
        typeof parsed.gameTitle === 'string' && parsed.gameTitle.trim().length > 0
          ? parsed.gameTitle.trim().slice(0, 32)
          : 'سوبر كارد الحلبة',
      hasEnteredSetup:
        typeof parsed.hasEnteredSetup === 'boolean' ? parsed.hasEnteredSetup : true,
      rtg: rawRtg,
      mitb: mergedMitb,
      ucl: mergedUcl,
      rumble: mergedRumble,
      customTeam: parsed.customTeam ?? fallback.customTeam,
    };
  } catch {
    return createInitialSaveState();
  }
}

export function persistSaveState(state: SaveState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
