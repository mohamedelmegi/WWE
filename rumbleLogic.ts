import { createCard, getCardOverall, getCardStats } from './gameLogic';
import { PlayerCard, StatKey, TierId } from '../types/game';

export const RUMBLE_SQUAD_SIZE = 12;
export const RUMBLE_BASE_STAMINA = 100;
export const RUMBLE_MIN_STAMINA_TO_FIGHT = 15;
export const RUMBLE_STAMINA_DECAY_WIN = 16;
export const RUMBLE_STAMINA_DECAY_LOSS = 24;
export const RUMBLE_OPP_STAMINA_DECAY = 22;

export interface RumbleLeaderboardRow {
  weekId: string;
  uid: string;
  playerName: string;
  avatarTemplateId: string;
  points: number;
  wins: number;
  bestStreak: number;
  rewardClaimed: boolean;
  isGuest?: boolean;
  teamId?: string | null;
  teamName?: string | null;
  teamRank?: number | null;
  isRanked?: boolean;
}

export interface RumbleWeeklyRewardTier {
  rank: number;
  titleAr: string;
  gradedAmount: number;
  bonusCredits: number;
  rewardCardTier: TierId;
  rewardCardTemplateId: string;
  rewardCardLevel: number;
  rewardCardPro: boolean;
}

export function getCurrentRumbleWeekId(date: Date = new Date()): string {
  // Compute ISO-8601 UTC week identifier (e.g., 2026-W50) matching Firestore ID regex ^[a-zA-Z0-9_\-]+$
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getNextMondayResetTimestamp(now: Date = new Date()): number {
  const day = now.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysUntilNextMonday = ((8 - day) % 7) || 7;
  return Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0,
    0
  );
}

export function formatRumbleCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${days} يوم · ${String(hours).padStart(2, '0')}س ${String(mins).padStart(2, '0')}د ${String(secs).padStart(2, '0')}ث`;
}

export function getRumbleStaminaAfterBout(
  currentStamina: number,
  didWin: boolean
): number {
  const decay = didWin ? RUMBLE_STAMINA_DECAY_WIN : RUMBLE_STAMINA_DECAY_LOSS;
  return Math.max(0, Math.min(RUMBLE_BASE_STAMINA, currentStamina - decay));
}

export function getRumbleOppStaminaAfterWin(currentOppStamina: number): number {
  return Math.max(
    RUMBLE_MIN_STAMINA_TO_FIGHT,
    Math.min(RUMBLE_BASE_STAMINA, currentOppStamina - RUMBLE_OPP_STAMINA_DECAY)
  );
}

export function getEffectiveRumbleStats(
  card: PlayerCard,
  stamina: number
): Record<StatKey, number> {
  const base = getCardStats(card);
  const clampedStamina = Math.max(0, Math.min(100, stamina));
  const staminaFactor = 0.45 + (clampedStamina / 100) * 0.55;
  return {
    pow: Math.round(base.pow * staminaFactor),
    tgh: Math.round(base.tgh * staminaFactor),
    spd: Math.round(base.spd * staminaFactor),
    cha: Math.round(base.cha * staminaFactor),
  };
}

export function calculateRumbleBoutPoints(params: {
  boutNumber: number;
  didWin: boolean;
  consecutiveWins: number;
}): {
  basePoints: number;
  streakBonus: number;
  totalPoints: number;
} {
  if (!params.didWin) {
    return { basePoints: 0, streakBonus: 0, totalPoints: 0 };
  }
  const basePoints = 5 + Math.max(0, params.boutNumber - 1) * 2;
  const streakBonus = params.consecutiveWins >= 2 ? 3 : 0;
  return {
    basePoints,
    streakBonus,
    totalPoints: basePoints + streakBonus,
  };
}

export function rankRumbleLeaderboard(
  entries: RumbleLeaderboardRow[]
): RumbleLeaderboardRow[] {
  return [...entries]
    .sort((a, b) => {
      // Players with points > 0 ALWAYS rank above 0-point players
      const aActive = a.points > 0 ? 1 : 0;
      const bActive = b.points > 0 ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.bestStreak - a.bestStreak;
    })
    .map((entry) => ({
      ...entry,
      isRanked: entry.points > 0,
    }));
}

export function getWeeklyRumbleRewardTier(
  rank: number,
  points: number,
  alreadyClaimed: boolean
): RumbleWeeklyRewardTier | null {
  if (alreadyClaimed || points <= 0 || rank < 1) {
    return null;
  }
  if (rank === 1) {
    return {
      rank: 1,
      titleAr: 'بطل رويال رامبل الأسبوعي (المركز الأول)',
      gradedAmount: 200,
      bonusCredits: 1000,
      rewardCardTier: 'hoard',
      rewardCardTemplateId: 'roman_reigns',
      rewardCardLevel: 10,
      rewardCardPro: false,
    };
  }
  if (rank === 2) {
    return {
      rank: 2,
      titleAr: 'وصيف رويال رامبل الأسبوعي (المركز الثاني)',
      gradedAmount: 150,
      bonusCredits: 700,
      rewardCardTier: 'royalrumble26',
      rewardCardTemplateId: 'cm_punk',
      rewardCardLevel: 10,
      rewardCardPro: false,
    };
  }
  if (rank === 3) {
    return {
      rank: 3,
      titleAr: 'المركز الثالث في رويال رامبل الأسبوعي',
      gradedAmount: 100,
      bonusCredits: 450,
      rewardCardTier: 'wrestlemania',
      rewardCardTemplateId: 'cody_rhodes',
      rewardCardLevel: 10,
      rewardCardPro: false,
    };
  }
  if (rank === 4) {
    return {
      rank: 4,
      titleAr: 'المركز الرابع في رويال رامبل الأسبوعي',
      gradedAmount: 35,
      bonusCredits: 250,
      rewardCardTier: 'titan',
      rewardCardTemplateId: 'seth_rollins',
      rewardCardLevel: 8,
      rewardCardPro: false,
    };
  }
  if (rank === 5) {
    return {
      rank: 5,
      titleAr: 'المركز الخامس في رويال رامبل الأسبوعي',
      gradedAmount: 20,
      bonusCredits: 150,
      rewardCardTier: 'forged',
      rewardCardTemplateId: 'jey_uso',
      rewardCardLevel: 8,
      rewardCardPro: false,
    };
  }
  return {
    rank,
    titleAr: `جائزة الترضية الأسبوعية (المركز #${rank})`,
    gradedAmount: 0,
    bonusCredits: 120,
    rewardCardTier: 'swarm',
    rewardCardTemplateId: 'ethan_page',
    rewardCardLevel: 4,
    rewardCardPro: false,
  };
}

export function generateRumbleOpponent(
  referenceCard: PlayerCard,
  boutNumber: number
): PlayerCard {
  const pool = [
    'roman_reigns',
    'cm_punk',
    'penta',
    'cody_rhodes',
    'seth_rollins',
    'drew_mcintyre',
    'bron_breakker',
    'john_cena',
    'undertaker',
    'rhea_ripley',
    'liv_morgan',
    'alexa_bliss',
  ];
  const tplId = pool[Math.floor(Math.random() * pool.length)];

  const tiers: TierId[] = [
    'brawler',
    'swarm',
    'biomech',
    'behemoth',
    'forged',
    'titan',
    'wrestlemania',
    'halloffame',
    'royalrumble26',
    'hoard',
    'immortal',
  ];

  // Cap opponent tier at player's current card tier so opponent is never impossibly overpowered
  const refTierIdx = Math.max(0, tiers.indexOf(referenceCard.tier));
  const allowedTiers = tiers.slice(0, refTierIdx + 1);

  // Favorable win odds (0.72x to 0.92x of player overall) with exciting ebb and flow
  const multipliers = [0.72, 0.78, 0.84, 0.76, 0.90, 0.82];
  const ramp = multipliers[(boutNumber - 1) % multipliers.length];
  const targetOvr = getCardOverall(referenceCard) * ramp;

  let bestTier: TierId = allowedTiers[0];
  let bestLvl = 0;
  let bestDiff = Infinity;

  for (const tier of allowedTiers) {
    for (let lvl = 0; lvl <= 35; lvl += 3) {
      const candidate = createCard(tplId, tier, lvl, false);
      const diff = Math.abs(getCardOverall(candidate) - targetOvr);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestTier = tier;
        bestLvl = lvl;
      }
    }
  }
  return createCard(tplId, bestTier, bestLvl, false);
}

export function formatRumbleRankRewardShort(rank: number, points: number): string {
  const tier = getWeeklyRumbleRewardTier(rank, Math.max(1, points), false);
  if (!tier) return 'لا توجد جائزة';
  const tierShortMap: Record<TierId, string> = {
    brawler: 'BRAWLER',
    swarm: 'SWARM',
    biomech: 'BIOMECH',
    behemoth: 'BEHEMOTH',
    forged: 'FORGED',
    titan: 'TITAN',
    wrestlemania: 'WM',
    halloffame: 'HOF',
    royalrumble26: "RR '26",
    hoard: 'HOARD',
    immortal: 'IMMORTAL',
  };
  const cardLabel = tierShortMap[tier.rewardCardTier] || tier.rewardCardTier.toUpperCase();
  if (tier.gradedAmount > 0) {
    return `${tier.gradedAmount} جريدد + بطاقة ${cardLabel} + ${tier.bonusCredits} كريديت`;
  }
  return `+${tier.bonusCredits} كريديت + بطاقة ${cardLabel}`;
}

