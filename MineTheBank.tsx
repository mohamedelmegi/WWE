import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Coins,
  HelpCircle,
  Lock,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  MITB_DURATION_DAYS,
  MITB_REWARD_COST,
  MITB_REWARD_SLOTS,
  MITB_ROTATION_ENDS_AT,
} from '../data/mitbEvent';
import { ARENA_BACKDROP_URL, STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import {
  MitbRewardSlot,
  MitbState,
  PlayerCard,
  StatKey,
  SupportCard,
} from '../types/game';
import {
  calculateDraftPicksReward,
  checkFinisherProc,
  createCard,
  formatStat,
  generateMitbOpponents,
  getCardOverall,
  getCardStats,
  getSupport,
  getTemplate,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { BriefcaseIcon } from './BriefcaseIcon';
import {
  FloatingMitbCash,
  MitbBriefcaseExplosion,
  MitbRingClash3D,
  MitbStageIntroOverlay,
  MitbTitleEmblem,
  SteelLadderGraphic,
} from './MitbArenaStage';
import { SuperCard } from './SuperCard';

interface MineTheBankProps {
  mitb: MitbState;
  roster: PlayerCard[];
  playerSupportIds: string[];
  winMilestoneStreak?: number;
  onUpdateSquad: (squadIds: string[]) => void;
  onRunComplete: (params: {
    didWinBriefcase: boolean;
    isDraw?: boolean;
    nextMilestone?: number;
    redChargesEarned?: number;
    coinsEarned: number;
    creditsEarned: number;
    picksEarned: number;
    playedCardIds: string[];
  }) => void;
  onClaimRewardSlot: (slot: MitbRewardSlot, newCard: PlayerCard) => void;
  onGoToRoster: () => void;
}

type MitbPhase = 'LOBBY' | 'INTRO' | 'SELECTING' | 'CLASHING' | 'CLASH_RESULT' | 'RUN_OVER';

interface MitbRoundResult {
  roundNumber: number;
  stats: StatKey[];
  playerCard: PlayerCard;
  opponentCard: PlayerCard;
  playerSupport?: SupportCard;
  playerFinisher?: { cardName: string; finisher: string; bonus: number };
  opponentFinisher?: { cardName: string; finisher: string; bonus: number };
  playerTotal: number;
  opponentTotal: number;
  winner: 'player' | 'opponent' | 'draw';
}

interface PyramidSlot {
  slotIndex: number;
  card: PlayerCard | null;
  outcome: 'player' | 'opponent' | 'draw' | null;
}

const TOTAL_ROUNDS = 6;
const REMAINING_COUNTS = [6, 5, 4, 3, 2, 1];
const ALL_STATS: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];

function pickRoundStats(): StatKey[] {
  return [...ALL_STATS].sort(() => Math.random() - 0.5).slice(0, 2);
}

function scoreSingleCard(card: PlayerCard, stats: StatKey[], support?: SupportCard): number {
  const s = getCardStats(card);
  return stats.reduce((sum, k) => sum + s[k] + (support?.bonuses[k] ?? 0), 0);
}

function formatRemainingTime(ms: number): string {
  if (ms <= 0) return 'انتهت المدة';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) {
    return `${days} يوم و ${hours} ساعة`;
  }
  const mins = totalMinutes % 60;
  return `${hours} ساعة و ${mins} دقيقة`;
}

export const MineTheBank: React.FC<MineTheBankProps> = ({
  mitb,
  roster,
  playerSupportIds,
  winMilestoneStreak = 0,
  onUpdateSquad,
  onRunComplete,
  onClaimRewardSlot,
  onGoToRoster,
}) => {
  const [phase, setPhase] = useState<MitbPhase>('LOBBY');
  const [difficulty, setDifficulty] = useState<'normal' | 'hard'>('normal');
  const [editingSquad, setEditingSquad] = useState(false);

  const [challengerName, setChallengerName] = useState('منافسو الحقيبة');
  const [pyramidSlots, setPyramidSlots] = useState<PyramidSlot[]>([]);
  const [opponentPool, setOpponentPool] = useState<PlayerCard[]>([]);
  const [playerHand, setPlayerHand] = useState<PlayerCard[]>([]);
  const [removedPlayerCards, setRemovedPlayerCards] = useState<PlayerCard[]>([]);
  const [roundIndex, setRoundIndex] = useState(0);
  const [roundStats, setRoundStats] = useState<StatKey[]>(() => pickRoundStats());

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedOppId, setSelectedOppId] = useState<string | null>(null);
  const [usedSupportIds, setUsedSupportIds] = useState<string[]>([]);
  const [activeSupportId, setActiveSupportId] = useState<string | null>(null);

  const [roundHistory, setRoundHistory] = useState<MitbRoundResult[]>([]);
  const [pendingOutcome, setPendingOutcome] = useState<MitbRoundResult | null>(null);
  const [latestResult, setLatestResult] = useState<MitbRoundResult | null>(null);
  const [rescuePending, setRescuePending] = useState<MitbRoundResult | null>(null);
  const [lastSummary, setLastSummary] = useState<{
    didWinBriefcase: boolean;
    isDoubleBonus: boolean;
    coinsEarned: number;
    creditsEarned: number;
    picksEarned: number;
    hitTenBonus: boolean;
    redChargesEarned: number;
  } | null>(null);
  const [ringShake, setRingShake] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [poppedSlotId, setPoppedSlotId] = useState<string | null>(null);
  const [popPulseKey, setPopPulseKey] = useState(0);

  const timerRef = useRef<number | null>(null);
  const clashFinalizedRef = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30000);
    return () => {
      window.clearInterval(interval);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const squadCards = useMemo(() => {
    const mapped = mitb.squadIds
      .map((id) => roster.find((c) => c.instanceId === id))
      .filter((c): c is PlayerCard => Boolean(c));
    if (mapped.length >= 6) return mapped.slice(0, 7);
    return [...roster].sort((a, b) => getCardOverall(b) - getCardOverall(a)).slice(0, 7);
  }, [mitb.squadIds, roster]);

  const equippedSupports = useMemo(
    () =>
      playerSupportIds
        .map((id) => getSupport(id))
        .filter((s): s is SupportCard => Boolean(s)),
    [playerSupportIds]
  );

  const playerWins = roundHistory.filter((r) => r.winner === 'player').length;
  const oppWins = roundHistory.filter((r) => r.winner === 'opponent').length;
  const coinProgressPct = Math.min(100, Math.round((mitb.coins / MITB_REWARD_COST) * 100));
  const liveContractsTotal = playerWins * 5;
  const onTrackForDouble = playerWins - oppWins >= 2;

  const handleAutoBestSquad = () => {
    soundEngine.playClick();
    const top7 = [...roster]
      .sort((a, b) => getCardOverall(b) - getCardOverall(a))
      .slice(0, 7)
      .map((c) => c.instanceId);
    onUpdateSquad(top7);
  };

  const handleToggleSquadCard = (instanceId: string) => {
    soundEngine.playClick();
    const current = squadCards.map((c) => c.instanceId);
    if (current.includes(instanceId)) {
      if (current.length <= 6) return;
      onUpdateSquad(current.filter((id) => id !== instanceId));
    } else if (current.length >= 7) {
      onUpdateSquad([...current.slice(1), instanceId]);
    } else {
      onUpdateSquad([...current, instanceId]);
    }
  };

  const startMitbRun = () => {
    if (squadCards.length < 6) return;
    soundEngine.playBell();
    const generated = generateMitbOpponents(squadCards, difficulty);
    // Sort opponents so strongest sits at apex slot 0 (top of 1-2-3 pyramid)
    const sorted = [...generated.cards].sort((a, b) => getCardOverall(b) - getCardOverall(a));
    setChallengerName(generated.challengerName);
    setPyramidSlots(
      sorted.map((card, slotIndex) => ({
        slotIndex,
        card,
        outcome: null,
      }))
    );
    setOpponentPool(sorted);
    setPlayerHand(squadCards);
    setRemovedPlayerCards([]);
    setRoundIndex(0);
    setRoundStats(pickRoundStats());
    setSelectedPlayerId(null);
    setSelectedOppId(null);
    setUsedSupportIds([]);
    setActiveSupportId(null);
    setRoundHistory([]);
    setPendingOutcome(null);
    setLatestResult(null);
    setRescuePending(null);
    setLastSummary(null);
    setPhase('INTRO');
  };

  const commitFinalRoundOutcome = (outcome: MitbRoundResult) => {
    setOpponentPool((prev) => prev.filter((c) => c.instanceId !== outcome.opponentCard.instanceId));
    setPyramidSlots((prev) =>
      prev.map((slot) =>
        slot.card?.instanceId === outcome.opponentCard.instanceId
          ? { ...slot, card: null, outcome: outcome.winner }
          : slot
      )
    );
    setRoundHistory((prev) => [...prev, outcome]);
    setLatestResult(outcome);
    setRescuePending(null);
  };

  const finalizeClash = (outcome: MitbRoundResult) => {
    if (clashFinalizedRef.current) return;
    clashFinalizedRef.current = true;

    const nextHand = playerHand.filter((c) => c.instanceId !== outcome.playerCard.instanceId);
    setPlayerHand(nextHand);
    setRemovedPlayerCards((prev) => [...prev, outcome.playerCard]);

    if (activeSupportId) {
      setUsedSupportIds((prev) => [...prev, activeSupportId]);
    }

    setPendingOutcome(null);
    setSelectedPlayerId(null);
    setSelectedOppId(null);
    setActiveSupportId(null);

    // If player lost the clash against the opponent
    if (outcome.winner === 'opponent') {
      // Opponent stamina drains drastically down to ~22% after the brutal fight
      const drainedStamina = Math.max(15, Math.round(outcome.opponentTotal * 0.22));
      const weakenedOutcome: MitbRoundResult = {
        ...outcome,
        opponentTotal: drainedStamina,
      };

      if (nextHand.length > 0) {
        // Player has reserve cards! Prompt for reserve rescue with guaranteed victory
        setRescuePending(weakenedOutcome);
        setLatestResult(weakenedOutcome);
      } else {
        // All user cards ran out — opponent wins round immediately
        commitFinalRoundOutcome(weakenedOutcome);
      }
    } else {
      commitFinalRoundOutcome(outcome);
    }
    setPhase('CLASH_RESULT');
  };

  const handleUseReserveRescue = (reserveCard: PlayerCard) => {
    if (!rescuePending) return;
    soundEngine.playVictory();
    setPlayerHand((prev) => prev.filter((c) => c.instanceId !== reserveCard.instanceId));
    setRemovedPlayerCards((prev) => [...prev, reserveCard]);
    const reserveScore = scoreSingleCard(reserveCard, rescuePending.stats);
    // Overcomes the exhausted opponent with guaranteed victory and +5 contracts
    const rescuedOutcome: MitbRoundResult = {
      ...rescuePending,
      playerCard: reserveCard,
      playerTotal: Math.max(reserveScore, rescuePending.opponentTotal + 150),
      winner: 'player',
    };
    commitFinalRoundOutcome(rescuedOutcome);
  };

  const handleDeclineRescue = () => {
    if (!rescuePending) return;
    soundEngine.playClick();
    commitFinalRoundOutcome(rescuePending);
  };

  const executeClash = () => {
    if (phase !== 'SELECTING' || !selectedPlayerId || !selectedOppId) return;
    const chosenPlayer = playerHand.find((c) => c.instanceId === selectedPlayerId);
    const chosenOpp = opponentPool.find((c) => c.instanceId === selectedOppId);
    if (!chosenPlayer || !chosenOpp) return;

    soundEngine.playBell();

    const pSup = activeSupportId ? getSupport(activeSupportId) : undefined;
    const pBase = scoreSingleCard(chosenPlayer, roundStats, pSup);
    const oBase = scoreSingleCard(chosenOpp, roundStats);

    const pFin = checkFinisherProc([chosenPlayer], roundStats);
    const oFin = checkFinisherProc([chosenOpp], roundStats);

    const pTotal = pBase + (pFin?.bonus ?? 0);
    const oTotal = oBase + (oFin?.bonus ?? 0);

    const winner: MitbRoundResult['winner'] =
      pTotal > oTotal ? 'player' : oTotal > pTotal ? 'opponent' : 'draw';

    const outcome: MitbRoundResult = {
      roundNumber: roundIndex + 1,
      stats: roundStats,
      playerCard: chosenPlayer,
      opponentCard: chosenOpp,
      playerSupport: pSup,
      playerFinisher: pFin,
      opponentFinisher: oFin,
      playerTotal: pTotal,
      opponentTotal: oTotal,
      winner,
    };

    clashFinalizedRef.current = false;
    setPendingOutcome(outcome);
    setPhase('CLASHING');
  };

  const handleNextRoundOrFinish = () => {
    soundEngine.playClick();
    if (roundIndex + 1 >= TOTAL_ROUNDS || opponentPool.length === 0) {
      const totalPWins = roundHistory.filter((r) => r.winner === 'player').length;
      const totalOWins = roundHistory.filter((r) => r.winner === 'opponent').length;
      const sumPScore = roundHistory.reduce((acc, r) => acc + r.playerTotal, 0);
      const sumOScore = roundHistory.reduce((acc, r) => acc + r.opponentTotal, 0);

      const didWinBriefcase =
        totalPWins > totalOWins || (totalPWins === totalOWins && sumPScore >= sumOScore);
      const isDraw = totalPWins === totalOWins;
      const didWinRounds = totalPWins > totalOWins;
      const cleanSweep = didWinRounds && totalOWins === 0;

      const isDoubleBonus = didWinBriefcase && totalPWins - totalOWins >= 2;
      const baseWinCoins = difficulty === 'hard' ? 25 : 20;
      const coinsEarned = didWinBriefcase
        ? isDoubleBonus
          ? baseWinCoins * 2
          : baseWinCoins
        : 5;
      const creditsEarned = didWinBriefcase
        ? (difficulty === 'hard' ? 220 : 150) + (isDoubleBonus ? 80 : 0)
        : 45;

      const picksInfo = calculateDraftPicksReward({
        didWin: didWinRounds,
        isDraw,
        cleanSweep,
        currentWinMilestone: winMilestoneStreak,
      });
      const redChargesEarned = didWinBriefcase ? 2 : 1;

      if (isDoubleBonus) {
        soundEngine.playDoubleCoinsFanfare();
      } else if (didWinBriefcase) {
        soundEngine.playBriefcaseWin();
      } else {
        soundEngine.playDefeat();
      }

      onRunComplete({
        didWinBriefcase,
        isDraw,
        nextMilestone: picksInfo.nextMilestone,
        redChargesEarned,
        coinsEarned,
        creditsEarned,
        picksEarned: picksInfo.finalPicks,
        playedCardIds: removedPlayerCards.map((c) => c.instanceId),
      });

      setLastSummary({
        didWinBriefcase,
        isDoubleBonus,
        coinsEarned,
        creditsEarned,
        picksEarned: picksInfo.finalPicks,
        hitTenBonus: picksInfo.hitTenBonus,
        redChargesEarned,
      });
      setPhase('RUN_OVER');
      return;
    }

    const nextIdx = roundIndex + 1;
    setRoundIndex(nextIdx);
    setRoundStats(pickRoundStats());
    setLatestResult(null);
    if (opponentPool.length === 1) {
      setSelectedOppId(opponentPool[0].instanceId);
    } else {
      setSelectedOppId(null);
    }
    setPhase('SELECTING');
  };

  const handleBuySlot = (slot: MitbRewardSlot) => {
    if (!slot.isConfigured || !slot.templateId) return;
    if (Date.now() >= slot.expiresAt) return;
    const bought = mitb.purchaseCounts?.[slot.id] ?? 0;
    if (bought >= slot.maxPurchases) return;
    if (mitb.coins < slot.costCoins) return;
    soundEngine.playProCombine();
    const rewardCard = createCard(
      slot.templateId,
      slot.tier,
      slot.level,
      Boolean(slot.isPro),
      Boolean(slot.isPerfectPro),
      slot.customImageUrl
    );
    onClaimRewardSlot(slot, rewardCard);
  };

  if (roster.length < 6) {
    return (
      <div className="max-w-3xl mx-auto my-12 p-8 rounded-2xl bg-[#141926] border border-white/10 text-center space-y-4">
        <BriefcaseIcon className="w-12 h-10 mx-auto" />
        <h2 className="text-2xl font-black text-white">تحتاج إلى ٦ مصارعين على الأقل</h2>
        <p className="text-sm text-slate-400">
          إيفنت Money in the Bank يتطلب ٦ إلى ٧ مصارعين في قائمتك لخوض الجولات التنازلية الست.
        </p>
        <button
          type="button"
          onClick={onGoToRoster}
          className="px-6 py-2.5 rounded-lg bg-emerald-500 text-slate-950 font-black cursor-pointer"
        >
          تصفح قائمتي
        </button>
      </div>
    );
  }

  const selectedPlayerCard = playerHand.find((c) => c.instanceId === selectedPlayerId);
  const selectedOppCard = opponentPool.find((c) => c.instanceId === selectedOppId);
  const domSlot = MITB_REWARD_SLOTS[0];
  const livSlot = MITB_REWARD_SLOTS[1];
  const cenaSlot = MITB_REWARD_SLOTS[2];
  const domTpl = domSlot?.templateId ? getTemplate(domSlot.templateId) : null;
  const livTpl = livSlot?.templateId ? getTemplate(livSlot.templateId) : null;
  const cenaTpl = cenaSlot?.templateId ? getTemplate(cenaSlot.templateId) : null;

  // Pyramid Row Mapping: Apex (1 card), Middle (2 cards), Base (3 cards)
  const apexRow = pyramidSlots.slice(0, 1);
  const midRow = pyramidSlots.slice(1, 3);
  const baseRow = pyramidSlots.slice(3, 6);

  const baseRemaining = baseRow.filter((s) => s.card !== null);
  const midRemaining = midRow.filter((s) => s.card !== null);
  const apexRemaining = apexRow.filter((s) => s.card !== null);

  // Strict climbing order: Level 1 (Base, 3 cards) -> Level 2 (Mid, 2 cards - player picks one) -> Level 3 (Apex, Final Boss)
  const currentLevel: 1 | 2 | 3 =
    baseRemaining.length > 0 ? 1 : midRemaining.length > 0 ? 2 : 3;

  const isSlotUnlocked = (slot: PyramidSlot): boolean => {
    if (!slot.card) return false;
    if (slot.slotIndex >= 3 && slot.slotIndex <= 5) {
      return currentLevel === 1;
    }
    if (slot.slotIndex >= 1 && slot.slotIndex <= 2) {
      return currentLevel === 2;
    }
    if (slot.slotIndex === 0) {
      return currentLevel === 3;
    }
    return false;
  };

  const renderPyramidNode = (slot: PyramidSlot, isApex = false) => {
    if (!slot.card) {
      const won = slot.outcome === 'player';
      return (
        <motion.div
          key={`cleared_${slot.slotIndex}`}
          initial={{ scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className={`w-24 sm:w-28 h-32 sm:h-36 rounded-xl border flex flex-col items-center justify-center text-center p-2 ${
            won
              ? 'border-emerald-400/70 bg-emerald-950/55 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
              : 'border-red-500/35 bg-red-950/30'
          }`}
        >
          <BriefcaseIcon className="w-8 h-6 mb-1" />
          <div className={`font-stats text-sm font-black ${won ? 'text-amber-300' : 'text-red-300'}`}>
            {won ? '+5 عقد' : 'خسارة'}
          </div>
          <div className="text-[10px] text-slate-300 font-bold mt-0.5">
            {won ? 'انتصار نظيف' : 'تمت الإزالة'}
          </div>
        </motion.div>
      );
    }

    const unlocked = isSlotUnlocked(slot);
    const isTarget = selectedOppId === slot.card.instanceId;

    return (
      <div key={slot.card.instanceId} className="relative flex flex-col items-center">
        {isApex && (
          <div
            className={`mb-1 px-2 py-0.5 rounded font-condensed font-black text-[9px] tracking-wider shadow ${
              unlocked
                ? 'bg-amber-400 text-slate-950 animate-pulse ring-1 ring-amber-300'
                : 'bg-slate-850 text-slate-400 border border-white/10'
            }`}
          >
            {unlocked ? '⚔️ FINAL BOSS · متاح للمنازلة' : '🔒 FINAL BOSS · مقفل'}
          </div>
        )}
        <div className="relative">
          <SuperCard
            card={slot.card}
            size="sm"
            selected={isTarget}
            disabled={phase !== 'SELECTING' || !unlocked}
            highlightStats={roundStats}
            onClick={() => {
              if (phase !== 'SELECTING' || !unlocked) return;
              soundEngine.playClick();
              setSelectedOppId((prev) =>
                prev === slot.card?.instanceId ? null : (slot.card?.instanceId ?? null)
              );
            }}
          />
          {!unlocked && phase === 'SELECTING' && (
            <div
              className="absolute inset-0 rounded-xl bg-black/80 backdrop-blur-[1px] border border-white/10 flex flex-col items-center justify-center p-2 text-center cursor-not-allowed z-20 transition-all select-none"
              onClick={() => {
                soundEngine.playClick();
              }}
            >
              <div className="w-7 h-7 rounded-full bg-slate-900 border border-amber-400/50 flex items-center justify-center mb-1 shadow">
                <Lock className="w-4 h-4 text-amber-300" />
              </div>
              <span className="text-[10px] font-black text-amber-200">
                {slot.slotIndex === 0 ? 'قمة الهرم' : 'وسط الهرم'}
              </span>
              <span className="text-[9px] text-slate-300 mt-0.5 font-bold leading-tight">
                {currentLevel === 1
                  ? 'أكمل المستوى الأول أولاً'
                  : 'أكمل المستوى الثاني أولاً'}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      className={`relative rounded-2xl overflow-hidden border border-emerald-400/35 bg-[#05080D] shadow-2xl ${
        ringShake ? 'animate-ring-shake' : ''
      }`}
    >
      {/* Emerald Arena Backdrop + Drifting Cash */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={ARENA_BACKDROP_URL}
          alt="ساحة Money in the Bank"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_50%_at_50%_10%,rgba(16,185,129,0.28),transparent_68%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#04090A]/90 via-[#05090E]/82 to-[#04060A]/98" />
        <FloatingMitbCash density={phase === 'LOBBY' ? 'dense' : 'normal'} />
      </div>

      <div className="relative z-10 p-4 md:p-6 space-y-6">
        {/* Top WWE SuperCard Chrome HUD Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-emerald-400/20">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-b from-emerald-500/30 to-emerald-950/70 border border-emerald-400/55 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(16,185,129,0.35)]">
              <BriefcaseIcon className="w-9 h-7" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-emerald-400 tracking-wider font-condensed">
                MONEY IN THE BANK · 6-ROUND PYRAMID LADDER EVENT
              </div>
              <h1 className="text-2xl md:text-3xl font-black text-white">
                بطولة Money in the Bank
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-400" />
              <span>
                عقود الحقيبة:{' '}
                <strong className="font-stats text-amber-300 text-sm">{mitb.coins}</strong>
                <span className="text-slate-500 font-stats"> / {MITB_REWARD_COST}</span>
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="flex items-center gap-1.5">
              <BriefcaseIcon className="w-5 h-4" />
              <span>
                الحقائب:{' '}
                <strong className="font-stats text-emerald-300 text-sm">{mitb.briefcasesWon}</strong>
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              المواجهات: <strong className="font-stats text-white">{mitb.runsPlayed}</strong>
            </span>
          </div>
        </div>

        {/* ==================== LOBBY PHASE (PRO WWE SUPERCARD SHOWCASE) ==================== */}
        {phase === 'LOBBY' && (
          <div className="space-y-6">
            {/* Hero Stage Marquee with Crossed Ladders + Dominik & Liv Morgan + PLAY Console */}
            <div className="relative rounded-2xl overflow-hidden border border-emerald-400/45 bg-[radial-gradient(ellipse_70%_70%_at_50%_20%,rgba(16,185,129,0.32),rgba(6,10,15,0.96)_72%)] p-5 md:p-6">
              {/* Background Crossed Ladders */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-25 overflow-hidden">
                <SteelLadderGraphic className="w-16 h-80 -rotate-12 -mr-10" glow />
                <SteelLadderGraphic className="w-16 h-80 rotate-12 -ml-10" glow />
              </div>

              <div className="relative z-10 grid lg:grid-cols-12 gap-6 items-center">
                {/* Left/Center Spotlight Poster: MITB Marquee + Dominik Mysterio & Liv Morgan */}
                <div className="lg:col-span-6 flex flex-col items-center text-center space-y-4">
                  <MitbTitleEmblem />

                  {/* Dominik Mysterio, Liv Morgan & John Cena (HOARD) Stage Cutout */}
                  <div dir="ltr" className="relative flex items-end justify-center gap-2.5 sm:gap-3.5 pt-2">
                    {[
                      { slot: domSlot, tpl: domTpl, tilt: '-rotate-3' },
                      { slot: cenaSlot, tpl: cenaTpl, tilt: 'rotate-0 z-10 -translate-y-2' },
                      { slot: livSlot, tpl: livTpl, tilt: 'rotate-3' },
                    ].map(({ slot, tpl, tilt }) => {
                      if (!slot || !tpl) return null;
                      const isPopped = poppedSlotId === slot.id;
                      return (
                        <motion.button
                          key={isPopped ? `hero_${slot.id}_${popPulseKey}` : `hero_${slot.id}`}
                          type="button"
                          onClick={() => {
                            soundEngine.playProCombine();
                            setPoppedSlotId(slot.id);
                            setPopPulseKey((k) => k + 1);
                          }}
                          animate={
                            isPopped
                              ? { y: [0, -16, 0], scale: [1, 1.09, 1.04] }
                              : { y: [0, -5, 0] }
                          }
                          transition={
                            isPopped
                              ? { duration: 0.55 }
                              : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
                          }
                          className={`group relative w-24 sm:w-32 h-36 sm:h-44 rounded-2xl overflow-hidden border-2 ${
                            slot.tier === 'hoard' ? 'border-cyan-300/85' : 'border-emerald-300/75'
                          } bg-gradient-to-b from-emerald-900/50 via-slate-900 to-black shadow-[0_14px_32px_rgba(0,0,0,0.85)] cursor-pointer ${tilt}`}
                        >
                          <img
                            src={slot.customImageUrl || tpl.imageUrl}
                            alt={tpl.nameAr}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-2 py-2">
                            <div className="font-condensed text-[10px] font-black tracking-wider text-emerald-300">
                              MITB EXCLUSIVE
                            </div>
                            <div className="text-xs font-black text-white truncate">
                              {tpl.nameAr}
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}

                    {/* Glowing Briefcase Badge anchored between them */}
                    <div className="absolute -bottom-3 z-20 px-3 py-1.5 rounded-xl bg-black/90 border border-amber-300/80 shadow-[0_0_24px_rgba(250,204,21,0.65)]">
                      <BriefcaseIcon className="w-10 h-7" />
                    </div>
                  </div>

                  {/* Classic WWE SuperCard Chrome PLAY + 5 Bout Segments Bar */}
                  <div className="w-full max-w-md pt-3 space-y-2.5">
                    <button
                      type="button"
                      onClick={startMitbRun}
                      className="w-full py-3.5 px-5 rounded-xl border-2 border-emerald-200/80 bg-gradient-to-b from-slate-100 via-slate-200 to-slate-300 hover:brightness-105 text-slate-950 font-black shadow-[0_10px_28px_rgba(16,185,129,0.38)] flex items-center justify-between gap-3 cursor-pointer transition-all"
                    >
                      <span className="flex items-center gap-2 text-base sm:text-lg font-condensed tracking-wider">
                        <Play className="w-5 h-5 fill-emerald-600 text-emerald-600" />
                        <span>PLAY · ابدأ المواجهة الآن</span>
                      </span>
                      <div className="flex items-center gap-1" dir="ltr">
                        {[0, 1, 2, 3, 4].map((seg) => (
                          <span
                            key={seg}
                            className="w-2.5 h-5 rounded-[3px] bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 border border-slate-800 shadow-[0_0_8px_rgba(250,204,21,0.8)]"
                          />
                        ))}
                      </div>
                    </button>
                    <div className="text-[11px] font-bold text-emerald-300">
                      الجولات جاهزة · المسار: {difficulty === 'hard' ? 'التحدي الناري (+25 / 50 دبل)' : 'المسار القياسي (+20 / 40 دبل)'}
                    </div>
                  </div>
                </div>

                {/* Right: Difficulty Picker & Pyramid Rules */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="rounded-xl bg-black/75 border border-white/15 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-black text-white flex items-center gap-2">
                        <Swords className="w-4 h-4 text-emerald-400" />
                        <span>نظام الهرم التنازلي والسلالم (٦ جولات)</span>
                      </h2>
                      <span className="font-stats text-xs font-black text-amber-300">2X DOUBLE</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      في كل جولة يظهر لك هرم من <strong className="text-white">٦ خصوم</strong> تحيط به السلالم وصناديق الخصائص المضيئة. اختر مصارعاً من تشكيلتك وخصماً من الهرم لدخول الحلبة من الممر المضيء! الفوز بفارق جولتين أو أكثر يضاعف عقودك تلقائياً (<strong className="text-amber-300">2X = 40 أو 50 عقداً</strong>).
                    </p>

                    <div className="flex items-center justify-between gap-1.5 bg-[#090F17] border border-emerald-500/25 rounded-xl p-2.5 text-center">
                      {REMAINING_COUNTS.map((count, i) => (
                        <div key={count} className="flex-1">
                          <div className="text-[10px] text-slate-400">ج{i + 1}</div>
                          <div className="font-stats text-sm font-black text-emerald-300">{count}</div>
                        </div>
                      ))}
                      <div className="pl-2 pr-1 text-amber-300 flex items-center">
                        <BriefcaseIcon className="w-6 h-5" />
                      </div>
                    </div>
                  </div>

                  {/* Difficulty Selector */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setDifficulty('normal');
                      }}
                      className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer ${
                        difficulty === 'normal'
                          ? 'bg-emerald-500/20 border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                          : 'bg-black/65 border-white/15 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-white">المسار القياسي</span>
                        <span className="font-stats text-sm font-black text-emerald-300">+20 · 40</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        ٢٠ عقداً (أو ٤٠ دبل عند الفوز بفارق جولتين+)
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setDifficulty('hard');
                      }}
                      className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer ${
                        difficulty === 'hard'
                          ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                          : 'bg-black/65 border-white/15 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-white">التحدي الناري</span>
                        <span className="font-stats text-sm font-black text-amber-300">+25 · 50</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        ٢٥ عقداً (أو ٥٠ دبل عند التفوق الكاسح!)
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* PRO CONTRACT STORE (DOMINIK MYSTERIO & LIV MORGAN) */}
            <div className="rounded-2xl bg-gradient-to-b from-[#111924] to-[#0A0E16] border border-emerald-500/35 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
                    <BriefcaseIcon className="w-6 h-5" />
                    <span>متجر العقود — جوائز Money in the Bank الحصرية</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    اجمع عقود الحقيبة لاستلام دومينيك ميستيريو وليف مورغان (١٠٠ عقد) وجون سينا تير HOARD (١٥٠ عقد).
                  </p>
                </div>

                <div className="font-stats text-base font-black text-emerald-300">
                  {mitb.coins} / {MITB_REWARD_COST} عقد
                </div>
              </div>

              <div className="h-3 rounded-full bg-slate-900 border border-white/15 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${coinProgressPct}%` }}
                  transition={{ duration: 0.45 }}
                  className="h-full bg-gradient-to-l from-emerald-400 via-teal-400 to-amber-400"
                />
              </div>

              {(() => {
                const activeSlots = MITB_REWARD_SLOTS.filter((slot) => now < slot.expiresAt);
                const rotationRemainingMs = Math.max(0, MITB_ROTATION_ENDS_AT - now);

                if (activeSlots.length === 0) {
                  return (
                    <div className="rounded-xl bg-[#0E131D] border border-white/10 p-6 text-center space-y-2">
                      <Clock className="w-8 h-8 text-amber-400 mx-auto" />
                      <div className="text-base font-black text-white">
                        انتهت مدة العرض ({MITB_DURATION_DAYS} يوماً) وتمت إزالة البطاقتين
                      </div>
                      <p className="text-xs text-slate-400">
                        تحتفظ بجميع عقود الحقيبة الخاصة بك للموسم القادم.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-black/60 border border-amber-400/25 rounded-xl px-3.5 py-2.5">
                      <span className="flex items-center gap-1.5 font-bold text-amber-300">
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>
                          تجديد المتجر خلال ({MITB_DURATION_DAYS} يوماً):{' '}
                          <strong className="font-stats text-white">
                            {formatRemainingTime(rotationRemainingMs)}
                          </strong>
                        </span>
                      </span>
                      <span className="text-slate-400 font-bold">
                        الحد الأقصى: <strong className="text-emerald-300 font-stats">٣ بطاقات</strong> لكل مصارع
                      </span>
                    </div>

                    <div className="grid md:grid-cols-3 gap-4">
                      {activeSlots.map((slot) => {
                        const boughtCount = mitb.purchaseCounts?.[slot.id] ?? 0;
                        const maxedOut = boughtCount >= slot.maxPurchases;
                        const canAfford = mitb.coins >= slot.costCoins;
                        const previewCard =
                          slot.isConfigured && slot.templateId
                            ? createCard(
                                slot.templateId,
                                slot.tier,
                                slot.level,
                                Boolean(slot.isPro),
                                Boolean(slot.isPerfectPro),
                                slot.customImageUrl
                              )
                            : null;

                        const isPopped = poppedSlotId === slot.id;
                        const slotTpl = previewCard ? getTemplate(previewCard.templateId) : null;

                        return (
                          <div
                            key={slot.id}
                            className="rounded-2xl border border-emerald-400/45 bg-gradient-to-br from-[#16202F] via-[#101622] to-[#0A0E16] p-4 flex flex-col sm:flex-row items-center gap-4 relative overflow-visible shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
                          >
                            {previewCard && slotTpl && (
                              <motion.div
                                key={isPopped ? `pop_${slot.id}_${popPulseKey}` : `idle_${slot.id}`}
                                animate={
                                  isPopped
                                    ? {
                                        y: [0, -18, 4, -8, 0],
                                        rotate: [0, -5, 5, -2, 0],
                                        scale: [1, 1.12, 1.04, 1.07, 1.04],
                                      }
                                    : { y: [0, -4, 0], rotate: [0, 0.8, 0] }
                                }
                                transition={
                                  isPopped
                                    ? { duration: 0.65, ease: [0.16, 1, 0.3, 1] }
                                    : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
                                }
                                className="shrink-0 relative cursor-pointer"
                              >
                                {isPopped && (
                                  <motion.div
                                    initial={{ opacity: 0, y: 12, scale: 0.7 }}
                                    animate={{ opacity: 1, y: -14, scale: 1.08 }}
                                    exit={{ opacity: 0 }}
                                    transition={{ duration: 0.3 }}
                                    className="absolute -top-6 inset-x-0 z-30 flex flex-col items-center pointer-events-none"
                                  >
                                    <img
                                      src={slot.customImageUrl || slotTpl.imageUrl}
                                      alt={slotTpl.nameEn}
                                      referrerPolicy="no-referrer"
                                      className="w-20 h-20 rounded-full object-cover object-top border-2 border-amber-400 shadow-[0_0_24px_rgba(250,204,21,0.85)]"
                                    />
                                    <span className="mt-1 px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-condensed font-black text-[10px] tracking-wider shadow">
                                      {slotTpl.finisher}!
                                    </span>
                                  </motion.div>
                                )}
                                <SuperCard
                                  card={previewCard}
                                  size="sm"
                                  selected={isPopped}
                                  onClick={() => {
                                    soundEngine.playProCombine();
                                    setPoppedSlotId(slot.id);
                                    setPopPulseKey((k) => k + 1);
                                  }}
                                />
                                <div className="text-[10px] text-center text-emerald-300/90 font-bold mt-1.5">
                                  اضغط على الكارت للعرض الحماسي
                                </div>
                              </motion.div>
                            )}

                            <div className="flex-1 flex flex-col justify-between gap-3 text-center sm:text-right">
                              <div className="space-y-1.5">
                                <div className="text-xs font-extrabold text-emerald-400 font-condensed">
                                  CONTRACT STORE · {slot.costCoins} CONTRACTS
                                </div>
                                <h3 className="text-lg font-black text-white">
                                  {previewCard
                                    ? getTemplate(previewCard.templateId).nameAr
                                    : slot.titleAr}
                                </h3>
                                <p className="text-xs text-slate-400 leading-relaxed">
                                  {slot.subtitleAr}
                                </p>
                                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-[11px] font-bold pt-0.5">
                                  <span className="text-amber-300 font-stats">
                                    المتاح: {boughtCount} / {slot.maxPurchases}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-600">·</span>
                                  <span className="text-slate-300 font-stats">
                                    متبقي: {formatRemainingTime(slot.expiresAt - now)}
                                  </span>
                                </div>
                              </div>

                              {maxedOut ? (
                                <div className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-black text-emerald-400">
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>وصلت للحد الأقصى ({slot.maxPurchases} / {slot.maxPurchases})</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canAfford}
                                  onClick={() => handleBuySlot(slot)}
                                  className={`px-5 py-2.5 rounded-xl font-black text-xs transition-colors flex items-center justify-center gap-2 ${
                                    canAfford
                                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow-[0_6px_18px_rgba(16,185,129,0.3)]'
                                      : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-white/10'
                                  }`}
                                >
                                  <Coins className="w-4 h-4" />
                                  <span>
                                    {canAfford
                                      ? `استلام مقابل ${slot.costCoins} عقد (${boughtCount}/${slot.maxPurchases})`
                                      : `تحتاج ${slot.costCoins - mitb.coins} عقد إضافي`}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 7-Wrestler Squad Console */}
            <div className="rounded-2xl bg-black/70 border border-white/10 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-white">
                    تشكيلة الـ {squadCards.length} مصارعين لـ Money in the Bank
                  </h3>
                  <p className="text-xs text-slate-400">
                    كل مصارع تستخدمه في جولة يخرج من يدك لبقية المواجهة، اختر فريقاً متوازناً وقوياً.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoBestSquad}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-xs font-black text-emerald-300 cursor-pointer"
                  >
                    AUTOFILL · أقوى ٧ تلقائياً
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setEditingSquad((v) => !v);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{editingSquad ? 'إغلاق التعديل' : 'EDIT DECK · تعديل الفريق'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-2.5">
                {squadCards.map((card) => (
                  <SuperCard key={card.instanceId} card={card} size="sm" />
                ))}
              </div>

              {editingSquad && (
                <div className="rounded-xl bg-[#0D121C] border border-emerald-400/30 p-3 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-300">
                    اضغط على أي مصارع لإضافته أو إزالته من فريق الـ ٧ (الحد الأدنى ٦):
                  </div>
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                    {[...roster]
                      .sort((a, b) => getCardOverall(b) - getCardOverall(a))
                      .map((card) => {
                        const selected = squadCards.some((c) => c.instanceId === card.instanceId);
                        const tpl = getTemplate(card.templateId);
                        const tier = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
                        return (
                          <button
                            key={card.instanceId}
                            type="button"
                            onClick={() => handleToggleSquadCard(card.instanceId)}
                            className={`p-2 rounded-lg border text-right flex items-center gap-2 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-emerald-500/20 border-emerald-400'
                                : 'bg-[#121826] border-white/10 hover:border-white/25'
                            }`}
                          >
                            <img
                              src={tpl.imageUrl}
                              alt={tpl.nameEn}
                              referrerPolicy="no-referrer"
                              className="w-9 h-11 rounded object-cover object-top shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div
                                className="font-condensed text-[9px] font-extrabold truncate"
                                style={{ color: tier.textHex }}
                              >
                                {tier.nameEn}
                              </div>
                              <div className="text-xs font-black text-white truncate">
                                {tpl.nameEn}
                              </div>
                              <div className="text-[10px] font-stats text-slate-400">
                                OVR {formatStat(getCardOverall(card))}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== INTRO BLAST GATE & RAMP FLY-THROUGH ==================== */}
        {phase === 'INTRO' && (
          <MitbStageIntroOverlay
            challengerName={challengerName}
            onComplete={() => setPhase('SELECTING')}
          />
        )}

        {/* ==================== ACTIVE 6-ROUND PYRAMID & LADDER ARENA ==================== */}
        {(phase === 'SELECTING' || phase === 'CLASHING' || phase === 'CLASH_RESULT') && (
          <div className="space-y-5">
            {/* Top Score & Round Tracker */}
            <div className="flex flex-wrap items-center justify-between gap-4 bg-black/75 border border-emerald-400/30 rounded-xl p-4">
              <div className="space-y-1">
                <div className="text-xs font-extrabold text-emerald-400">
                  الجولة {roundIndex + 1} من {TOTAL_ROUNDS} ·{' '}
                  {opponentPool.length === 1
                    ? 'قمة الهرم: النهائي الحاسم على الحقيبة!'
                    : `الهرم الماسي · ${opponentPool.length} منافسين متبقين`}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span>خصائص هذه الجولة:</span>
                  <strong className="text-amber-300">
                    {roundStats.map((s) => `${STAT_LABELS[s].ar} (${STAT_LABELS[s].code})`).join(' + ')}
                  </strong>
                </div>
              </div>

              {/* 6-Step Elimination Ladder Progress */}
              <div className="flex items-center gap-1.5">
                {REMAINING_COUNTS.map((cnt, i) => {
                  const past = roundHistory[i];
                  const isCurrent = i === roundIndex;
                  return (
                    <div
                      key={cnt}
                      className={`w-8 h-8 rounded-lg border font-stats text-xs font-black flex items-center justify-center ${
                        past
                          ? past.winner === 'player'
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                            : past.winner === 'opponent'
                              ? 'bg-red-500/25 border-red-400 text-red-300'
                              : 'bg-amber-500/25 border-amber-400 text-amber-300'
                          : isCurrent
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                            : 'bg-slate-900/80 border-white/10 text-slate-500'
                      }`}
                    >
                      {cnt}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-5">
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">أنت</div>
                  <div className="font-stats text-2xl font-black text-emerald-400">{playerWins}</div>
                </div>
                <div className="font-condensed text-sm font-black text-amber-400">VS</div>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">{challengerName}</div>
                  <div className="font-stats text-2xl font-black text-red-400">{oppWins}</div>
                </div>
              </div>
            </div>

            {/* PRO LADDER PYRAMID BOARD (1 - 2 - 3 OPPONENT PYRAMID + ACTIVE STAT BOXES + 2X BRIEFCASE) */}
            {phase === 'SELECTING' && (
              <div className="relative rounded-2xl border border-emerald-400/35 bg-[radial-gradient(ellipse_65%_65%_at_50%_15%,rgba(16,185,129,0.22),rgba(6,10,16,0.96)_78%)] p-4 md:p-6 overflow-hidden">
                {/* Framing Emerald Steel Ladders behind Pyramid */}
                <div className="hidden md:flex justify-between absolute inset-x-10 inset-y-6 pointer-events-none opacity-45">
                  <SteelLadderGraphic className="w-8 h-full -rotate-3" glow />
                  <SteelLadderGraphic className="w-8 h-full rotate-3" glow />
                </div>

                {/* Top Corner Live Contracts Earned Counter */}
                <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/80 border border-emerald-400/45">
                    <BriefcaseIcon className="w-6 h-4" />
                    <span className="text-xs font-bold text-slate-300">عقود الجولة المكتسبة:</span>
                    <strong className="font-stats text-sm font-black text-emerald-300">
                      +{liveContractsTotal}
                    </strong>
                    {onTrackForDouble && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-condensed font-black text-[10px]">
                        2X قريب!
                      </span>
                    )}
                  </div>

                  {/* Active Stat Boxes Next to Pyramid (Matches WWE SuperCard Video) */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400">الخصائص المضيئة:</span>
                    {ALL_STATS.map((statKey) => {
                      const active = roundStats.includes(statKey);
                      return (
                        <div
                          key={statKey}
                          className={`px-2.5 py-1 rounded-lg border font-condensed font-black text-xs tracking-wider ${
                            active
                              ? 'border-emerald-300 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                              : 'border-white/10 bg-black/50 text-slate-600'
                          }`}
                        >
                          {STAT_LABELS[statKey].code}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Pyramid Apex: Hanging Briefcase + 2X Marker */}
                <div className="relative z-10 flex flex-col items-center space-y-4 w-full max-w-2xl mx-auto">
                  <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-black/85 border border-amber-300/75 shadow-[0_0_26px_rgba(250,204,21,0.45)]">
                    <BriefcaseIcon className="w-10 h-7" />
                    <div className="text-right">
                      <div className="font-condensed text-xs font-black tracking-wider text-amber-300">
                        MONEY IN THE BANK · هرم السلالم التدريجي (٣ مستويات)
                      </div>
                      <div className="text-[10px] text-slate-300">
                        تدرج بالترتيب: قاعدة الهرم ← وسط الهرم (خياران) ← قمة الهرم (النهائي)
                      </div>
                    </div>
                  </div>

                  {/* Level Progression Ladder Tracker */}
                  <div className="flex items-center justify-center gap-1.5 sm:gap-3 flex-wrap text-xs font-black">
                    <div
                      className={`px-3 py-1 rounded-lg border flex items-center gap-1.5 transition-all ${
                        currentLevel === 1
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.4)]'
                          : baseRemaining.length === 0
                            ? 'bg-slate-900 border-emerald-500/40 text-slate-400'
                            : 'bg-black/40 border-white/10 text-slate-600'
                      }`}
                    >
                      <span>المستوى ١: قاعدة الهرم</span>
                      <span className="text-[10px]">
                        {baseRemaining.length === 0 ? '✅ مكتمل' : `⚔️ نشط (${baseRemaining.length} متبقي)`}
                      </span>
                    </div>

                    <span className="text-slate-600 font-bold">←</span>

                    <div
                      className={`px-3 py-1 rounded-lg border flex items-center gap-1.5 transition-all ${
                        currentLevel === 2
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.4)]'
                          : midRemaining.length === 0
                            ? 'bg-slate-900 border-emerald-500/40 text-slate-400'
                            : 'bg-black/40 border-white/10 text-slate-600'
                      }`}
                    >
                      <span>المستوى ٢: وسط الهرم</span>
                      <span className="text-[10px]">
                        {midRemaining.length === 0
                          ? '✅ مكتمل'
                          : currentLevel === 2
                            ? '⚔️ نشط (اختر مصارعاً)'
                            : '🔒 مقفل'}
                      </span>
                    </div>

                    <span className="text-slate-600 font-bold">←</span>

                    <div
                      className={`px-3 py-1 rounded-lg border flex items-center gap-1.5 transition-all ${
                        currentLevel === 3
                          ? 'bg-amber-500/30 border-amber-400 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.5)]'
                          : apexRemaining.length === 0
                            ? 'bg-slate-900 border-emerald-500/40 text-slate-400'
                            : 'bg-black/40 border-white/10 text-slate-600'
                      }`}
                    >
                      <span>المستوى ٣: قمة الهرم</span>
                      <span className="text-[10px]">
                        {apexRemaining.length === 0
                          ? '✅ خُطفت الحقيبة'
                          : currentLevel === 3
                            ? '⚔️ النهائي الحاسم'
                            : '🔒 مقفل'}
                      </span>
                    </div>
                  </div>

                  {/* Row 1 (Apex - 1 Card) */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-bold text-amber-300/80">
                      [ المستوى ٣ · قمة الهرم والنهائي ]
                    </span>
                    <div className="flex justify-center gap-3">
                      {apexRow.map((slot) => renderPyramidNode(slot, true))}
                    </div>
                  </div>

                  {/* Row 2 (Middle - 2 Cards) */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-bold text-slate-400">
                      [ المستوى ٢ · وسط الهرم — خياران أمامك ]
                    </span>
                    <div className="flex flex-wrap justify-center gap-3 sm:gap-5">
                      {midRow.map((slot) => renderPyramidNode(slot))}
                    </div>
                  </div>

                  {/* Row 3 (Base - 3 Cards) */}
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-bold text-slate-400">
                      [ المستوى ١ · قاعدة الهرم — نقطة البداية ]
                    </span>
                    <div className="flex flex-wrap justify-center gap-3 sm:gap-5">
                      {baseRow.map((slot) => renderPyramidNode(slot))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Center Clash Box / 3D Stage Entrance / Round Result */}
            <div className="rounded-2xl border border-emerald-500/40 bg-black/80 p-4 md:p-6">
              {phase === 'SELECTING' && (
                <div className="flex flex-col md:flex-row items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    <div className="text-center">
                      <div className="text-[11px] text-emerald-300 font-bold mb-1.5">مصارعك</div>
                      {selectedPlayerCard ? (
                        <SuperCard
                          card={selectedPlayerCard}
                          size="sm"
                          highlightStats={roundStats}
                        />
                      ) : (
                        <div className="w-36 sm:w-40 h-52 sm:h-56 rounded-2xl border-2 border-dashed border-emerald-500/35 bg-emerald-950/15 flex flex-col items-center justify-center text-center p-3 text-xs text-slate-400">
                          <HelpCircle className="w-7 h-7 text-emerald-400/60 mb-1.5" />
                          <span>١. اختر مصارعاً من فريقك بالأسفل</span>
                        </div>
                      )}
                    </div>

                    <div className="font-condensed text-2xl font-black text-amber-400">VS</div>

                    <div className="text-center">
                      <div className="text-[11px] text-red-300 font-bold mb-1.5">الخصم المختار</div>
                      {selectedOppCard ? (
                        <SuperCard
                          card={selectedOppCard}
                          size="sm"
                          highlightStats={roundStats}
                        />
                      ) : (
                        <div className="w-36 sm:w-40 h-52 sm:h-56 rounded-2xl border-2 border-dashed border-red-500/35 bg-red-950/15 flex flex-col items-center justify-center text-center p-3 text-xs text-slate-400">
                          <HelpCircle className="w-7 h-7 text-red-400/60 mb-1.5" />
                          <span>٢. اختر منافساً من الهرم بالأعلى</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 text-center md:text-right space-y-3">
                    <div className="text-sm font-black text-white">
                      {opponentPool.length === 1
                        ? 'قمة الهرم! اهزم آخر منافس لتسلق السلم وخطف الحقيبة!'
                        : `تحدي الجولة ${roundIndex + 1}: ركّز على (${roundStats.map((s) => STAT_LABELS[s].ar).join(' و ')})`}
                    </div>
                    <p className="text-xs text-slate-400">
                      سيدخل المصارعان من مسرح Money in the Bank عبر الممر المضيء لحلبة السلالم، والخاسر سيُطرد من الحلبة.
                    </p>
                    <button
                      type="button"
                      disabled={!selectedPlayerId || !selectedOppId}
                      onClick={executeClash}
                      className="px-7 py-3 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 disabled:bg-slate-800 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-black text-sm cursor-pointer inline-flex items-center gap-2 shadow-[0_8px_22px_rgba(16,185,129,0.3)]"
                    >
                      <Swords className="w-4 h-4" />
                      <span>دخول الحلبة وتنفيذ المواجهة</span>
                    </button>
                  </div>
                </div>
              )}

              {phase === 'CLASHING' && pendingOutcome && (
                <MitbRingClash3D
                  playerCard={pendingOutcome.playerCard}
                  opponentCard={pendingOutcome.opponentCard}
                  winner={pendingOutcome.winner}
                  stats={pendingOutcome.stats}
                  playerSupport={pendingOutcome.playerSupport}
                  finisherName={
                    pendingOutcome.winner === 'player'
                      ? pendingOutcome.playerFinisher?.finisher
                      : pendingOutcome.winner === 'opponent'
                        ? pendingOutcome.opponentFinisher?.finisher
                        : undefined
                  }
                  isFinalRound={roundIndex + 1 >= TOTAL_ROUNDS || opponentPool.length === 1}
                  onImpact={() => {
                    setRingShake(true);
                    window.setTimeout(() => setRingShake(false), 340);
                  }}
                  onComplete={() => finalizeClash(pendingOutcome)}
                />
              )}

              {phase === 'CLASH_RESULT' && latestResult && (
                <AnimatePresence mode="wait">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="grid md:grid-cols-3 gap-5 items-center text-center"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <SuperCard
                        card={latestResult.playerCard}
                        size="sm"
                        highlightStats={latestResult.stats}
                      />
                      <div className="font-stats text-2xl font-black text-emerald-400">
                        {formatStat(latestResult.playerTotal)}
                      </div>
                      {latestResult.playerFinisher && (
                        <div className="text-[11px] text-amber-300 font-bold">
                          فينشر {latestResult.playerFinisher.finisher} (+
                          {formatStat(latestResult.playerFinisher.bonus)})
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div
                        className={`text-2xl sm:text-3xl font-black ${
                          latestResult.winner === 'player'
                            ? 'text-emerald-400'
                            : latestResult.winner === 'opponent'
                              ? 'text-red-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {latestResult.winner === 'player'
                          ? 'فزت وطردته فوق السلم!'
                          : latestResult.winner === 'opponent'
                            ? 'خسرت وطُردت من الحلبة'
                            : 'تعادل على الحلبة!'}
                      </div>
                      <p className="text-xs text-slate-400">
                        {latestResult.winner === 'player' ? (
                          <>
                            <strong className="text-emerald-300">
                              {getTemplate(latestResult.playerCard.templateId).nameAr}
                            </strong>{' '}
                            صعد السلم وألقى الخصم خارج الحلبة ليكسب +5 عقود!
                          </>
                        ) : latestResult.winner === 'opponent' ? (
                          <>
                            <strong className="text-red-300">
                              {getTemplate(latestResult.opponentCard.templateId).nameAr}
                            </strong>{' '}
                            تفوق في هذه الجولة.{' '}
                            {playerHand.length === 0 && (
                              <span className="text-amber-300 font-bold block mt-1">
                                انتهت جميع بطاقاتك الاحتياطية — الخصم يفوز بالجولة لعدم توفر بديل.
                              </span>
                            )}
                          </>
                        ) : (
                          'تمت إزالة البطاقة المستخدمة وإقصاء منافس الخصم.'
                        )}
                      </p>
                      {rescuePending ? (
                        <div className="space-y-3 rounded-xl border border-amber-400/55 bg-amber-950/35 p-3.5 text-center">
                          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 border-b border-amber-400/20 pb-2">
                            <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                              <Sparkles className="w-4 h-4 text-amber-400" />
                              <span>طاقة الخصم انهارت بالكامل بعد النزال!</span>
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 font-stats text-xs font-black">
                              طاقته الآن: {formatStat(rescuePending.opponentTotal)} (منهك القوى)
                            </span>
                          </div>
                          <p className="text-xs text-slate-300">
                            لديك بطاقة احتياطية في يدك ({playerHand.length} مصارعين متبقين). أرسل أي مصارع من يدك لإسقاط الخصم المنهك فوراً وحصد الـ +5 عقود:
                          </p>
                          <div className="flex flex-wrap justify-center gap-2">
                            {playerHand.map((resCard) => {
                              const rTpl = getTemplate(resCard.templateId);
                              return (
                                <button
                                  key={resCard.instanceId}
                                  type="button"
                                  onClick={() => handleUseReserveRescue(resCard)}
                                  className="px-3.5 py-2 rounded-xl border border-emerald-400/70 bg-emerald-500/20 hover:bg-emerald-500/35 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
                                >
                                  <img
                                    src={resCard.customImageUrl || rTpl.imageUrl}
                                    alt={rTpl.nameAr}
                                    referrerPolicy="no-referrer"
                                    className="w-7 h-7 rounded-md object-cover object-top border border-white/25"
                                  />
                                  <span>إنزال {rTpl.nameAr} (فوز مضمون)</span>
                                </button>
                              );
                            })}
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={handleDeclineRescue}
                              className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-slate-300 cursor-pointer"
                            >
                              تخطي وقبول خسارة الجولة
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleNextRoundOrFinish}
                          className="px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                        >
                          {roundIndex + 1 >= TOTAL_ROUNDS || opponentPool.length === 0
                            ? 'فتح حقيبة Money in the Bank'
                            : `الجولة التالية (${opponentPool.length} متبقي)`}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col items-center gap-2">
                      <SuperCard
                        card={latestResult.opponentCard}
                        size="sm"
                        highlightStats={latestResult.stats}
                      />
                      <div className="font-stats text-2xl font-black text-red-400">
                        {formatStat(latestResult.opponentTotal)}
                      </div>
                      {latestResult.opponentFinisher && (
                        <div className="text-[11px] text-red-300 font-bold">
                          فينشر {latestResult.opponentFinisher.finisher} (+
                          {formatStat(latestResult.opponentFinisher.bonus)})
                        </div>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              )}
            </div>

            {/* Bottom Player Hand Dock + Support Manager Slot */}
            <div className="rounded-2xl bg-black/75 border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-black text-emerald-300">
                  مصارعوك المتبقون ({playerHand.length}) — اختر مصارعاً واحداً لهذه الجولة:
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">الدعم (Manager):</span>
                  {equippedSupports.map((sup) => {
                    const used = usedSupportIds.includes(sup.id);
                    const active = activeSupportId === sup.id;
                    return (
                      <button
                        key={sup.id}
                        type="button"
                        disabled={used || phase !== 'SELECTING'}
                        onClick={() => setActiveSupportId((p) => (p === sup.id ? null : sup.id))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${
                          used
                            ? 'bg-slate-900 border-white/5 text-slate-600 line-through'
                            : active
                              ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                              : 'bg-[#171D2B] border-white/15 text-slate-200 cursor-pointer'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{sup.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                {playerHand.map((card) => (
                  <SuperCard
                    key={card.instanceId}
                    card={card}
                    size="md"
                    disabled={phase !== 'SELECTING'}
                    selected={selectedPlayerId === card.instanceId}
                    highlightStats={roundStats}
                    onClick={() => {
                      if (phase !== 'SELECTING') return;
                      soundEngine.playClick();
                      setSelectedPlayerId((prev) =>
                        prev === card.instanceId ? null : card.instanceId
                      );
                    }}
                  />
                ))}
              </div>

              {removedPlayerCards.length > 0 && (
                <div className="text-center text-[11px] text-slate-500 pt-1">
                  تم استخدامهم وإزالتهم ({removedPlayerCards.length}):{' '}
                  {removedPlayerCards.map((c) => getTemplate(c.templateId).nameEn).join(' · ')}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== RUN OVER SUMMARY WITH 2X BRIEFCASE EXPLOSION ==================== */}
        {phase === 'RUN_OVER' && lastSummary && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto py-6 text-center space-y-6"
          >
            <MitbBriefcaseExplosion
              didWinBriefcase={lastSummary.didWinBriefcase}
              isDoubleBonus={lastSummary.isDoubleBonus}
              coinsEarned={lastSummary.coinsEarned}
            />

            <div className="space-y-2">
              {lastSummary.isDoubleBonus && (
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400 text-amber-300 font-black text-xs mb-1">
                  <Sparkles className="w-4 h-4" />
                  <span>تفوق كاسح على الكمبيوتر · ربحت الدبل (2X عقود)!</span>
                </div>
              )}
              <h2 className="text-3xl font-black text-white">
                {lastSummary.didWinBriefcase
                  ? lastSummary.isDoubleBonus
                    ? 'انتصار ساحق ودبل عقود Money in the Bank!'
                    : 'مبروك! انتزعت حقيبة Money in the Bank!'
                  : 'انتهت الجولات الست دون خطف الحقيبة'}
              </h2>
              <p className="text-sm text-slate-300">
                النتيجة النهائية:{' '}
                <strong className="font-stats text-emerald-300">{playerWins}</strong> -{' '}
                <strong className="font-stats text-red-400">{oppWins}</strong>
              </p>
            </div>

            <div className="grid sm:grid-cols-4 gap-3 text-center">
              <div
                className={`rounded-xl bg-[#121826] border p-4 ${
                  lastSummary.isDoubleBonus
                    ? 'border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.25)]'
                    : 'border-emerald-400/30'
                }`}
              >
                <div className="text-xs text-slate-400">
                  {lastSummary.isDoubleBonus ? 'عقود الحقيبة (الدبل 2x!)' : 'عقود الحقيبة المكتسبة'}
                </div>
                <div
                  className={`font-stats text-2xl font-black mt-1 ${
                    lastSummary.isDoubleBonus ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  +{lastSummary.coinsEarned}
                </div>
              </div>
              <div className="rounded-xl bg-[#121826] border border-amber-400/30 p-4">
                <div className="text-xs text-slate-400">إجمالي عقودك الآن</div>
                <div className="font-stats text-2xl font-black text-amber-300 mt-1">
                  {mitb.coins} / {MITB_REWARD_COST}
                </div>
              </div>
              <div
                className={`rounded-xl bg-[#121826] border p-4 ${
                  lastSummary.hitTenBonus ? 'border-amber-400' : 'border-emerald-400/30'
                }`}
              >
                <div className="text-xs text-slate-400">
                  {lastSummary.hitTenBonus ? 'بونص ٣ انتصارات!' : 'سحبات اللوحة'}
                </div>
                <div className="font-stats text-2xl font-black text-emerald-300 mt-1">
                  +{lastSummary.picksEarned}
                </div>
              </div>
              <div className="rounded-xl bg-[#121826] border border-rose-500/35 p-4">
                <div className="text-xs text-slate-400">جارج حمراء + رصيد</div>
                <div className="font-stats text-lg font-black text-rose-300 mt-1">
                  +{lastSummary.redChargesEarned} جارج · +{lastSummary.creditsEarned}
                </div>
              </div>
            </div>

            {mitb.coins >= MITB_REWARD_COST && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/50 p-4 text-sm font-black text-emerald-200 flex items-center justify-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-300" />
                <span>وصلت إلى ١٠٠ عقد! يمكنك الآن استلام دومينيك ميستيريو أو ليف مورجان من المتجر.</span>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPhase('LOBBY');
                }}
                className="px-7 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm cursor-pointer inline-flex items-center gap-2"
              >
                <Trophy className="w-4 h-4" />
                <span>العودة لمتجر العقود واللعب</span>
              </button>
              <button
                type="button"
                onClick={startMitbRun}
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm cursor-pointer inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العب جولة حقيبة جديدة</span>
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
};
