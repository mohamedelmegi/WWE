import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Crown,
  Flame,
  Lock,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { RTG_STAGES } from '../data/rtgEvent';
import { ARENA_BACKDROP_URL, STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import {
  MatchStipulation,
  PlayerCard,
  RoundOutcome,
  RtgState,
  StatKey,
  SupportCard,
} from '../types/game';
import {
  calculateDraftPicksReward,
  checkFinisherProc,
  createCard,
  formatStat,
  generateRtgOpponent,
  getCardStats,
  getSupport,
  getTagCompatibility,
  getTemplate,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { ChampionshipBeltIcon } from './ChampionshipBeltIcon';
import { RingBattleStage } from './RingBattleStage';
import { SuperCard } from './SuperCard';

interface RoadToGloryProps {
  rtg: RtgState;
  playerDeck: PlayerCard[];
  playerSupportIds: string[];
  credits: number;
  winMilestoneStreak?: number;
  onRtgMatchComplete: (params: {
    didWin: boolean;
    isDraw?: boolean;
    nextMilestone?: number;
    redChargesEarned?: number;
    pointsEarned: number;
    usedTitleMatchTicket: boolean;
    boostCost: number;
    creditsEarned: number;
    picksEarned: number;
    playedCardIds: string[];
  }) => PlayerCard[]; // returns newly unlocked cards from this match
  onEquipNewCardToDeck: (cardInstanceId: string) => void;
  onRestartRtg: () => void;
  onGoToDeck: () => void;
}

type RtgPhase = 'LADDER' | 'SELECTING' | 'BOT_THINKING' | 'CLASH_RESULT' | 'MATCH_OVER';

const TITLE_MATCH_POINTS: Record<1 | 3 | 5, number> = {
  1: 6,
  3: 12,
  5: 20,
};

function buildStipulations(): MatchStipulation[] {
  const pool: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
  const pick = (n: number): StatKey[] => [...pool].sort(() => Math.random() - 0.5).slice(0, n);
  const r1 = pick(2);
  const r2 = pick(2);
  const r3 = pick(2);
  return [
    {
      roundNumber: 1,
      isTagTeam: false,
      stats: r1,
      title: `الجولة ١ · فردي: ${r1.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
    },
    {
      roundNumber: 2,
      isTagTeam: true,
      stats: r2,
      title: `الجولة ٢ · زوجي: ${r2.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
    },
    {
      roundNumber: 3,
      isTagTeam: false,
      stats: r3,
      title: `الجولة ٣ · الحسم: ${r3.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
    },
  ];
}

function computeSideScore(
  cards: PlayerCard[],
  stats: StatKey[],
  support?: SupportCard,
  isTagTeam = false
): { total: number; synergyBonus: number } {
  let raw = 0;
  for (const card of cards) {
    const s = getCardStats(card);
    for (const key of stats) {
      raw += s[key] + (support?.bonuses[key] ?? 0);
    }
  }
  let synergyBonus = 0;
  if (isTagTeam && cards.length === 2) {
    const compat = getTagCompatibility(cards[0], cards[1]);
    synergyBonus = Math.round(raw * compat.bonusRate);
  }
  return { total: raw + synergyBonus, synergyBonus };
}

export const RoadToGlory: React.FC<RoadToGloryProps> = ({
  rtg,
  playerDeck,
  playerSupportIds,
  credits,
  winMilestoneStreak = 0,
  onRtgMatchComplete,
  onEquipNewCardToDeck,
  onRestartRtg,
  onGoToDeck,
}) => {
  const [phase, setPhase] = useState<RtgPhase>('LADDER');
  const [difficulty, setDifficulty] = useState<1 | 3 | 5>(3);
  const [useTitleMatch, setUseTitleMatch] = useState(false);

  const [stipulations, setStipulations] = useState<MatchStipulation[]>(() => buildStipulations());
  const [opponent, setOpponent] = useState(() =>
    generateRtgOpponent(playerDeck, 3, rtg.currentStageIndex)
  );
  const [currentRoundIdx, setCurrentRoundIdx] = useState(0);
  const [usedPlayerIds, setUsedPlayerIds] = useState<string[]>([]);
  const [usedOppIds, setUsedOppIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [usedSupportIds, setUsedSupportIds] = useState<string[]>([]);
  const [activeSupportId, setActiveSupportId] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<RoundOutcome[]>([]);
  const [pendingOutcome, setPendingOutcome] = useState<RoundOutcome | null>(null);
  const [latestOutcome, setLatestOutcome] = useState<RoundOutcome | null>(null);
  const [unlockedCards, setUnlockedCards] = useState<PlayerCard[]>([]);
  const [lastPointsAwarded, setLastPointsAwarded] = useState(0);
  const [lastWasTitleMatch, setLastWasTitleMatch] = useState(false);
  const [lastMatchSummary, setLastMatchSummary] = useState<{
    picksEarned: number;
    hitTenBonus: boolean;
    redChargesEarned: number;
    isDraw: boolean;
  } | null>(null);
  const [ringShake, setRingShake] = useState(false);

  const timerRef = useRef<number | null>(null);
  const finalizedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const equippedSupports = useMemo(
    () =>
      playerSupportIds
        .map((id) => getSupport(id))
        .filter((s): s is SupportCard => Boolean(s)),
    [playerSupportIds]
  );

  const isAllComplete = rtg.claimedStages.length >= RTG_STAGES.length;
  const activeStage = RTG_STAGES[Math.min(rtg.currentStageIndex, RTG_STAGES.length - 1)];

  const activePreviewCard = useMemo(
    () =>
      createCard(
        activeStage.templateId,
        activeStage.tier,
        activeStage.level,
        Boolean(activeStage.isPro),
        Boolean(activeStage.isPerfectPro)
      ),
    [activeStage]
  );

  const stagePercent = Math.min(
    100,
    Math.round((rtg.currentPoints / activeStage.pointsRequired) * 100)
  );

  const playerWins = outcomes.filter((r) => r.winner === 'player').length;
  const opponentWins = outcomes.filter((r) => r.winner === 'opponent').length;
  const currentStip = stipulations[currentRoundIdx];
  const requiredCount = currentStip?.isTagTeam ? 2 : 1;

  const canAffordTitleMatch = rtg.titleMatches > 0 || credits >= 35;
  const titleMatchActive = useTitleMatch && canAffordTitleMatch;

  const startRtgMatch = () => {
    if (isAllComplete || playerDeck.length < 4) return;
    if (useTitleMatch && !canAffordTitleMatch) {
      setUseTitleMatch(false);
    }

    soundEngine.playBell();
    setStipulations(buildStipulations());
    setOpponent(generateRtgOpponent(playerDeck, difficulty, rtg.currentStageIndex));
    setCurrentRoundIdx(0);
    setUsedPlayerIds([]);
    setUsedOppIds([]);
    setSelectedIds([]);
    setUsedSupportIds([]);
    setActiveSupportId(null);
    setOutcomes([]);
    setPendingOutcome(null);
    setLatestOutcome(null);
    setUnlockedCards([]);
    setLastPointsAwarded(0);
    setLastWasTitleMatch(useTitleMatch && canAffordTitleMatch);
    setPhase('SELECTING');
  };

  const finalizeRound = (outcome: RoundOutcome) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;

    setUsedPlayerIds((prev) => [...prev, ...outcome.playerCards.map((c) => c.instanceId)]);
    setUsedOppIds((prev) => [...prev, ...outcome.opponentCards.map((c) => c.instanceId)]);
    if (activeSupportId) setUsedSupportIds((prev) => [...prev, activeSupportId]);

    setOutcomes((prev) => [...prev, outcome]);
    setLatestOutcome(outcome);
    setPendingOutcome(null);
    setSelectedIds([]);
    setActiveSupportId(null);
    setPhase('CLASH_RESULT');
  };

  const lockInPlay = () => {
    if (phase !== 'SELECTING' || selectedIds.length !== requiredCount) return;

    soundEngine.playBell();

    const chosenP = selectedIds
      .map((id) => playerDeck.find((c) => c.instanceId === id))
      .filter((c): c is PlayerCard => Boolean(c));
    const pSup = activeSupportId ? getSupport(activeSupportId) : undefined;

    const availBot = opponent.cards.filter((c) => !usedOppIds.includes(c.instanceId));
    const sortedBot = [...availBot].sort(
      (a, b) =>
        computeSideScore([b], currentStip.stats).total -
        computeSideScore([a], currentStip.stats).total
    );
    const chosenO = sortedBot.slice(0, requiredCount);
    const oSup =
      currentRoundIdx === 1 && opponent.supports.length > 0 ? opponent.supports[0] : undefined;

    const pScore = computeSideScore(chosenP, currentStip.stats, pSup, currentStip.isTagTeam);
    const oScore = computeSideScore(chosenO, currentStip.stats, oSup, currentStip.isTagTeam);

    const pFin = checkFinisherProc(chosenP, currentStip.stats);
    const oFin = checkFinisherProc(chosenO, currentStip.stats);

    const pTotal = pScore.total + (pFin?.bonus ?? 0);
    const oTotal = oScore.total + (oFin?.bonus ?? 0);

    const winner: RoundOutcome['winner'] =
      pTotal > oTotal ? 'player' : oTotal > pTotal ? 'opponent' : 'draw';

    const outcome: RoundOutcome = {
      roundNumber: currentStip.roundNumber,
      stipulation: currentStip,
      playerCards: chosenP,
      opponentCards: chosenO,
      playerSupportUsed: pSup,
      opponentSupportUsed: oSup,
      playerFinisherProc: pFin,
      opponentFinisherProc: oFin,
      playerSynergyBonus: pScore.synergyBonus,
      opponentSynergyBonus: oScore.synergyBonus,
      playerTotal: pTotal,
      opponentTotal: oTotal,
      winner,
    };

    finalizedRef.current = false;
    setPendingOutcome(outcome);
    setPhase('BOT_THINKING');
  };

  const advanceRound = () => {
    soundEngine.playClick();
    const pWins = outcomes.filter((r) => r.winner === 'player').length;
    const oWins = outcomes.filter((r) => r.winner === 'opponent').length;

    if (pWins >= 2 || oWins >= 2 || currentRoundIdx >= 2) {
      const isDraw = pWins === oWins;
      const didWin = pWins > oWins;
      const cleanSweep = didWin && oWins === 0;
      const usedTicket = lastWasTitleMatch && rtg.titleMatches > 0;
      const boostCost = lastWasTitleMatch && rtg.titleMatches <= 0 && credits >= 35 ? 35 : 0;
      const titleConfirmed = usedTicket || boostCost > 0;
      const pointsEarned = titleConfirmed
        ? didWin
          ? TITLE_MATCH_POINTS[difficulty]
          : isDraw
            ? Math.ceil(TITLE_MATCH_POINTS[difficulty] / 2)
            : difficulty >= 3
              ? 4
              : 0
        : didWin
          ? difficulty
          : isDraw
            ? Math.max(1, Math.floor(difficulty / 2))
            : difficulty >= 3
              ? 1
              : 0;

      const picksInfo = calculateDraftPicksReward({
        didWin,
        isDraw,
        cleanSweep,
        currentWinMilestone: winMilestoneStreak,
      });
      const redChargesEarned = didWin ? 2 : 1;

      const newCards = onRtgMatchComplete({
        didWin,
        isDraw,
        nextMilestone: picksInfo.nextMilestone,
        redChargesEarned,
        pointsEarned,
        usedTitleMatchTicket: usedTicket,
        boostCost,
        creditsEarned: didWin ? 130 + difficulty * 18 : isDraw ? 85 : 50,
        picksEarned: picksInfo.finalPicks,
        playedCardIds: usedPlayerIds,
      });

      if (newCards.length > 0) {
        soundEngine.playProCombine();
      } else if (didWin) {
        soundEngine.playVictory();
      } else if (!isDraw) {
        soundEngine.playDefeat();
      }

      setUnlockedCards(newCards);
      setLastPointsAwarded(pointsEarned);
      setLastMatchSummary({
        picksEarned: picksInfo.finalPicks,
        hitTenBonus: picksInfo.hitTenBonus,
        redChargesEarned,
        isDraw,
      });
      setPhase('MATCH_OVER');
    } else {
      setCurrentRoundIdx((i) => i + 1);
      setLatestOutcome(null);
      setPhase('SELECTING');
    }
  };

  if (playerDeck.length < 4) {
    return (
      <div className="max-w-3xl mx-auto my-12 p-8 rounded-2xl bg-[#141926] border border-white/10 text-center">
        <h2 className="text-2xl font-bold text-white mb-2">التشكيلة غير مكتملة</h2>
        <p className="text-slate-400 mb-6">
          تحتاج إلى ٤ بطاقات في تشكيلتك النشطة لدخول إيفنت Road to Glory.
        </p>
        <button
          type="button"
          onClick={onGoToDeck}
          className="px-6 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer"
        >
          تجهيز التشكيلة
        </button>
      </div>
    );
  }

  return (
    <section
      className={`relative rounded-2xl overflow-hidden border border-amber-500/25 bg-[#090C13] shadow-2xl ${
        ringShake ? 'animate-ring-shake' : ''
      }`}
    >
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={ARENA_BACKDROP_URL}
          alt="ساحة Road to Glory"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(234,179,8,0.18),transparent_55%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07090F]/92 via-[#07090F]/80 to-[#07090F]/97" />
      </div>

      <div className="relative z-10 p-4 md:p-6 space-y-6">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <div className="text-xs font-extrabold text-amber-400 tracking-wider font-condensed">
              SPECIAL EVENT · {RTG_STAGES.length} PROGRESSIVE REWARDS
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2">
              <Crown className="w-6 h-6 text-amber-400" />
              <span>إيفنت الطريق إلى المجد (Road to Glory)</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <ChampionshipBeltIcon className="w-7 h-4" />
              <span>
                تذاكر تيتل ماتش:{' '}
                <strong className="font-stats text-amber-300">{rtg.titleMatches}</strong>
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              المراحل المكتملة:{' '}
              <strong className="font-stats text-amber-300">
                {rtg.claimedStages.length} / {RTG_STAGES.length}
              </strong>
            </span>
            {rtg.completedRuns > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  إنجازات كاملة: <strong className="font-stats text-emerald-400">{rtg.completedRuns}</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* ==================== LADDER VIEW ==================== */}
        {phase === 'LADDER' && (
          <div className="space-y-6">
            {/* 10-Stage Ladder Grid (Weakest -> Strongest) */}
            <div className="bg-black/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>سلم جوائز الإيفنت (بالترتيب من الأضعف إلى بطاقتي ROYAL RUMBLE &apos;26 الأسطوريتين)</span>
                <span className="font-stats text-amber-300">
                  المرحلة الحالية: {Math.min(rtg.currentStageIndex + 1, RTG_STAGES.length)} من {RTG_STAGES.length}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {RTG_STAGES.map((stage, idx) => {
                  const isClaimed = rtg.claimedStages.includes(stage.stageNumber);
                  const isCurrent = !isAllComplete && idx === rtg.currentStageIndex;
                  const isFinaleBoss = stage.stageNumber >= 11;
                  const tier = TIER_CONFIG[stage.tier];
                  const tpl = getTemplate(stage.templateId);

                  return (
                    <div
                      key={stage.stageNumber}
                      className={`rounded-xl border p-2 flex flex-col justify-between text-center transition-all ${
                        isCurrent
                          ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.28)]'
                          : isClaimed
                            ? 'bg-emerald-950/35 border-emerald-500/45 opacity-85'
                            : isFinaleBoss
                              ? 'bg-gradient-to-b from-amber-950/40 to-[#101521]/95 border-amber-500/40 opacity-90'
                              : 'bg-[#101521]/85 border-white/10 opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-stats mb-1">
                        <span className="text-slate-400">#{stage.stageNumber}</span>
                        {isClaimed ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : !isCurrent ? (
                          <Lock className="w-3 h-3 text-slate-500" />
                        ) : (
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                        )}
                      </div>

                      <div className="w-12 h-14 mx-auto rounded-lg overflow-hidden border border-white/15 bg-black">
                        <img
                          src={tpl.imageUrl}
                          alt={tpl.nameEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>

                      <div className="mt-1.5 min-w-0">
                        <div
                          className="font-condensed text-[9px] font-extrabold truncate"
                          style={{ color: tier.textHex }}
                        >
                          {tier.nameEn}
                          {stage.isPro ? ' PRO+' : ''}
                        </div>
                        <div className="font-condensed text-[11px] font-black text-white truncate">
                          {tpl.nameEn}
                        </div>
                        <div className="text-[10px] font-stats text-amber-300 mt-0.5">
                          {isClaimed ? 'تم الاستلام' : `${stage.pointsRequired} نقطة`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Target Spotlight OR Event Completed */}
            {isAllComplete ? (
              <div className="max-w-xl mx-auto py-8 px-6 text-center rounded-2xl bg-black/75 border border-amber-400/50 space-y-4">
                <Trophy className="w-14 h-14 text-amber-400 mx-auto" />
                <h2 className="text-3xl font-black text-white">
                  أكملت إيفنت Road to Glory بالكامل!
                </h2>
                <p className="text-sm text-slate-300">
                  لقد جمعت جميع البطاقات الـ {RTG_STAGES.length} وصولاً إلى أقوى بطاقتي ROYAL RUMBLE
                  &apos;26 (PENTA و CM PUNK) وأضفتهما لتشكيلتك.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onRestartRtg();
                  }}
                  className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>إعادة خوض الإيفنت من البداية</span>
                </button>
              </div>
            ) : (
              <div className="grid lg:grid-cols-12 gap-6 items-center bg-black/65 border border-white/10 rounded-2xl p-5 md:p-6">
                {/* Target Card Showcase */}
                <div className="lg:col-span-4 flex flex-col items-center gap-2">
                  <div className="text-xs font-bold text-amber-300">
                    جائزة المرحلة {activeStage.stageNumber} · {activeStage.titleAr}
                  </div>
                  <SuperCard card={activePreviewCard} size="md" />
                </div>

                {/* Progress + Difficulty Picker */}
                <div className="lg:col-span-8 space-y-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-xl md:text-2xl font-black text-white">
                        الهدف الحالي: {getTemplate(activeStage.templateId).nameAr} (
                        <span className="font-condensed">{getTemplate(activeStage.templateId).nameEn}</span>)
                      </h2>
                      <span className="font-stats text-base font-black text-amber-300">
                        {rtg.currentPoints} / {activeStage.pointsRequired} نقطة
                      </span>
                    </div>

                    <div className="h-3.5 rounded-full bg-slate-800 border border-white/10 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${stagePercent}%` }}
                        transition={{ duration: 0.4 }}
                        className="h-full bg-gradient-to-l from-amber-400 via-yellow-400 to-emerald-400"
                      />
                    </div>
                    <p className="text-xs text-slate-400">
                      اكسب النقاط من الفوز في المباريات لفتح هذه البطاقة فوراً والانتقال للمرحلة
                      التالية.
                    </p>
                  </div>

                  {/* Difficulty Selection (+1/+3/+5 OR Title Match +2/+6/+10) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-300">
                      <span>اختر مستوى صعوبة المواجهة:</span>
                      {titleMatchActive && (
                        <span className="inline-flex items-center gap-1.5 text-amber-300 font-black">
                          <ChampionshipBeltIcon className="w-6 h-3.5" />
                          <span>وضع تيتل ماتش مفعّل (+6 / +12 / +20 نقطة)</span>
                        </span>
                      )}
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3">
                      {[
                        {
                          pts: 1 as const,
                          label: 'مباراة سهلة',
                          desc: 'خصم أضعف · مضمونة تقريباً',
                          color: '#22C55E',
                        },
                        {
                          pts: 3 as const,
                          label: 'مباراة متكافئة',
                          desc: titleMatchActive
                            ? 'خصم بقوة تشكيلتك · +4 عند الخسارة'
                            : 'خصم بقوة تشكيلتك · +1 عند الخسارة',
                          color: '#F59E0B',
                        },
                        {
                          pts: 5 as const,
                          label: 'تحدي ناري',
                          desc: titleMatchActive
                            ? 'خصم قوي · +4 عند الخسارة · 20 نقطة للفوز'
                            : 'خصم قوي · أسرع طريق لفتح البطاقة',
                          color: '#EF4444',
                        },
                      ].map((opt) => {
                        const selected = difficulty === opt.pts;
                        const effectivePts = titleMatchActive ? TITLE_MATCH_POINTS[opt.pts] : opt.pts;
                        return (
                          <button
                            key={opt.pts}
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              setDifficulty(opt.pts);
                            }}
                            className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer ${
                              selected
                                ? titleMatchActive
                                  ? 'bg-gradient-to-br from-amber-500/25 to-yellow-500/10 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.22)]'
                                  : 'bg-amber-500/15 border-amber-400'
                                : 'bg-[#121826] border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-black text-white">{opt.label}</span>
                              <span
                                className="font-stats text-base font-black flex items-center gap-1"
                                style={{ color: titleMatchActive ? '#FCD34D' : opt.color }}
                              >
                                {titleMatchActive && <ChampionshipBeltIcon className="w-6 h-3.5" />}
                                <span>+{effectivePts}</span>
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-1">{opt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Title Match Belt Toggle + Play CTA */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <button
                      type="button"
                      disabled={!canAffordTitleMatch}
                      onClick={() => {
                        soundEngine.playClick();
                        setUseTitleMatch((b) => !b);
                      }}
                      className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2.5 transition-all ${
                        !canAffordTitleMatch
                          ? 'bg-slate-900 border-white/5 text-slate-600 cursor-not-allowed'
                          : titleMatchActive
                            ? 'bg-gradient-to-l from-amber-500/25 to-yellow-500/15 border-amber-400 text-amber-200 cursor-pointer shadow-[0_0_18px_rgba(245,158,11,0.25)]'
                            : 'bg-white/5 border-white/15 text-slate-200 hover:border-amber-400/60 cursor-pointer'
                      }`}
                    >
                      <ChampionshipBeltIcon className="w-9 h-5 shrink-0" />
                      <div className="text-right">
                        <div className="font-black text-xs text-white flex items-center gap-1.5">
                          <span>تيتل ماتش (Title Match)</span>
                          {titleMatchActive && <span className="text-amber-300">· مفعّل</span>}
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {rtg.titleMatches > 0
                            ? `تذكرة حزام مجانية (${rtg.titleMatches} متاح) · العب بـ 6 / 12 / 20 نقطة`
                            : 'تفعيل مقابل 35 رصيد · العب بـ 6 / 12 / 20 نقطة'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={startRtgMatch}
                      className="px-8 py-3.5 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-400 hover:brightness-110 text-slate-950 font-black text-base flex items-center gap-2 cursor-pointer shadow-[0_8px_24px_rgba(245,158,11,0.35)] whitespace-nowrap shrink-0"
                    >
                      {titleMatchActive ? (
                        <ChampionshipBeltIcon className="w-8 h-5" />
                      ) : (
                        <Swords className="w-5 h-5" />
                      )}
                      <span>
                        {titleMatchActive
                          ? `العب تيتل ماتش (+${TITLE_MATCH_POINTS[difficulty]} نقطة)`
                          : `العب لكسب +${difficulty} نقطة`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== ACTIVE RTG MATCH ==================== */}
        {phase !== 'LADDER' && phase !== 'MATCH_OVER' && (
          <div className="space-y-5">
            {/* Scoreboard */}
            <div className="flex flex-wrap items-center justify-between gap-4 bg-black/60 border border-white/10 rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                {lastWasTitleMatch && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black">
                    <ChampionshipBeltIcon className="w-6 h-3.5" />
                    <span>تيتل ماتش (+{TITLE_MATCH_POINTS[difficulty]} نقطة)</span>
                  </span>
                )}
                <span>
                  الهدف: <strong className="text-amber-300">{getTemplate(activeStage.templateId).nameEn}</strong> ·{' '}
                  النقاط الحالية:{' '}
                  <strong className="font-stats text-white">
                    {rtg.currentPoints}/{activeStage.pointsRequired}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">أنت</div>
                  <div className="font-stats text-2xl font-black text-amber-400">{playerWins}</div>
                </div>
                <div className="font-condensed text-sm font-black text-red-500">VS</div>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400">{opponent.challengerName}</div>
                  <div className="font-stats text-2xl font-black text-red-400">{opponentWins}</div>
                </div>
              </div>
            </div>

            {/* Opponent Facedown */}
            <div className="flex flex-wrap justify-center gap-2.5">
              {opponent.cards.map((card) => {
                const used = usedOppIds.includes(card.instanceId);
                return (
                  <div key={card.instanceId} className={used ? 'opacity-20 scale-90 transition-all' : ''}>
                    <SuperCard card={card} size="sm" facedown={!used} />
                  </div>
                );
              })}
            </div>

            {/* Clash Box */}
            <div className="rounded-2xl border border-amber-500/40 bg-black/75 p-4 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <div className="text-xs text-amber-400 font-extrabold">
                    {currentStip.isTagTeam ? 'مواجهة ثنائية (بطاقتان)' : 'مواجهة فردية (بطاقة واحدة)'}
                  </div>
                  <h3 className="text-lg md:text-xl font-black text-white">{currentStip.title}</h3>
                </div>

                {phase === 'SELECTING' && (
                  <button
                    type="button"
                    disabled={selectedIds.length !== requiredCount}
                    onClick={lockInPlay}
                    className="px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-sm cursor-pointer whitespace-nowrap shrink-0"
                  >
                    نفّذ الهجوم ({selectedIds.length}/{requiredCount})
                  </button>
                )}
              </div>

              {phase === 'BOT_THINKING' && pendingOutcome && pendingOutcome.playerCards[0] && pendingOutcome.opponentCards[0] && (
                <RingBattleStage
                  playerCard={pendingOutcome.playerCards[0]}
                  opponentCard={pendingOutcome.opponentCards[0]}
                  winner={pendingOutcome.winner}
                  finisherName={
                    pendingOutcome.winner === 'player'
                      ? pendingOutcome.playerFinisherProc?.finisher
                      : pendingOutcome.winner === 'opponent'
                        ? pendingOutcome.opponentFinisherProc?.finisher
                        : undefined
                  }
                  accentTheme="amber"
                  onImpact={() => {
                    setRingShake(true);
                    window.setTimeout(() => setRingShake(false), 340);
                  }}
                  onComplete={() => finalizeRound(pendingOutcome)}
                />
              )}

              {phase === 'SELECTING' && (
                <div className="py-5 text-center text-slate-300 text-sm">
                  اختر {requiredCount === 2 ? 'بطاقتين' : 'بطاقة واحدة'} من تشكيلتك بالأسفل.
                </div>
              )}

              {phase === 'CLASH_RESULT' && latestOutcome && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="grid md:grid-cols-3 gap-5 items-center text-center"
                >
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex gap-2">
                      {latestOutcome.playerCards.map((c) => (
                        <SuperCard
                          key={c.instanceId}
                          card={c}
                          size="sm"
                          highlightStats={latestOutcome.stipulation.stats}
                        />
                      ))}
                    </div>
                    <div className="font-stats text-2xl font-black text-amber-400">
                      {formatStat(latestOutcome.playerTotal)}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div
                      className={`text-2xl md:text-3xl font-black ${
                        latestOutcome.winner === 'player'
                          ? 'text-emerald-400'
                          : latestOutcome.winner === 'opponent'
                            ? 'text-red-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {latestOutcome.winner === 'player'
                        ? 'فزت وطردته بره الحلبة!'
                        : latestOutcome.winner === 'opponent'
                          ? 'خسرت وطُردت من الحلبة'
                          : 'تعادل في الحلبة!'}
                    </div>
                    <p className="text-xs text-slate-400">
                      {latestOutcome.winner === 'player'
                        ? 'حسم بطلك الضربة القاضية وألقى الخصم من فوق الحبال!'
                        : latestOutcome.winner === 'opponent'
                          ? 'تفوق الخصم وأخرج مصارعك من الحلبة.'
                          : 'اشتباك متكافئ بين الطرفين.'}
                    </p>
                    <button
                      type="button"
                      onClick={advanceRound}
                      className="px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                    >
                      {playerWins >= 2 || opponentWins >= 2 || currentRoundIdx >= 2
                        ? 'استلام النقاط والنتيجة'
                        : 'الجولة التالية'}
                    </button>
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <div className="flex gap-2">
                      {latestOutcome.opponentCards.map((c) => (
                        <SuperCard
                          key={c.instanceId}
                          card={c}
                          size="sm"
                          highlightStats={latestOutcome.stipulation.stats}
                        />
                      ))}
                    </div>
                    <div className="font-stats text-2xl font-black text-red-400">
                      {formatStat(latestOutcome.opponentTotal)}
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {/* Player Hand + Supports */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-400">بطاقات الدعم:</span>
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
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-[#171D2B] border-white/15 text-slate-200 cursor-pointer'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{sup.name}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                {playerDeck.map((card) => {
                  const used = usedPlayerIds.includes(card.instanceId);
                  return (
                    <SuperCard
                      key={card.instanceId}
                      card={card}
                      size="md"
                      disabled={used || phase !== 'SELECTING'}
                      selected={selectedIds.includes(card.instanceId)}
                      highlightStats={currentStip.stats}
                      onClick={() => {
                        if (used || phase !== 'SELECTING') return;
                        soundEngine.playClick();
                        setSelectedIds((prev) => {
                          if (prev.includes(card.instanceId)) {
                            return prev.filter((x) => x !== card.instanceId);
                          }
                          if (requiredCount === 1) return [card.instanceId];
                          if (prev.length >= 2) return [prev[1], card.instanceId];
                          return [...prev, card.instanceId];
                        });
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== MATCH OVER + UNLOCK CELEBRATION ==================== */}
        {phase === 'MATCH_OVER' && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto py-8 text-center space-y-6"
          >
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-400">
              {lastWasTitleMatch && playerWins >= opponentWins ? (
                <ChampionshipBeltIcon className="w-11 h-7" />
              ) : playerWins >= opponentWins ? (
                <Trophy className="w-8 h-8" />
              ) : (
                <Shield className="w-8 h-8 text-red-400" />
              )}
            </div>

            <div>
              <h2 className="text-3xl font-black text-white">
                {lastWasTitleMatch && playerWins > opponentWins
                  ? 'انتصار تيتل ماتش البطولي!'
                  : playerWins > opponentWins
                    ? 'انتصار في Road to Glory!'
                    : playerWins === opponentWins
                      ? 'تعادل في المواجهة!'
                      : 'خسارة الجولة'}
              </h2>
              <p className="text-sm text-slate-300 mt-2">
                أضفت <strong className="font-stats text-amber-300">+{lastPointsAwarded}</strong> نقطة إلى
                تقدمك في الإيفنت!
              </p>
              {lastMatchSummary && (
                <div className="flex flex-wrap justify-center gap-3 mt-4 text-xs">
                  <div className={`px-4 py-2 rounded-xl bg-[#121826] border ${lastMatchSummary.hitTenBonus ? 'border-amber-400 text-amber-300' : 'border-emerald-400/35 text-emerald-300'} font-black`}>
                    {lastMatchSummary.hitTenBonus ? 'بونص ٣ انتصارات: ' : 'سحبات اللوحة: '}+{lastMatchSummary.picksEarned} كروت
                  </div>
                  <div className="px-4 py-2 rounded-xl bg-[#121826] border border-rose-500/40 text-rose-300 font-black">
                    +{lastMatchSummary.redChargesEarned} جارج حمراء للتيم باتل جراوند
                  </div>
                </div>
              )}
            </div>

            {unlockedCards.length > 0 && (
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="p-6 rounded-2xl bg-[#141A2B] border-2 border-amber-400 space-y-4 shadow-[0_0_32px_rgba(245,158,11,0.3)]"
              >
                <div className="flex items-center justify-center gap-2 text-amber-300 font-black text-lg">
                  <Sparkles className="w-5 h-5" />
                  <span>مبروك! فتحت بطاقة جديدة من Road to Glory!</span>
                </div>
                <div className="flex flex-wrap justify-center gap-4">
                  {unlockedCards.map((c) => (
                    <div key={c.instanceId} className="flex flex-col items-center gap-2">
                      <SuperCard card={c} size="md" />
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onEquipNewCardToDeck(c.instanceId);
                        }}
                        className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        أضفها للتشكيلة فوراً
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setPhase('LADDER');
                }}
                className="px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
              >
                متابعة سلم Road to Glory
              </button>
              {!isAllComplete && (
                <button
                  type="button"
                  onClick={startRtgMatch}
                  className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm cursor-pointer"
                >
                  العب مباراة أخرى فوراً
                </button>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
};
