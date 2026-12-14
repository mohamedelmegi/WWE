import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  Clock,
  Crown,
  Flame,
  Globe,
  Layers,
  LogIn,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import { ARENA_BACKDROP_URL, STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import {
  fetchWeeklyLeaderboard,
  markWeeklyRewardClaimedInCloud,
  submitWeeklyRumbleScore,
} from '../services/cloudSync';
import { PlayerCard, RumbleState, StatKey, TeamActivityStatus } from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import { createCard, formatStat, getCardOverall, getTemplate } from '../utils/gameLogic';
import {
  calculateRumbleBoutPoints,
  formatRumbleCountdown,
  formatRumbleRankRewardShort,
  generateRumbleOpponent,
  getCurrentRumbleWeekId,
  getEffectiveRumbleStats,
  getNextMondayResetTimestamp,
  getRumbleOppStaminaAfterWin,
  getRumbleStaminaAfterBout,
  getWeeklyRumbleRewardTier,
  rankRumbleLeaderboard,
  RUMBLE_BASE_STAMINA,
  RUMBLE_MIN_STAMINA_TO_FIGHT,
  RUMBLE_SQUAD_SIZE,
  type RumbleLeaderboardRow,
} from '../utils/rumbleLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

export interface ServerRumbleTeamRow {
  id: string;
  name: string;
  teamRank: number;
  teamPoints: number;
  activityStatus: TeamActivityStatus;
  battlesPlayed: number;
  battlesWon: number;
  emblemTemplateId: string;
  members: Array<{ clientId: string; name: string; avatarTemplateId: string }>;
}

export interface ServerRumbleLeaderboardPayload {
  weekId: string;
  weekEndsAt: number;
  players: Array<RumbleLeaderboardRow & { clientId?: string }>;
  teams: ServerRumbleTeamRow[];
}

interface RoyalRumbleProps {
  rumble: RumbleState;
  roster: PlayerCard[];
  playerName: string;
  playerAvatar?: string;
  authUid?: string | null;
  serverLeaderboard?: ServerRumbleLeaderboardPayload | null;
  onSyncServerRumbleScore?: (params: {
    points: number;
    wins: number;
    bestStreak: number;
  }) => void;
  onClaimServerRumbleReward?: (weekId: string) => void;
  onRequestSignIn: () => void;
  onGoToTeams?: () => void;
  onUpdateSquad: (squadIds: string[]) => void;
  onRunComplete: (params: {
    pointsEarned: number;
    winsEarned: number;
    runBestStreak: number;
    creditsEarned: number;
    gradedEarned: number;
    picksEarned: number;
  }) => void;
  onClaimWeeklyReward: (params: {
    weekId: string;
    gradedAmount: number;
    creditsAmount: number;
    rewardCard: PlayerCard;
  }) => void;
}

const STAT_POOL: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];

function getActivityLabel(status: TeamActivityStatus): { text: string; cls: string } {
  if (status === 'HIGH') {
    return {
      text: 'اكتف قوي',
      cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
    };
  }
  if (status === 'MEDIUM') {
    return {
      text: 'متوسط النشاط',
      cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
    };
  }
  return {
    text: 'خامل',
    cls: 'bg-slate-600/25 text-slate-300 border-slate-500/40',
  };
}

export const RoyalRumble: React.FC<RoyalRumbleProps> = ({
  rumble,
  roster,
  playerName,
  playerAvatar,
  authUid,
  serverLeaderboard,
  onSyncServerRumbleScore,
  onClaimServerRumbleReward,
  onRequestSignIn,
  onGoToTeams,
  onUpdateSquad,
  onRunComplete,
  onClaimWeeklyReward,
}) => {
  const weekId = useMemo(() => getCurrentRumbleWeekId(), []);
  const clientId = useMemo(() => getPersistentClientId(authUid), [authUid]);
  const myPrimaryKey = authUid || clientId;

  const [subTab, setSubTab] = useState<'arena' | 'squad' | 'leaderboard'>('arena');
  const [boardTab, setBoardTab] = useState<'your_rank' | 'global' | 'team'>('global');
  const [showRewardsModal, setShowRewardsModal] = useState(false);

  // Live Monday Reset Countdown
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const weekEndsAt = serverLeaderboard?.weekEndsAt || getNextMondayResetTimestamp(new Date(nowMs));
  const countdownText = useMemo(
    () => formatRumbleCountdown(Math.max(0, weekEndsAt - nowMs)),
    [weekEndsAt, nowMs]
  );

  // Active Rumble Run State
  const [runActive, setRunActive] = useState(false);
  const [runFinished, setRunFinished] = useState(false);
  const [boutNumber, setBoutNumber] = useState(1);
  const [runPoints, setRunPoints] = useState(0);
  const [runWins, setRunWins] = useState(0);
  const [consecutiveWins, setConsecutiveWins] = useState(0);
  const [runBestStreak, setRunBestStreak] = useState(0);
  const [staminaMap, setStaminaMap] = useState<Record<string, number>>({});
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [activeStat, setActiveStat] = useState<StatKey>('pow');
  const [opponentCard, setOpponentCard] = useState<PlayerCard | null>(null);
  const [oppStamina, setOppStamina] = useState<number>(RUMBLE_BASE_STAMINA);
  const [oppDeckRemaining, setOppDeckRemaining] = useState<number>(12);

  // Ring Animation FX State
  const [clashPhase, setClashPhase] = useState<'idle' | 'clashing' | 'finisher' | 'result'>('idle');
  const [lastBoutResult, setLastBoutResult] = useState<{
    didWin: boolean;
    playerScore: number;
    oppScore: number;
    pointsEarned: number;
    streakBonus: number;
    finisherName: string;
    eliminatedName: string;
  } | null>(null);

  // Squad Slot Editor
  const [editingSlotIdx, setEditingSlotIdx] = useState<number | null>(null);
  const [isChoosingReplacement, setIsChoosingReplacement] = useState(false);

  // Weekly Leaderboard State (Merged Cloud + Server HTTP/WS)
  const [cloudBoard, setCloudBoard] = useState<RumbleLeaderboardRow[]>([]);
  const [httpBoard, setHttpBoard] = useState<ServerRumbleLeaderboardPayload | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [claimingWeekly, setClaimingWeekly] = useState(false);

  const squadCards = useMemo(() => {
    const picked = rumble.squadIds
      .map((id) => roster.find((c) => c.instanceId === id))
      .filter((c): c is PlayerCard => Boolean(c));
    if (picked.length >= RUMBLE_SQUAD_SIZE) return picked.slice(0, RUMBLE_SQUAD_SIZE);
    const missing = [...roster]
      .filter((c) => !picked.some((p) => p.instanceId === c.instanceId))
      .sort((a, b) => getCardOverall(b) - getCardOverall(a))
      .slice(0, RUMBLE_SQUAD_SIZE - picked.length);
    return [...picked, ...missing];
  }, [rumble.squadIds, roster]);

  const squadTotalOvr = useMemo(
    () => squadCards.reduce((acc, c) => acc + getCardOverall(c), 0),
    [squadCards]
  );

  const loadLeaderboard = async () => {
    setLoadingBoard(true);
    try {
      const [serverRes, cloudRes] = await Promise.all([
        fetch('/api/rumble-leaderboard')
          .then((r) => (r.ok ? (r.json() as Promise<ServerRumbleLeaderboardPayload>) : null))
          .catch(() => null),
        authUid ? fetchWeeklyLeaderboard(weekId).catch(() => []) : Promise.resolve([]),
      ]);
      if (serverRes) setHttpBoard(serverRes);
      setCloudBoard(cloudRes);
    } finally {
      setLoadingBoard(false);
    }
  };

  useEffect(() => {
    void loadLeaderboard();
  }, [authUid, weekId]);

  const activeServerPayload = serverLeaderboard ?? httpBoard;

  const handleAutoFillSquad = () => {
    soundEngine.playClick();
    const top12 = [...roster]
      .sort((a, b) => getCardOverall(b) - getCardOverall(a))
      .slice(0, RUMBLE_SQUAD_SIZE)
      .map((c) => c.instanceId);
    onUpdateSquad(top12);
  };

  const handleSwapSquadSlot = (slotIdx: number, cardId: string) => {
    soundEngine.playClick();
    const current = squadCards.map((c) => c.instanceId);
    const existingIdx = current.indexOf(cardId);
    if (existingIdx >= 0 && existingIdx !== slotIdx) {
      current[existingIdx] = current[slotIdx];
    }
    current[slotIdx] = cardId;
    onUpdateSquad(current.slice(0, RUMBLE_SQUAD_SIZE));
    setEditingSlotIdx(null);
  };

  const pickBestStatForCard = (card: PlayerCard, stam: number): StatKey => {
    const eff = getEffectiveRumbleStats(card, stam);
    return (Object.keys(eff) as StatKey[]).sort((a, b) => eff[b] - eff[a])[0] || 'pow';
  };

  const startNewRumbleRun = () => {
    if (squadCards.length === 0) return;
    soundEngine.playBell();
    const initialStamina: Record<string, number> = {};
    squadCards.forEach((c) => {
      initialStamina[c.instanceId] = RUMBLE_BASE_STAMINA;
    });
    setStaminaMap(initialStamina);
    const starter = squadCards[0];
    setActiveCardId(starter.instanceId);
    setActiveStat(pickBestStatForCard(starter, RUMBLE_BASE_STAMINA));
    setOpponentCard(generateRumbleOpponent(starter, 1));
    setOppStamina(RUMBLE_BASE_STAMINA);
    setOppDeckRemaining(12);
    setBoutNumber(1);
    setRunPoints(0);
    setRunWins(0);
    setConsecutiveWins(0);
    setRunBestStreak(0);
    setLastBoutResult(null);
    setClashPhase('idle');
    setRunFinished(false);
    setRunActive(true);
    setSubTab('arena');
  };

  const eligibleFighters = useMemo(
    () =>
      squadCards.filter(
        (c) => (staminaMap[c.instanceId] ?? RUMBLE_BASE_STAMINA) >= RUMBLE_MIN_STAMINA_TO_FIGHT
      ),
    [squadCards, staminaMap]
  );

  const activeCard = useMemo(
    () =>
      squadCards.find((c) => c.instanceId === activeCardId) ??
      eligibleFighters[0] ??
      squadCards[0] ??
      null,
    [squadCards, activeCardId, eligibleFighters]
  );

  const finishRunNow = (
    finalPoints: number,
    finalWins: number,
    finalBestStreak: number
  ) => {
    setRunActive(false);
    setRunFinished(true);
    const gradedEarned = finalWins >= 3 ? Math.min(45, 8 + finalWins * 3) : finalWins >= 1 ? 5 : 0;
    const creditsEarned = 90 + finalPoints * 8;
    const picksEarned = finalWins >= 4 ? 4 : finalWins >= 2 ? 3 : 1;

    onRunComplete({
      pointsEarned: finalPoints,
      winsEarned: finalWins,
      runBestStreak: finalBestStreak,
      creditsEarned,
      gradedEarned,
      picksEarned,
    });

    const isSameWeek = rumble.lastWeekId === weekId;
    const nextWeeklyPoints = (isSameWeek ? rumble.weeklyPoints : 0) + finalPoints;
    const nextWeeklyWins = (isSameWeek ? rumble.weeklyWins : 0) + finalWins;
    const nextWeeklyBestStreak = Math.max(isSameWeek ? rumble.weeklyBestStreak : 0, finalBestStreak);

    if (onSyncServerRumbleScore) {
      onSyncServerRumbleScore({
        points: nextWeeklyPoints,
        wins: nextWeeklyWins,
        bestStreak: nextWeeklyBestStreak,
      });
    }

    if (authUid && finalPoints > 0) {
      void submitWeeklyRumbleScore({
        weekId,
        uid: authUid,
        playerName,
        avatarTemplateId: playerAvatar || squadCards[0]?.templateId || 'roman_reigns',
        points: nextWeeklyPoints,
        wins: nextWeeklyWins,
        bestStreak: nextWeeklyBestStreak,
      })
        .then(() => loadLeaderboard())
        .catch(() => undefined);
    } else {
      window.setTimeout(() => void loadLeaderboard(), 350);
    }
  };

  const handleFightBout = (forcedStat?: StatKey) => {
    if (!activeCard || !opponentCard || clashPhase !== 'idle') return;
    const currentStamina = staminaMap[activeCard.instanceId] ?? RUMBLE_BASE_STAMINA;
    if (currentStamina < RUMBLE_MIN_STAMINA_TO_FIGHT) return;

    const chosenStat = forcedStat || activeStat;
    if (forcedStat) {
      setActiveStat(forcedStat);
    }

    soundEngine.playClick();
    setClashPhase('clashing');

    const pStats = getEffectiveRumbleStats(activeCard, currentStamina);
    const oStats = getEffectiveRumbleStats(opponentCard, oppStamina);
    const pScore = pStats[chosenStat] + Math.round(pStats.tgh * 0.12);
    const oScore = oStats[chosenStat] + Math.round(oStats.tgh * 0.12);
    const didWin = pScore >= oScore;

    const nextConsecutive = didWin ? consecutiveWins + 1 : 0;
    const nextBestStreak = Math.max(runBestStreak, nextConsecutive);
    const boutScore = calculateRumbleBoutPoints({
      boutNumber,
      didWin,
      consecutiveWins: nextConsecutive,
    });

    const pTpl = getTemplate(activeCard.templateId);
    const oTpl = getTemplate(opponentCard.templateId);

    window.setTimeout(() => {
      setClashPhase('finisher');
      if (didWin) soundEngine.playVictory();
      else soundEngine.playDefeat();
    }, 520);

    window.setTimeout(() => {
      // Mutual stamina drain:
      // If you win, your wrestler stays in the ring with lowered stamina while opponent is eliminated.
      // If opponent wins, your active wrestler is eliminated (0 stamina) and opponent stays in the ring with reduced stamina!
      const nextStaminaMap: Record<string, number> = {
        ...staminaMap,
        [activeCard.instanceId]: didWin ? getRumbleStaminaAfterBout(currentStamina, true) : 0,
      };
      const nextOppStamina = didWin ? RUMBLE_BASE_STAMINA : getRumbleOppStaminaAfterWin(oppStamina);
      const nextOppRemaining = didWin ? Math.max(0, oppDeckRemaining - 1) : oppDeckRemaining;

      setStaminaMap(nextStaminaMap);
      setOppStamina(nextOppStamina);
      setOppDeckRemaining(nextOppRemaining);

      const nextPoints = runPoints + boutScore.totalPoints;
      const nextWins = runWins + (didWin ? 1 : 0);
      setRunPoints(nextPoints);
      setRunWins(nextWins);
      setConsecutiveWins(nextConsecutive);
      setRunBestStreak(nextBestStreak);

      setLastBoutResult({
        didWin,
        playerScore: pScore,
        oppScore: oScore,
        pointsEarned: boutScore.totalPoints,
        streakBonus: boutScore.streakBonus,
        finisherName: didWin ? pTpl.finisher : oTpl.finisher,
        eliminatedName: didWin ? oTpl.nameAr : pTpl.nameAr,
      });
      setClashPhase('result');

      const remainingFighters = squadCards.filter(
        (c) => (nextStaminaMap[c.instanceId] ?? RUMBLE_BASE_STAMINA) >= RUMBLE_MIN_STAMINA_TO_FIGHT
      );

      window.setTimeout(() => {
        if (remainingFighters.length === 0 || nextOppRemaining === 0 || boutNumber >= 18) {
          finishRunNow(nextPoints, nextWins, nextBestStreak);
          return;
        }
        const nextBout = boutNumber + 1;
        setBoutNumber(nextBout);

        if (didWin) {
          // If won, active wrestler stays in the ring with reduced stamina
          const nextFighter =
            (nextStaminaMap[activeCard.instanceId] ?? 0) >= RUMBLE_MIN_STAMINA_TO_FIGHT
              ? activeCard
              : remainingFighters[0];
          const nextFighterStam = nextStaminaMap[nextFighter.instanceId] ?? RUMBLE_BASE_STAMINA;
          setActiveCardId(nextFighter.instanceId);

          const freshOpp = generateRumbleOpponent(nextFighter, nextBout);
          setOpponentCard(freshOpp);
          setOppStamina(RUMBLE_BASE_STAMINA);
          setActiveStat(
            nextBout % 2 === 1
              ? pickBestStatForCard(nextFighter, nextFighterStam)
              : pickBestStatForCard(freshOpp, RUMBLE_BASE_STAMINA)
          );
          setClashPhase('idle');
        } else {
          // Defeated! Active wrestler eliminated. Same opponent survives with lowered stamina.
          // Player now selects which replacement wrestler enters next!
          setOppStamina(nextOppStamina);
          setIsChoosingReplacement(true);
          setClashPhase('idle');
        }
      }, 1150);
    }, 1050);
  };

  const handleSelectReplacementFighter = (fighter: PlayerCard) => {
    soundEngine.playClick();
    const stam = staminaMap[fighter.instanceId] ?? RUMBLE_BASE_STAMINA;
    setActiveCardId(fighter.instanceId);
    setActiveStat(
      boutNumber % 2 === 1
        ? pickBestStatForCard(fighter, stam)
        : pickBestStatForCard(opponentCard!, oppStamina)
    );
    setIsChoosingReplacement(false);
    setClashPhase('idle');
  };

  // Merge Universal Server Registered Players (Gmail + Guests) + Firestore Cloud Leaderboard
  const displayLeaderboard = useMemo(() => {
    const mergedMap = new Map<string, RumbleLeaderboardRow & { clientId?: string }>();

    for (const sp of activeServerPayload?.players ?? []) {
      mergedMap.set(sp.uid, { ...sp });
    }

    for (const cp of cloudBoard) {
      const existing = mergedMap.get(cp.uid);
      if (existing) {
        mergedMap.set(cp.uid, {
          ...existing,
          playerName: cp.playerName || existing.playerName,
          avatarTemplateId: cp.avatarTemplateId || existing.avatarTemplateId,
          points: Math.max(existing.points, cp.points),
          wins: Math.max(existing.wins, cp.wins),
          bestStreak: Math.max(existing.bestStreak, cp.bestStreak),
          rewardClaimed: existing.rewardClaimed || cp.rewardClaimed,
          isGuest: false,
        });
      } else {
        mergedMap.set(cp.uid, { ...cp, isGuest: false });
      }
    }

    const myExisting = Array.from(mergedMap.values()).find(
      (r) => r.uid === myPrimaryKey || r.clientId === clientId
    );
    const localPts = rumble.lastWeekId === weekId ? rumble.weeklyPoints || 0 : 0;
    const localWins = rumble.lastWeekId === weekId ? rumble.weeklyWins || 0 : 0;
    const localStreak = rumble.lastWeekId === weekId ? rumble.weeklyBestStreak || 0 : 0;

    if (!myExisting) {
      mergedMap.set(myPrimaryKey, {
        weekId,
        uid: myPrimaryKey,
        clientId,
        playerName,
        avatarTemplateId: playerAvatar || squadCards[0]?.templateId || 'roman_reigns',
        points: localPts,
        wins: localWins,
        bestStreak: localStreak,
        rewardClaimed: (rumble.claimedRewardWeekIds || []).includes(weekId),
        isGuest: !authUid,
      });
    } else if (localPts > myExisting.points) {
      myExisting.points = localPts;
      myExisting.wins = Math.max(myExisting.wins, localWins);
      myExisting.bestStreak = Math.max(myExisting.bestStreak, localStreak);
    }

    return rankRumbleLeaderboard(Array.from(mergedMap.values())) as Array<
      RumbleLeaderboardRow & { clientId?: string }
    >;
  }, [
    activeServerPayload?.players,
    cloudBoard,
    myPrimaryKey,
    clientId,
    rumble,
    weekId,
    playerName,
    playerAvatar,
    squadCards,
    authUid,
  ]);

  const myBoardIndex = useMemo(
    () =>
      displayLeaderboard.findIndex((r) => r.uid === myPrimaryKey || r.clientId === clientId),
    [displayLeaderboard, myPrimaryKey, clientId]
  );
  const myEntry = myBoardIndex >= 0 ? displayLeaderboard[myBoardIndex] : null;
  const myRank = myEntry && myEntry.points > 0 ? myBoardIndex + 1 : 0;
  const alreadyClaimedThisWeek =
    (rumble.claimedRewardWeekIds || []).includes(weekId) || Boolean(myEntry?.rewardClaimed);

  const availableWeeklyReward = useMemo(
    () =>
      getWeeklyRumbleRewardTier(
        myRank,
        myEntry?.points ?? 0,
        alreadyClaimedThisWeek
      ),
    [myRank, myEntry?.points, alreadyClaimedThisWeek]
  );

  // Find player's current Team + Teammates' Global Ranks
  const myServerTeam = useMemo(() => {
    const teams = activeServerPayload?.teams ?? [];
    return teams.find((t) => t.members.some((m) => m.clientId === clientId)) ?? null;
  }, [activeServerPayload?.teams, clientId]);

  const teammatesWithRanks = useMemo(() => {
    if (!myServerTeam) return [];
    return myServerTeam.members
      .map((member) => {
        const boardIdx = displayLeaderboard.findIndex(
          (r) => r.clientId === member.clientId || r.uid === member.clientId
        );
        const boardRow = boardIdx >= 0 ? displayLeaderboard[boardIdx] : null;
        const pts = boardRow?.points ?? 0;
        const globalRank = pts > 0 && boardIdx >= 0 ? boardIdx + 1 : 0;
        return {
          ...member,
          points: pts,
          wins: boardRow?.wins ?? 0,
          globalRank,
          isMe: member.clientId === clientId,
        };
      })
      .sort((a, b) => b.points - a.points);
  }, [myServerTeam, displayLeaderboard, clientId]);

  const handleClaimWeekly = async () => {
    if (!availableWeeklyReward || claimingWeekly) return;
    setClaimingWeekly(true);
    try {
      soundEngine.playVictory();
      const card = createCard(
        availableWeeklyReward.rewardCardTemplateId,
        availableWeeklyReward.rewardCardTier,
        availableWeeklyReward.rewardCardLevel,
        availableWeeklyReward.rewardCardPro
      );
      if (authUid) {
        await markWeeklyRewardClaimedInCloud(weekId, authUid);
      }
      if (onClaimServerRumbleReward) {
        onClaimServerRumbleReward(weekId);
      }
      onClaimWeeklyReward({
        weekId,
        gradedAmount: availableWeeklyReward.gradedAmount,
        creditsAmount: availableWeeklyReward.bonusCredits,
        rewardCard: card,
      });
      await loadLeaderboard();
    } finally {
      setClaimingWeekly(false);
    }
  };

  // Neighbor rows for YOUR RANK tab
  const yourRankWindowRows = useMemo(() => {
    if (myBoardIndex < 0) return displayLeaderboard.slice(0, 8);
    const start = Math.max(0, myBoardIndex - 3);
    const end = Math.min(displayLeaderboard.length, start + 8);
    return displayLeaderboard.slice(start, end);
  }, [displayLeaderboard, myBoardIndex]);

  const renderLeaderboardRow = (
    row: RumbleLeaderboardRow & { clientId?: string },
    globalIdx: number
  ) => {
    const isRanked = row.points > 0;
    const rank = globalIdx + 1;
    const tpl = getTemplate(row.avatarTemplateId || 'roman_reigns');
    const isMe = row.uid === myPrimaryKey || row.clientId === clientId;
    const tierReward = isRanked ? getWeeklyRumbleRewardTier(rank, row.points, false) : null;

    return (
      <div
        key={`${row.uid}_${globalIdx}`}
        className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 transition-all ${
          isMe
            ? 'border-sky-400/75 bg-gradient-to-l from-sky-950/45 via-[#131D32] to-[#0B101C] shadow-[0_0_20px_rgba(56,189,248,0.2)]'
            : 'border-white/10 bg-[#0B101B]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-10 h-9 rounded-lg flex items-center justify-center font-stats font-black text-xs shrink-0 ${
              !isRanked
                ? 'bg-slate-800 text-slate-400'
                : rank === 1
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : rank === 2
                    ? 'bg-slate-200 text-slate-950 shadow'
                    : rank === 3
                      ? 'bg-orange-400 text-slate-950 shadow'
                      : rank <= 5
                        ? 'bg-purple-500 text-white'
                        : 'bg-white/10 text-slate-200'
            }`}
          >
            {isRanked ? `#${rank}` : '—'}
          </span>

          <img
            src={tpl.imageUrl}
            alt={row.playerName}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover object-top border-2 border-amber-400/70 shrink-0"
          />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs sm:text-sm font-black text-white truncate">
                {row.playerName} {isMe ? '(أنت)' : ''}
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  row.isGuest
                    ? 'bg-slate-800/80 text-slate-300 border-white/10'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                }`}
              >
                {row.isGuest ? 'زائر' : 'Gmail'}
              </span>
              {row.teamName && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/35">
                  {row.teamName} {row.teamRank ? `#${row.teamRank}` : ''}
                </span>
              )}
            </div>

            <div className="text-[10px] text-slate-400 mt-0.5">
              {isRanked ? (
                <>
                  انتصارات: <strong className="text-slate-200">{row.wins}</strong> · أعلى ستريك:{' '}
                  <strong className="text-amber-300">{row.bestStreak}</strong>
                </>
              ) : (
                <span className="text-amber-300/90 font-bold">غير مصنف (Not Ranked) · 0 نقطة</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 mr-auto sm:mr-0">
          {tierReward ? (
            <span
              className={`text-[10px] sm:text-[11px] font-bold px-2.5 py-1 rounded border ${
                tierReward.gradedAmount >= 100
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                  : tierReward.gradedAmount > 0
                    ? 'bg-purple-500/20 text-purple-200 border-purple-400/45'
                    : 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
              }`}
            >
              {formatRumbleRankRewardShort(rank, row.points)}
            </span>
          ) : (
            <span className="text-[10px] text-slate-500 font-bold">بدون جائزة</span>
          )}

          <div className="text-left min-w-[78px]">
            <div className="text-[9px] text-slate-400 font-condensed tracking-wider">POINTS</div>
            <div className="font-stats text-sm font-black text-emerald-300">
              {formatStat(row.points)}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* HERO HEADER WITH LIVE MONDAY COUNTDOWN */}
      <section className="relative rounded-2xl overflow-hidden border-2 border-emerald-400/40 bg-gradient-to-br from-[#0E1E16] via-[#0B111C] to-[#080A10] p-5 sm:p-6 shadow-2xl">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20 pointer-events-none"
          style={{ backgroundImage: `url(${ARENA_BACKDROP_URL})` }}
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-condensed text-xs font-black tracking-wider px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                ROYAL RUMBLE · LMS LEADERBOARDS
              </span>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-black/60 text-amber-300 border border-amber-400/30">
                أسبوع {weekId}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black px-2.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/40">
                <Clock className="w-3.5 h-3.5 text-rose-300" />
                <span>ينتهي الاثنين خلال: {countdownText}</span>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              حلبة الرويال رامبل (١٢ مصارع)
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              قاتل بفريق من ١٢ مصارعاً! يتجدد الترتيب تلقائياً كل يوم اثنين، وتنافس على المراكز الخمسة الأولى وجوائز الـ Graded مع متابعة ترتيبك وترتيب فريقك!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl bg-black/65 border border-white/10 px-3.5 py-2 text-center">
              <div className="text-[10px] text-slate-400 font-bold">نقاط الأسبوع</div>
              <div className="font-stats text-xl font-black text-emerald-300">
                {formatStat(myEntry?.points ?? rumble.weeklyPoints ?? 0)}
              </div>
            </div>
            <div className="rounded-xl bg-black/65 border border-white/10 px-3.5 py-2 text-center">
              <div className="text-[10px] text-slate-400 font-bold">ترتيبك العالمي</div>
              <div className="font-stats text-xl font-black text-amber-300">
                {myRank > 0 ? `#${myRank}` : 'غير مصنف'}
              </div>
            </div>
            <div className="rounded-xl bg-black/65 border border-white/10 px-3.5 py-2 text-center">
              <div className="text-[10px] text-slate-400 font-bold">قوة الـ ١٢ كارد</div>
              <div className="font-stats text-xl font-black text-sky-300">
                {formatStat(squadTotalOvr)}
              </div>
            </div>
          </div>
        </div>

        {/* SUB-NAVIGATION */}
        <div className="relative z-10 mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setSubTab('arena');
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                subTab === 'arena'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'bg-black/50 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              <Swords className="w-4 h-4" />
              <span>حلبة القتال والرمي من الحبال</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setSubTab('squad');
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                subTab === 'squad'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-black/50 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>عرض الديسك (١٢ كارد)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setSubTab('leaderboard');
                void loadLeaderboard();
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all ${
                subTab === 'leaderboard'
                  ? 'bg-purple-500 text-white shadow-md'
                  : 'bg-black/50 text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>الترتيب الأسبوعي والتيم</span>
            </button>
          </div>

          {!runActive && (
            <button
              type="button"
              onClick={startNewRumbleRun}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 text-slate-950 font-black text-xs cursor-pointer shadow-lg flex items-center gap-1.5"
            >
              <Zap className="w-4 h-4" />
              <span>ابدأ جولة Royal Rumble جديدة</span>
            </button>
          )}
        </div>
      </section>

      {/* ==================== TAB 1: ANIMATED RING ARENA ==================== */}
      {subTab === 'arena' && (
        <div className="space-y-5">
          {!runActive ? (
            <section className="rounded-2xl border border-white/10 bg-[#0F1522] p-6 text-center space-y-5 shadow-xl">
              {runFinished ? (
                <div className="space-y-3">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center mx-auto text-emerald-300">
                    <Award className="w-8 h-8" />
                  </div>
                  <h2 className="text-2xl font-black text-white">انتهت جولة الرويال رامبل!</h2>
                  <p className="text-sm text-slate-300">
                    حققت <strong className="text-emerald-300 font-stats">{runPoints} نقطة</strong> و{' '}
                    <strong className="text-amber-300 font-stats">{runWins} إقصاءات</strong> (أفضل ستريك:{' '}
                    <strong className="text-sky-300 font-stats">{runBestStreak}</strong>).
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Crown className="w-12 h-12 text-amber-400 mx-auto" />
                  <h2 className="text-2xl font-black text-white">مستعد لدخول الحلبة الملكية؟</h2>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto">
                    كل مواجهة تستهلك من لياقة المصارع. بدّل بين مصارعي تشكيلتك الـ ١٢ بذكاء لتحقق أطول سلسلة انتصارات وتصعد في الترتيب العالمي وترتيب فريقك!
                  </p>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={startNewRumbleRun}
                  className="px-6 py-3 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 text-slate-950 font-black text-sm cursor-pointer shadow-lg flex items-center gap-2"
                >
                  <Swords className="w-4 h-4" />
                  <span>{runFinished ? 'جولة رامبل جديدة' : 'دخول الحلبة الآن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSubTab('leaderboard');
                    void loadLeaderboard();
                  }}
                  className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-black text-sm cursor-pointer flex items-center gap-2"
                >
                  <Trophy className="w-4 h-4 text-amber-400" />
                  <span>عرض الترتيب الأسبوعي</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSubTab('squad');
                  }}
                  className="px-5 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-black text-sm cursor-pointer flex items-center gap-2"
                >
                  <Layers className="w-4 h-4" />
                  <span>عرض ديسك الـ ١٢ كارد</span>
                </button>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* LEFT: WWE SUPERCARD VIDEO-STYLE 3D WRESTLING RING ARENA (8 cols) */}
              <div className="lg:col-span-8 space-y-4">
                <section className="relative rounded-2xl overflow-hidden border-2 border-emerald-400/50 bg-[#060911] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xl">
                  <div
                    className="absolute inset-0 bg-cover bg-center opacity-30 pointer-events-none"
                    style={{ backgroundImage: `url(${ARENA_BACKDROP_URL})` }}
                  />
                  <div className="absolute -top-24 left-1/4 w-72 h-72 bg-emerald-500/20 blur-3xl pointer-events-none" />
                  <div className="absolute -top-24 right-1/4 w-72 h-72 bg-blue-500/20 blur-3xl pointer-events-none" />

                  {/* TOP OPPONENT CARD QUEUE STRIP (LIKE SUPERCARD VIDEO) */}
                  <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 bg-black/75 border border-white/10 rounded-xl px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center -space-x-2 space-x-reverse" dir="ltr">
                        {Array.from({ length: Math.min(4, Math.max(1, oppDeckRemaining)) }).map((_, qIdx) => (
                          <div
                            key={qIdx}
                            className={`w-8 h-11 rounded-md border flex items-center justify-center text-[7px] font-condensed font-black shadow-md ${
                              qIdx === 0
                                ? 'border-rose-400 bg-gradient-to-b from-rose-900 to-slate-950 text-rose-200 z-10'
                                : 'border-white/25 bg-gradient-to-b from-slate-800 to-black text-slate-400'
                            }`}
                          >
                            {qIdx === 0 ? 'NEXT' : 'RR'}
                          </div>
                        ))}
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-black text-rose-300 font-condensed tracking-wider">
                          OPPONENTS LEFT: {oppDeckRemaining}/12
                        </div>
                        <div className="text-xs font-black text-white">
                          المباراة #{boutNumber} · <span className="text-emerald-300 font-stats">{runPoints} نقطة</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                      {consecutiveWins >= 2 && (
                        <span className="px-2 py-0.5 rounded bg-orange-500/20 text-orange-300 border border-orange-400/40 flex items-center gap-1">
                          <Flame className="w-3.5 h-3.5" />
                          <span>ستريك {consecutiveWins} (+3)</span>
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-1 rounded-lg border font-condensed tracking-wider ${
                          boutNumber % 2 === 1
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                            : 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                        }`}
                      >
                        {boutNumber % 2 === 1 ? 'YOUR CHOICE · دورك' : "OPPONENT'S CHOICE · دور الخصم"}
                      </span>
                    </div>
                  </div>

                  {/* RING ARENA FLOOR + THREE ROPES + RING POSTS */}
                  <div className="relative z-10 rounded-2xl border-2 border-slate-400/45 bg-gradient-to-b from-slate-900/80 via-[#080D16]/95 to-slate-900/90 px-3 sm:px-5 pt-7 pb-8 overflow-hidden shadow-[inset_0_0_40px_rgba(0,0,0,0.85)]">
                    {/* Ring Corner Posts */}
                    <div className="absolute top-0 left-0 bottom-0 w-2.5 bg-gradient-to-b from-blue-500 via-slate-300 to-blue-800 shadow-[0_0_12px_rgba(37,99,235,0.6)]" />
                    <div className="absolute top-0 right-0 bottom-0 w-2.5 bg-gradient-to-b from-red-500 via-slate-300 to-red-800 shadow-[0_0_12px_rgba(220,38,38,0.6)]" />
                    {/* Three Horizontal Ring Ropes */}
                    <div className="absolute inset-x-2.5 top-5 h-1.5 bg-gradient-to-r from-red-600 via-red-400 to-red-600 shadow-[0_0_10px_rgba(220,38,38,0.7)] pointer-events-none" />
                    <div className="absolute inset-x-2.5 top-12 h-1.5 bg-gradient-to-r from-slate-300 via-white to-slate-300 shadow-[0_0_10px_rgba(255,255,255,0.55)] pointer-events-none" />
                    <div className="absolute inset-x-2.5 top-20 h-1.5 bg-gradient-to-r from-blue-600 via-sky-400 to-blue-600 shadow-[0_0_10px_rgba(37,99,235,0.7)] pointer-events-none" />

                    {/* Ring Mat Emblem */}
                    <div className="absolute inset-x-0 bottom-1.5 text-center text-[10px] font-condensed tracking-[0.28em] text-amber-300/75 font-black pointer-events-none">
                      WWE ROYAL RUMBLE · MATCH #{boutNumber}
                    </div>

                    <div className="relative z-10 flex items-center justify-around gap-2 sm:gap-4 pt-2">
                      {activeCard && (
                        <motion.div
                          animate={
                            clashPhase === 'clashing'
                              ? { x: -26, scale: 1.07 }
                              : clashPhase === 'result' && lastBoutResult && !lastBoutResult.didWin
                                ? { y: -48, x: 56, rotate: 22, opacity: 0.25 }
                                : { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }
                          }
                          transition={{ type: 'spring', stiffness: 230, damping: 18 }}
                          className="flex flex-col items-center gap-2"
                        >
                          <div className="text-[11px] font-black text-emerald-300 px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-400/35">
                            مصارعك
                          </div>
                          <SuperCard
                            card={activeCard}
                            size="sm"
                            highlightStats={[activeStat]}
                          />
                          <div className="w-36 space-y-1">
                            <div className="flex justify-between text-[10px] font-bold">
                              <span className="text-slate-300">لياقتك</span>
                              <span className="font-stats text-emerald-300">
                                {staminaMap[activeCard.instanceId] ?? 100}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-black border border-white/15 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-l from-emerald-400 to-lime-400 transition-all duration-300"
                                style={{ width: `${staminaMap[activeCard.instanceId] ?? 100}%` }}
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}

                      <div className="flex flex-col items-center justify-center min-w-[105px] text-center gap-2">
                        <AnimatePresence mode="wait">
                          {clashPhase === 'idle' && (
                            <motion.div
                              key="vs"
                              initial={{ scale: 0.8, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={{ scale: 0.8, opacity: 0 }}
                              className="flex flex-col items-center gap-1"
                            >
                              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-amber-500 to-red-600 flex items-center justify-center font-condensed font-black text-xl text-white shadow-[0_0_24px_rgba(245,158,11,0.75)] border-2 border-white/35">
                                VS
                              </div>
                              <span className="px-2 py-0.5 rounded bg-black/75 border border-sky-400/45 text-[10px] font-black text-sky-300">
                                {STAT_LABELS[activeStat].code}
                              </span>
                            </motion.div>
                          )}
                          {clashPhase === 'clashing' && (
                            <motion.div
                              key="clash"
                              initial={{ scale: 0.6 }}
                              animate={{ scale: [1, 1.25, 1] }}
                              transition={{ repeat: Infinity, duration: 0.35 }}
                              className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs shadow-lg"
                            >
                              اشتباك بالحلبة!
                            </motion.div>
                          )}
                          {clashPhase === 'finisher' && lastBoutResult && (
                            <motion.div
                              key="fin"
                              initial={{ scale: 0.5, opacity: 0 }}
                              animate={{ scale: 1.12, opacity: 1 }}
                              className="px-3.5 py-2 rounded-xl bg-red-600 text-white font-condensed font-black text-sm border border-amber-300 shadow-[0_0_25px_rgba(239,68,68,0.85)]"
                            >
                              {lastBoutResult.finisherName}!
                            </motion.div>
                          )}
                          {clashPhase === 'result' && lastBoutResult && (
                            <motion.div
                              key="res"
                              initial={{ y: 8, opacity: 0 }}
                              animate={{ y: 0, opacity: 1 }}
                              className={`px-3 py-2 rounded-xl border text-xs font-black space-y-0.5 ${
                                lastBoutResult.didWin
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-red-500/20 border-red-400 text-red-200'
                              }`}
                            >
                              <div>
                                {lastBoutResult.didWin
                                  ? `إقصاء فوق الحبل! +${lastBoutResult.pointsEarned} نقطة`
                                  : 'سقط مصارعك! طاقة الخصم نزلت'}
                              </div>
                              <div className="font-stats text-[10px] opacity-90">
                                {formatStat(lastBoutResult.playerScore)} vs {formatStat(lastBoutResult.oppScore)}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {opponentCard && (
                        <motion.div
                          animate={
                            clashPhase === 'clashing'
                              ? { x: 26, scale: 1.07 }
                              : clashPhase === 'result' && lastBoutResult?.didWin
                                ? { y: -48, x: -56, rotate: -22, opacity: 0.2 }
                                : { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }
                          }
                          transition={{ type: 'spring', stiffness: 230, damping: 18 }}
                          className="flex flex-col items-center gap-2"
                        >
                          <div className="text-[11px] font-black text-rose-300 px-2 py-0.5 rounded bg-rose-950/70 border border-rose-400/35">
                            الخصم {oppStamina < 100 ? '(منهك)' : ''}
                          </div>
                          <SuperCard
                            card={opponentCard}
                            size="sm"
                            highlightStats={[activeStat]}
                          />
                          <div className="w-36 space-y-1">
                            <div className="flex justify-between text-[10px] font-bold">
                              <span className="text-slate-300">لياقة الخصم</span>
                              <span
                                className={`font-stats ${
                                  oppStamina >= 75
                                    ? 'text-rose-300'
                                    : oppStamina >= 45
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                {oppStamina}%
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-black border border-white/15 overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  oppStamina >= 75
                                    ? 'bg-gradient-to-l from-rose-500 to-red-400'
                                    : oppStamina >= 45
                                      ? 'bg-gradient-to-l from-amber-500 to-yellow-400'
                                      : 'bg-gradient-to-l from-emerald-500 to-teal-400'
                                }`}
                                style={{ width: `${oppStamina}%` }}
                              />
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </div>

                  {/* REPLACEMENT SELECTION BANNER (SHOWN WHEN ACTIVE WRESTLER WAS ELIMINATED) */}
                  {isChoosingReplacement && (
                    <div className="relative z-20 space-y-3 bg-amber-950/40 border-2 border-amber-400/80 rounded-2xl p-4 shadow-2xl text-center animate-in fade-in zoom-in-95">
                      <div className="flex items-center justify-center gap-2 text-amber-300 font-black text-sm">
                        <Sparkles className="w-5 h-5 text-amber-400" />
                        <span>سقط مصارعك خارج الحلبة! اختر المصارع البديل التالي لدخول نزال الرويال رابل:</span>
                      </div>
                      <p className="text-xs text-slate-300">
                        الخصم ما زال في الحلبة مع لياقة منخفضة ({oppStamina}% لياقة). اختر من ينزل لمنازلته الآن:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[260px] overflow-y-auto p-1">
                        {eligibleFighters.map((fighter) => {
                          const tpl = getTemplate(fighter.templateId);
                          const stam = staminaMap[fighter.instanceId] ?? RUMBLE_BASE_STAMINA;
                          return (
                            <button
                              key={fighter.instanceId}
                              type="button"
                              onClick={() => handleSelectReplacementFighter(fighter)}
                              className="p-2.5 rounded-xl border border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/30 text-white flex flex-col items-center gap-1.5 transition-all hover:scale-105 cursor-pointer shadow-md"
                            >
                              <img
                                src={tpl.imageUrl}
                                alt={tpl.nameAr}
                                referrerPolicy="no-referrer"
                                className="w-12 h-14 rounded-lg object-cover object-top border border-white/25"
                              />
                              <div className="text-xs font-black text-white text-center leading-tight">
                                {tpl.nameAr}
                              </div>
                              <div className="text-[10px] font-stats text-emerald-300 font-bold">
                                {stam}% لياقة
                              </div>
                              <span className="px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-black">
                                إنزال للحلبة ⚔️
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* STAT PICKER BAR (MATCHING VIDEO: YOUR CHOICE / OPPONENT'S CHOICE) */}
                  {activeCard && !isChoosingReplacement && (
                    <div className="relative z-20 space-y-2 bg-black/70 border border-white/10 rounded-xl p-3">
                      <div className="flex items-center justify-between text-[11px] font-black">
                        <span className="text-slate-300">
                          {boutNumber % 2 === 1
                            ? 'دورك للاختيار (YOUR CHOICE): اضغط على الخاصية التي تنافس بها'
                            : 'دور الخصم: حدد أقوى خاصية لديه للمواجهة'}
                        </span>
                        <span className="font-stats text-amber-300">
                          المتاح بالحلبة: {eligibleFighters.length}/12
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2" dir="ltr">
                        {STAT_POOL.map((statKey) => {
                          const effStats = getEffectiveRumbleStats(
                            activeCard,
                            staminaMap[activeCard.instanceId] ?? RUMBLE_BASE_STAMINA
                          );
                          const isSelectedStat = activeStat === statKey;
                          const canPick = boutNumber % 2 === 1 && clashPhase === 'idle';
                          return (
                            <button
                              key={statKey}
                              type="button"
                              disabled={!canPick}
                              onClick={() => {
                                soundEngine.playClick();
                                setActiveStat(statKey);
                              }}
                              className={`py-2 px-2 rounded-xl border text-center transition-all ${
                                isSelectedStat
                                  ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_16px_rgba(250,204,21,0.45)]'
                                  : canPick
                                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-white cursor-pointer'
                                    : 'bg-black/40 border-white/5 text-slate-500 cursor-default'
                              }`}
                            >
                              <div className="font-condensed font-black text-xs tracking-wider">
                                {STAT_LABELS[statKey].code}
                              </div>
                              <div className="font-stats text-[11px] font-black">
                                {formatStat(effStats[statKey])}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!isChoosingReplacement && (
                    <div className="relative z-20 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={clashPhase !== 'idle' || !activeCard}
                        onClick={() => handleFightBout()}
                        className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 disabled:opacity-45 text-slate-950 font-black text-sm cursor-pointer shadow-lg flex items-center justify-center gap-2"
                      >
                        <Swords className="w-4 h-4" />
                        <span>اشتباك الآن ({STAT_LABELS[activeStat].code}) وحاول الإقصاء!</span>
                      </button>

                      <button
                        type="button"
                        disabled={clashPhase !== 'idle'}
                        onClick={() => finishRunNow(runPoints, runWins, runBestStreak)}
                        className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-slate-200 font-bold text-xs cursor-pointer"
                      >
                        إنهاء وحفظ النقاط
                      </button>
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT: 12-WRESTLER STAMINA ROSTER (LOCKED WHILE FIGHTING) */}
              <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0F1522] p-4 space-y-3 shadow-xl">
                <div className="flex flex-col gap-1 border-b border-white/10 pb-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      <span>كتيبة الرويال رابل ({eligibleFighters.length}/12 متاح)</span>
                    </span>
                    <span className="text-[10px] text-amber-300 font-bold">
                      {isChoosingReplacement ? 'اختر بديلاً الآن 👆' : 'في الحلبة حتى الخسارة'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {isChoosingReplacement
                      ? 'اختر أي مصارع لدخول الحلبة بدلاً من المصارع الذي خسر'
                      : 'المصارع الحالي يقاتل حتى الخسارة — لا يمكن التبديل أثناء النزال'}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 max-h-[360px] overflow-y-auto pr-1">
                  {squadCards.map((card) => {
                    const tpl = getTemplate(card.templateId);
                    const stam = staminaMap[card.instanceId] ?? 100;
                    const exhausted = stam < RUMBLE_MIN_STAMINA_TO_FIGHT;
                    const isSelected = activeCard?.instanceId === card.instanceId;
                    const canClickAsReplacement = isChoosingReplacement && !exhausted;

                    return (
                      <button
                        key={card.instanceId}
                        type="button"
                        disabled={!canClickAsReplacement}
                        onClick={() => {
                          if (canClickAsReplacement) {
                            handleSelectReplacementFighter(card);
                          }
                        }}
                        className={`p-2 rounded-xl border text-right flex items-center gap-2 transition-all ${
                          isSelected
                            ? 'border-emerald-400 bg-emerald-500/25 ring-1 ring-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                            : exhausted
                              ? 'border-white/5 bg-black/30 opacity-40 cursor-not-allowed'
                              : canClickAsReplacement
                                ? 'border-amber-400/80 bg-amber-500/15 hover:bg-amber-500/30 cursor-pointer animate-pulse'
                                : 'border-white/10 bg-black/45 opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <img
                          src={tpl.imageUrl}
                          alt={tpl.nameAr}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-cover object-top border border-white/20 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-black text-white truncate">
                            {tpl.nameAr}
                          </div>
                          <div className="font-stats text-[10px] text-emerald-300">
                            {stam}% {isSelected ? '· في الحلبة ⚔️' : exhausted ? '· تم إقصاؤه' : '· في الانتظار'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: VIEW DECK (IMPROVED 12-WRESTLER DECK BUILDER) ==================== */}
      {subTab === 'squad' && (
        <section className="rounded-2xl border border-amber-400/35 bg-[#0F1522] p-5 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="text-[11px] font-condensed tracking-widest text-amber-300 font-black">
                ROYAL RUMBLE DECK · 12 WRESTLERS
              </div>
              <h2 className="text-xl font-black text-white mt-0.5">
                عرض وإدارة ديسك الرويال رامبل (١٢ مصارعاً)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                إجمالي قوة الديسك: <strong className="font-stats text-amber-300">{formatStat(squadTotalOvr)}</strong> · اضغط على أي بطاقة لتبديلها فوراً من تشكيلتك.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFillSquad}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5 shadow"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>تعبئة أقوى ١٢ مصارع تلقائياً</span>
              </button>
              <button
                type="button"
                onClick={startNewRumbleRun}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5 shadow"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>دخول الحلبة بهذا الديسك</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
            {squadCards.map((card, idx) => {
              const tpl = getTemplate(card.templateId);
              const tCfg = TIER_CONFIG[card.tier];
              return (
                <button
                  key={`${card.instanceId}_${idx}`}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setEditingSlotIdx(idx);
                  }}
                  className="group rounded-xl border border-white/15 bg-gradient-to-b from-[#131A2B] to-[#080B12] hover:border-amber-400 p-2.5 flex flex-col items-center gap-1.5 cursor-pointer transition-all shadow-md"
                >
                  <div className="w-full flex items-center justify-between text-[10px] font-bold">
                    <span className="px-1.5 py-0.5 rounded bg-black/60 text-slate-300">
                      #{idx + 1}
                    </span>
                    <span style={{ color: tCfg.textHex }} className="font-condensed font-black">
                      {tCfg.nameEn}
                    </span>
                  </div>
                  <SuperCard card={card} size="sm" />
                  <span className="text-[11px] font-black text-white truncate max-w-full group-hover:text-amber-300">
                    {tpl.nameAr}
                  </span>
                  <div className="w-full flex items-center justify-between text-[10px] pt-1 border-t border-white/10">
                    <span className="text-slate-400">OVR</span>
                    <span className="font-stats font-black text-amber-300">
                      {formatStat(getCardOverall(card))}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ==================== TAB 3: LMS WEEKLY LEADERBOARD ==================== */}
      {subTab === 'leaderboard' && (
        <div className="space-y-4">
          {/* LMS Header + Monday Countdown + Sub-Tabs (YOUR RANK / GLOBAL / TEAM) */}
          <section className="rounded-2xl overflow-hidden border-2 border-sky-400/45 bg-gradient-to-b from-[#142038] via-[#0E1524] to-[#090D16] shadow-2xl">
            {/* Top Blue Header Bar */}
            <div className="px-5 py-3.5 bg-gradient-to-l from-[#1D355C] via-[#132544] to-[#1D355C] border-b border-sky-300/30 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-condensed text-lg sm:text-xl font-black tracking-wider text-white">
                  LMS LEADERBOARDS · الترتيب الأسبوعي للرويال رامبل
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300 font-bold mt-0.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>EVENT ENDS IN · ينتهي الأسبوع يوم الاثنين:</span>
                  <strong className="font-mono text-white">{countdownText}</strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!authUid && (
                  <button
                    type="button"
                    onClick={onRequestSignIn}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>ربط Gmail</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadLeaderboard()}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-bold text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingBoard ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>
            </div>

            {/* 3 LMS Leaderboard Tabs: YOUR RANK | GLOBAL | TEAM */}
            <div className="grid grid-cols-3 border-b border-white/10 bg-[#0A101B]">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setBoardTab('your_rank');
                }}
                className={`py-3 px-2 text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition-all ${
                  boardTab === 'your_rank'
                    ? 'bg-[#1D2F52] text-white border-sky-400'
                    : 'text-slate-400 hover:text-white border-transparent'
                }`}
              >
                <UserCheck className="w-4 h-4 text-sky-300" />
                <span>ترتيبك (YOUR RANK)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setBoardTab('global');
                }}
                className={`py-3 px-2 text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition-all ${
                  boardTab === 'global'
                    ? 'bg-[#1D2F52] text-white border-amber-400'
                    : 'text-slate-400 hover:text-white border-transparent'
                }`}
              >
                <Globe className="w-4 h-4 text-amber-300" />
                <span>العالمي (GLOBAL)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setBoardTab('team');
                }}
                className={`py-3 px-2 text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer border-b-2 transition-all ${
                  boardTab === 'team'
                    ? 'bg-[#1D2F52] text-white border-emerald-400'
                    : 'text-slate-400 hover:text-white border-transparent'
                }`}
              >
                <Users className="w-4 h-4 text-emerald-300" />
                <span>التيم (TEAM)</span>
              </button>
            </div>

            {/* Weekly Rewards Banner & End-of-Week Claim Lock */}
            <div className="p-4 sm:p-5 space-y-4">
              {availableWeeklyReward && nowMs >= weekEndsAt && (
                <div className="p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-black text-emerald-200">
                    🎉 انتهى الأسبوع! أنت في {availableWeeklyReward.titleAr} — استلم مكافأتك (
                    {formatRumbleRankRewardShort(myRank, myEntry?.points ?? 0)})
                  </div>
                  <button
                    type="button"
                    disabled={claimingWeekly}
                    onClick={() => void handleClaimWeekly()}
                    className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    {claimingWeekly ? 'جاري التسليم...' : 'استلام جائزة الأسبوع'}
                  </button>
                </div>
              )}

              {availableWeeklyReward && nowMs < weekEndsAt && (
                <div className="p-3.5 rounded-xl bg-amber-500/12 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-amber-200">
                    ⏳ مركزك الحالي #{myRank} يؤهلك لجائزة ({formatRumbleRankRewardShort(myRank, myEntry?.points ?? 0)}) — تُسلم تلقائياً بعد انتهاء الأسبوع يوم الإثنين ({countdownText}).
                  </div>
                </div>
              )}

              {alreadyClaimedThisWeek && (
                <div className="text-xs font-bold text-emerald-300 bg-emerald-950/30 border border-emerald-500/30 rounded-xl px-3.5 py-2">
                  ✓ تم استلام مكافأة الأسبوع {weekId} بالفعل.
                </div>
              )}

              {/* SUB-VIEW 1: YOUR RANK */}
              {boardTab === 'your_rank' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-sky-400/40 bg-black/45 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-sky-300">مركزك الحالي هذا الأسبوع</div>
                      <div className="text-2xl font-black text-white mt-0.5">
                        {myRank > 0 ? `المركز #${myRank} عالمياً` : 'غير مصنف بعد (0 نقطة)'}
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {myRank > 0
                          ? `مجموع نقاطك: ${formatStat(myEntry?.points ?? 0)} نقطة · انتصاراتك: ${myEntry?.wins ?? 0}`
                          : 'العب جولة رويال رامبل واحدة على الأقل ليظهر ترتيبك وتفتح جوائز الأسبوع!'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRewardsModal(true)}
                      className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-black text-xs cursor-pointer"
                    >
                      جدول جوائز المراكز
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-black text-slate-300">
                      المنافسون القريبون من ترتيبك
                    </div>
                    {yourRankWindowRows.map((row) => {
                      const trueIdx = displayLeaderboard.findIndex(
                        (r) => r.uid === row.uid && r.clientId === row.clientId
                      );
                      return renderLeaderboardRow(row, trueIdx >= 0 ? trueIdx : 0);
                    })}
                  </div>
                </div>
              )}

              {/* SUB-VIEW 2: GLOBAL */}
              {boardTab === 'global' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <span>
                      إجمالي اللاعبين المسجلين (Gmail + زوار):{' '}
                      <strong className="font-stats text-white">{displayLeaderboard.length}</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      اللاعبون بدون نقاط يظهرون بعلامة &quot;غير مصنف&quot;
                    </span>
                  </div>

                  <div className="space-y-2">
                    {displayLeaderboard.map((row, idx) => renderLeaderboardRow(row, idx))}
                  </div>
                </div>
              )}

              {/* SUB-VIEW 3: TEAM */}
              {boardTab === 'team' && (
                <div className="space-y-5">
                  {myServerTeam ? (
                    <div className="rounded-2xl border border-emerald-400/45 bg-gradient-to-br from-[#10251D] to-[#090E16] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={getTemplate(myServerTeam.emblemTemplateId).imageUrl}
                            alt={myServerTeam.name}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-xl object-cover object-top border-2 border-amber-400 shrink-0"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-stats font-black text-xs">
                                مركز التيم #{myServerTeam.teamRank}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-black ${
                                  getActivityLabel(myServerTeam.activityStatus).cls
                                }`}
                              >
                                <Activity className="w-3 h-3" />
                                <span>{getActivityLabel(myServerTeam.activityStatus).text}</span>
                              </span>
                            </div>
                            <h3 className="text-lg font-black text-white mt-1">{myServerTeam.name}</h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-center">
                          <div>
                            <div className="text-[10px] text-slate-400">نقاط التيم</div>
                            <div className="font-stats text-xl font-black text-emerald-300">
                              {formatStat(myServerTeam.teamPoints)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">الانتصارات</div>
                            <div className="font-stats text-xl font-black text-amber-300">
                              {myServerTeam.battlesWon}/{myServerTeam.battlesPlayed}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-white/10">
                        <div className="text-xs font-black text-emerald-300">
                          ترتيب أعضاء فريقك في الرويال رامبل العالمي ({teammatesWithRanks.length} أعضاء):
                        </div>
                        <div className="space-y-2">
                          {teammatesWithRanks.map((member) => {
                            const tpl = getTemplate(member.avatarTemplateId || 'roman_reigns');
                            return (
                              <div
                                key={member.clientId}
                                className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                                  member.isMe
                                    ? 'border-sky-400/60 bg-sky-950/30'
                                    : 'border-white/10 bg-black/45'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="px-2 py-1 rounded-lg bg-white/10 text-xs font-stats font-black text-amber-300 shrink-0">
                                    {member.globalRank > 0 ? `#${member.globalRank}` : 'غير مصنف'}
                                  </span>
                                  <img
                                    src={tpl.imageUrl}
                                    alt={member.name}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover object-top border border-amber-400/70 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-black text-white truncate">
                                      {member.name} {member.isMe ? '(أنت)' : ''}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      انتصارات رامبل: {member.wins}
                                    </div>
                                  </div>
                                </div>
                                <div className="font-stats text-xs font-black text-emerald-300 shrink-0">
                                  {formatStat(member.points)} نقطة
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-400/40 bg-black/40 p-5 text-center space-y-3">
                      <Shield className="w-9 h-9 text-amber-400 mx-auto" />
                      <div className="text-sm font-black text-white">
                        لست منضماً لأي تيم حالياً!
                      </div>
                      <p className="text-xs text-slate-300">
                        انضم لتيم أو أنشئ تيمك لمتابعة مركز التيم عالمياً ومعرفة ترتيب كل عضو معك في الرويال رامبل.
                      </p>
                      {onGoToTeams && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onGoToTeams();
                          }}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                        >
                          الانتقال إلى قسم التيمات
                        </button>
                      )}
                    </div>
                  )}

                  {/* Top Ranked Teams Globally */}
                  <div className="space-y-2">
                    <div className="text-xs font-black text-amber-300">
                      ترتيب الفرق العالمي (سلسلة مفتوحة)
                    </div>
                    {(activeServerPayload?.teams ?? []).map((team) => {
                      const act = getActivityLabel(team.activityStatus);
                      const isMyTeam = myServerTeam?.id === team.id;
                      return (
                        <div
                          key={team.id}
                          className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 ${
                            isMyTeam
                              ? 'border-emerald-400/60 bg-emerald-950/25'
                              : 'border-white/10 bg-[#0B101B]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 font-stats font-black text-xs flex items-center justify-center">
                              #{team.teamRank}
                            </span>
                            <img
                              src={getTemplate(team.emblemTemplateId).imageUrl}
                              alt={team.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-xl object-cover object-top border border-white/20"
                            />
                            <div>
                              <div className="text-xs font-black text-white">
                                {team.name} {isMyTeam ? '(فريقك)' : ''}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5 text-[10px]">
                                <span className={`px-1.5 py-0.5 rounded border font-bold ${act.cls}`}>
                                  {act.text}
                                </span>
                                <span className="text-slate-400">
                                  الأعضاء: {team.members.length} · انتصارات: {team.battlesWon}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="font-stats text-sm font-black text-emerald-300">
                            {formatStat(team.teamPoints)} نقطة
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* LMS Bottom Navigation Strip (VIEW DECK | LEADERBOARD | REWARDS) */}
            <div className="grid grid-cols-3 border-t border-white/10 bg-[#070B12] p-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setSubTab('squad');
                }}
                className="py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black text-slate-200 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                <span>عرض الديسك (VIEW DECK)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setBoardTab('global');
                }}
                className="py-2.5 rounded-lg bg-sky-500/20 border border-sky-400/50 text-xs font-black text-sky-200 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>الترتيب (LEADERBOARD)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setShowRewardsModal(true);
                }}
                className="py-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-black text-amber-300 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Award className="w-3.5 h-3.5" />
                <span>الجوائز (REWARDS)</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ==================== REWARDS BREAKDOWN MODAL ==================== */}
      {showRewardsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#111724] border-2 border-amber-400/55 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-400" />
                <span>جوائز الرويال رامبل الأسبوعية (كل يوم اثنين)</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRewardsModal(false)}
                className="px-3 py-1 rounded-lg bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                إغلاق
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-xl border border-amber-400/60 bg-amber-950/30 flex items-center justify-between">
                <span className="font-black text-amber-300">🥇 المركز #1</span>
                <span className="font-stats font-black text-white">200 Graded + كارد HOARD + 1000 كريديت</span>
              </div>
              <div className="p-3 rounded-xl border border-slate-300/50 bg-slate-900/60 flex items-center justify-between">
                <span className="font-black text-slate-200">🥈 المركز #2</span>
                <span className="font-stats font-black text-white">150 Graded + كارد RR &apos;26 + 700 كريديت</span>
              </div>
              <div className="p-3 rounded-xl border border-orange-400/50 bg-orange-950/30 flex items-center justify-between">
                <span className="font-black text-orange-300">🥉 المركز #3</span>
                <span className="font-stats font-black text-white">100 Graded + كارد WrestleMania + 450 كريديت</span>
              </div>
              <div className="p-3 rounded-xl border border-purple-400/40 bg-purple-950/25 flex items-center justify-between">
                <span className="font-black text-purple-300">🎖️ المركز #4</span>
                <span className="font-stats font-black text-white">35 Graded + كارد TITAN + 250 كريديت</span>
              </div>
              <div className="p-3 rounded-xl border border-cyan-400/40 bg-cyan-950/25 flex items-center justify-between">
                <span className="font-black text-cyan-300">🎖️ المركز #5</span>
                <span className="font-stats font-black text-white">20 Graded + كارد FORGED + 150 كريديت</span>
              </div>
              <div className="p-3 rounded-xl border border-emerald-400/35 bg-emerald-950/20 flex items-center justify-between">
                <span className="font-black text-emerald-300">🏅 المركز #6 فأعلى (بـنقاط)</span>
                <span className="font-stats font-black text-white">120 كريديت + بطاقة SWARM</span>
              </div>
              <div className="p-2.5 rounded-xl border border-white/10 bg-black/40 text-center text-slate-400">
                اللاعبون برصيد 0 نقطة يظهرون &quot;غير مصنف&quot; ولا يحصلون على مكافآت.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SWAP SQUAD CARD MODAL ==================== */}
      {editingSlotIdx !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#111724] border-2 border-emerald-400/60 p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-black text-white">
                تبديل المصارع في الخانة #{editingSlotIdx + 1}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlotIdx(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3 pr-1">
              {[...roster]
                .sort((a, b) => getCardOverall(b) - getCardOverall(a))
                .map((card) => {
                  const tpl = getTemplate(card.templateId);
                  return (
                    <button
                      key={card.instanceId}
                      type="button"
                      onClick={() => handleSwapSquadSlot(editingSlotIdx, card.instanceId)}
                      className="rounded-xl border border-white/10 bg-black/45 hover:border-emerald-400 p-2 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <SuperCard card={card} size="sm" />
                      <span className="text-[11px] font-black text-white truncate max-w-full">
                        {tpl.nameAr}
                      </span>
                      <span className="font-stats text-[10px] text-amber-300">
                        {formatStat(getCardOverall(card))}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
