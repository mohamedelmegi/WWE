import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Award, Flame, Shield, Swords, Trophy, Zap } from 'lucide-react';
import { ARENA_BACKDROP_URL, STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import {
  MatchStipulation,
  PlayerCard,
  RoundOutcome,
  StatKey,
  SupportCard,
} from '../types/game';
import {
  calculateDraftPicksReward,
  checkFinisherProc,
  formatStat,
  generateOpponentDeck,
  getCardStats,
  getDeckTierProgress,
  getSupport,
  getTagCompatibility,
  getTemplate,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { RingBattleStage } from './RingBattleStage';
import { SuperCard } from './SuperCard';

interface ExhibitionArenaProps {
  playerDeck: PlayerCard[];
  playerSupportIds: string[];
  wins: number;
  losses: number;
  streak: number;
  winMilestoneStreak?: number;
  onMatchFinished: (
    didWin: boolean,
    creditsEarned: number,
    picksEarned: number,
    playedCardIds: string[],
    meta?: { isDraw?: boolean; hitTenBonus?: boolean; nextMilestone?: number; redChargesEarned?: number }
  ) => void;
  onGoToDraft: () => void;
  onGoToDeck: () => void;
}

type ArenaPhase = 'TITLE_MENU' | 'SELECTING' | 'BOT_THINKING' | 'CLASH_RESULT' | 'MATCH_OVER';

function buildThreeRoundStipulations(): MatchStipulation[] {
  const pool: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
  const pickStats = (count: number): StatKey[] =>
    [...pool].sort(() => Math.random() - 0.5).slice(0, count);

  const r1Stats = pickStats(Math.random() < 0.5 ? 2 : 1);
  const r2Stats = pickStats(2);
  const r3Stats = pickStats(2);

  return [
    {
      roundNumber: 1,
      isTagTeam: false,
      stats: r1Stats,
      title: `الجولة ١ · نزال فردي: ${r1Stats.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
    },
    {
      roundNumber: 2,
      isTagTeam: true,
      stats: r2Stats,
      title: `الجولة ٢ · مباراة زوجي: ${r2Stats.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
    },
    {
      roundNumber: 3,
      isTagTeam: false,
      stats: r3Stats,
      title: `جولة الحسم · نزال فاصل: ${r3Stats.map((s) => STAT_LABELS[s].ar).join(' و ')}`,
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
      const supBonus = support?.bonuses[key] ?? 0;
      raw += s[key] + supBonus;
    }
  }

  let synergyBonus = 0;
  if (isTagTeam && cards.length === 2) {
    const compat = getTagCompatibility(cards[0], cards[1]);
    synergyBonus = Math.round(raw * compat.bonusRate);
  }

  return { total: raw + synergyBonus, synergyBonus };
}

export const ExhibitionArena: React.FC<ExhibitionArenaProps> = ({
  playerDeck,
  playerSupportIds,
  wins,
  losses,
  streak,
  winMilestoneStreak = 0,
  onMatchFinished,
  onGoToDraft,
  onGoToDeck,
}) => {
  const [phase, setPhase] = useState<ArenaPhase>('TITLE_MENU');
  const [stipulations, setStipulations] = useState<MatchStipulation[]>(() =>
    buildThreeRoundStipulations()
  );
  const [opponent, setOpponent] = useState(() => generateOpponentDeck(playerDeck));
  const [currentRoundIdx, setCurrentRoundIdx] = useState(0);
  const [usedPlayerCardIds, setUsedPlayerCardIds] = useState<string[]>([]);
  const [usedOpponentCardIds, setUsedOpponentCardIds] = useState<string[]>([]);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [usedSupportIds, setUsedSupportIds] = useState<string[]>([]);
  const [activeSupportId, setActiveSupportId] = useState<string | null>(null);
  const [roundOutcomes, setRoundOutcomes] = useState<RoundOutcome[]>([]);
  const [pendingOutcome, setPendingOutcome] = useState<RoundOutcome | null>(null);
  const [latestOutcome, setLatestOutcome] = useState<RoundOutcome | null>(null);
  const [lastMatchSummary, setLastMatchSummary] = useState<{
    picksEarned: number;
    hitTenBonus: boolean;
    isDraw: boolean;
    redChargesEarned: number;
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

  const tierProgress = useMemo(() => getDeckTierProgress(playerDeck), [playerDeck]);
  const playerWins = roundOutcomes.filter((r) => r.winner === 'player').length;
  const opponentWins = roundOutcomes.filter((r) => r.winner === 'opponent').length;
  const currentStip = stipulations[currentRoundIdx];
  const requiredCount = currentStip?.isTagTeam ? 2 : 1;

  const startNewMatch = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    soundEngine.playBell();
    setStipulations(buildThreeRoundStipulations());
    setOpponent(generateOpponentDeck(playerDeck));
    setCurrentRoundIdx(0);
    setUsedPlayerCardIds([]);
    setUsedOpponentCardIds([]);
    setSelectedCardIds([]);
    setUsedSupportIds([]);
    setActiveSupportId(null);
    setRoundOutcomes([]);
    setPendingOutcome(null);
    setLatestOutcome(null);
    setPhase('SELECTING');
  };

  const toggleCardSelection = (instanceId: string) => {
    if (phase !== 'SELECTING') return;
    if (usedPlayerCardIds.includes(instanceId)) return;

    soundEngine.playClick();
    setSelectedCardIds((prev) => {
      if (prev.includes(instanceId)) {
        return prev.filter((id) => id !== instanceId);
      }
      if (requiredCount === 1) {
        return [instanceId];
      }
      if (prev.length >= 2) {
        return [prev[1], instanceId];
      }
      return [...prev, instanceId];
    });
  };

  const toggleSupport = (supportId: string) => {
    if (phase !== 'SELECTING') return;
    if (usedSupportIds.includes(supportId)) return;
    soundEngine.playClick();
    setActiveSupportId((prev) => (prev === supportId ? null : supportId));
  };

  const finalizeRound = (outcome: RoundOutcome) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;

    setUsedPlayerCardIds((prev) => [...prev, ...outcome.playerCards.map((c) => c.instanceId)]);
    setUsedOpponentCardIds((prev) => [...prev, ...outcome.opponentCards.map((c) => c.instanceId)]);
    if (activeSupportId) {
      setUsedSupportIds((prev) => [...prev, activeSupportId]);
    }

    setRoundOutcomes((prev) => [...prev, outcome]);
    setLatestOutcome(outcome);
    setPendingOutcome(null);
    setSelectedCardIds([]);
    setActiveSupportId(null);
    setPhase('CLASH_RESULT');
  };

  const lockInPlay = () => {
    if (phase !== 'SELECTING' || selectedCardIds.length !== requiredCount) return;

    soundEngine.playBell();

    const chosenPlayerCards = selectedCardIds
      .map((id) => playerDeck.find((c) => c.instanceId === id))
      .filter((c): c is PlayerCard => Boolean(c));

    const playerSup = activeSupportId ? getSupport(activeSupportId) : undefined;

    const availableBotCards = opponent.cards.filter(
      (c) => !usedOpponentCardIds.includes(c.instanceId)
    );

    const sortedBot = [...availableBotCards].sort((a, b) => {
      const sa = computeSideScore([a], currentStip.stats).total;
      const sb = computeSideScore([b], currentStip.stats).total;
      return sb - sa;
    });

    const chosenBotCards = sortedBot.slice(0, requiredCount);
    const botUseSupport =
      currentRoundIdx === 1 && opponent.supports.length > 0 ? opponent.supports[0] : undefined;

    const pScore = computeSideScore(
      chosenPlayerCards,
      currentStip.stats,
      playerSup,
      currentStip.isTagTeam
    );
    const oScore = computeSideScore(
      chosenBotCards,
      currentStip.stats,
      botUseSupport,
      currentStip.isTagTeam
    );

    const pFinisher = checkFinisherProc(chosenPlayerCards, currentStip.stats);
    const oFinisher = checkFinisherProc(chosenBotCards, currentStip.stats);

    const pTotalWithFinisher = pScore.total + (pFinisher?.bonus ?? 0);
    const oTotalWithFinisher = oScore.total + (oFinisher?.bonus ?? 0);

    const winner: RoundOutcome['winner'] =
      pTotalWithFinisher > oTotalWithFinisher
        ? 'player'
        : oTotalWithFinisher > pTotalWithFinisher
          ? 'opponent'
          : 'draw';

    const outcome: RoundOutcome = {
      roundNumber: currentStip.roundNumber,
      stipulation: currentStip,
      playerCards: chosenPlayerCards,
      opponentCards: chosenBotCards,
      playerSupportUsed: playerSup,
      opponentSupportUsed: botUseSupport,
      playerFinisherProc: pFinisher,
      opponentFinisherProc: oFinisher,
      playerSynergyBonus: pScore.synergyBonus,
      opponentSynergyBonus: oScore.synergyBonus,
      playerTotal: pTotalWithFinisher,
      opponentTotal: oTotalWithFinisher,
      winner,
    };

    finalizedRef.current = false;
    setPendingOutcome(outcome);
    setPhase('BOT_THINKING');
  };

  const advanceAfterRound = () => {
    soundEngine.playClick();
    const pWins = roundOutcomes.filter((r) => r.winner === 'player').length;
    const oWins = roundOutcomes.filter((r) => r.winner === 'opponent').length;

    const matchConcluded = pWins >= 2 || oWins >= 2 || currentRoundIdx >= 2;
    if (matchConcluded) {
      const isDraw = pWins === oWins;
      const didWin = pWins > oWins;
      const cleanSweep = didWin && oWins === 0;
      if (didWin) {
        soundEngine.playVictory();
      } else if (!isDraw) {
        soundEngine.playDefeat();
      }
      const creditsEarned = didWin ? 150 + streak * 20 : isDraw ? 95 : 60;
      const picksInfo = calculateDraftPicksReward({
        didWin,
        isDraw,
        cleanSweep,
        currentWinMilestone: winMilestoneStreak,
      });
      const redChargesEarned = didWin ? 2 : 1;
      setLastMatchSummary({
        picksEarned: picksInfo.finalPicks,
        hitTenBonus: picksInfo.hitTenBonus,
        isDraw,
        redChargesEarned,
      });
      onMatchFinished(didWin, creditsEarned, picksInfo.finalPicks, usedPlayerCardIds, {
        isDraw,
        hitTenBonus: picksInfo.hitTenBonus,
        nextMilestone: picksInfo.nextMilestone,
        redChargesEarned,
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
          يجب أن تضم تشكيلتك النشطة ٤ بطاقات مصارعين قبل دخول الحلبة.
        </p>
        <button
          type="button"
          onClick={onGoToDeck}
          className="px-6 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition-colors cursor-pointer"
        >
          تجهيز التشكيلة
        </button>
      </div>
    );
  }

  // Compute clash power bar ratio
  const clashRatio = latestOutcome
    ? Math.min(
        85,
        Math.max(
          15,
          Math.round(
            (latestOutcome.playerTotal /
              Math.max(1, latestOutcome.playerTotal + latestOutcome.opponentTotal)) *
              100
          )
        )
      )
    : 50;

  return (
    <section
      className={`relative rounded-2xl overflow-hidden border border-white/15 bg-[#090C13] shadow-2xl ${
        ringShake ? 'animate-ring-shake' : ''
      }`}
    >
      {/* Dramatic Stadium Arena Backdrop + Spotlights */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={ARENA_BACKDROP_URL}
          alt="حلبة المصارعة الرئيسية"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(234,179,8,0.16),transparent_55%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07090F]/90 via-[#07090F]/72 to-[#07090F]/96" />
      </div>

      <div className="relative z-10 p-4 md:p-6">
        {/* Top Match HUD & Tier Climb Meter */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl md:text-2xl font-black text-white">
                حلبة العرض المباشر
              </h1>
              <span
                className="font-condensed text-xs font-black tracking-wider px-2 py-0.5 rounded bg-black/60 border"
                style={{
                  borderColor: TIER_CONFIG[tierProgress.currentTier].borderHex,
                  color: TIER_CONFIG[tierProgress.currentTier].textHex,
                }}
              >
                {TIER_CONFIG[tierProgress.currentTier].nameEn}
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="font-stats">
                السجل {wins} فوز / {losses} خسارة
              </span>
              {streak > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400 font-bold">سلسلة {streak} انتصارات</span>
                </>
              )}
              {tierProgress.nextTier && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="flex items-center gap-2">
                    <span>التقدم نحو {TIER_CONFIG[tierProgress.nextTier].nameEn}:</span>
                    <span className="inline-block w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <span
                        className="block h-full bg-amber-400"
                        style={{ width: `${tierProgress.percent}%` }}
                      />
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>

          {phase !== 'TITLE_MENU' && (
            <div className="flex items-center gap-6 bg-black/65 border border-white/15 px-5 py-2 rounded-xl shadow-lg">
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
          )}
        </div>

        {/* PHASE 1: TITLE MENU */}
        {phase === 'TITLE_MENU' && (
          <div className="py-6 md:py-10 max-w-5xl mx-auto">
            <div className="grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-5">
                <div className="text-xs font-extrabold text-amber-400 tracking-wide">
                  نزالات ٣ جولات · تناغم الأسهم · ضربات قاضية مباشرة
                </div>
                <h2 className="text-3xl md:text-4xl font-black text-white leading-tight [text-wrap:balance]">
                  ادخل الحلبة بتشكيلة الأساطير وارتقِ بتصنيفك
                </h2>
                <p className="text-slate-300 text-sm md:text-base leading-relaxed">
                  كل مباراة تمنح بطاقاتك خبرة قتالية لرفع مستواها تلقائياً، بالإضافة إلى رصيد الحلبة
                  وسحبات لوحة الجوائز لفتح فئات أعلى حتى راسلمينيا وقاعة المشاهير.
                </p>

                <div className="grid grid-cols-3 gap-3 pt-1 text-xs text-slate-300">
                  <div className="p-3 rounded-xl bg-black/45 border border-white/10">
                    <div className="font-bold text-amber-300 mb-1">ضربات قاضية</div>
                    <div>تفعيل SPEAR و RKO يمنح +١٤٪ قوة فورية</div>
                  </div>
                  <div className="p-3 rounded-xl bg-black/45 border border-white/10">
                    <div className="font-bold text-amber-300 mb-1">تناغم الزوجي</div>
                    <div>تطابق الأسهم يضيف +١٢٪ لمجموع الفريق</div>
                  </div>
                  <div className="p-3 rounded-xl bg-black/45 border border-white/10">
                    <div className="font-bold text-amber-300 mb-1">تطوير بالقتال</div>
                    <div>المشاركة في النزالات ترفع مستوى بطاقاتك</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={startNewMatch}
                    className="px-8 py-3.5 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-base transition-all cursor-pointer flex items-center gap-2 shadow-[0_8px_24px_rgba(245,158,11,0.35)] whitespace-nowrap shrink-0"
                  >
                    <Swords className="w-5 h-5" />
                    <span>ابدأ النزال الآن</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToDeck}
                    className="px-5 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    تعديل التشكيلة
                  </button>
                </div>
              </div>

              {/* Showcased 4-Card Lineup */}
              <div className="lg:col-span-6 flex justify-center">
                <div className="grid grid-cols-2 gap-3.5">
                  {playerDeck.slice(0, 4).map((card, i) => (
                    <motion.div
                      key={card.instanceId}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.06, duration: 0.28 }}
                    >
                      <SuperCard card={card} size="sm" />
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PHASE 2-4: ACTIVE MATCH */}
        {phase !== 'TITLE_MENU' && phase !== 'MATCH_OVER' && (
          <div className="pt-4 space-y-5">
            {/* Opponent Hand */}
            <div className="flex flex-col items-center gap-2">
              <div className="text-xs text-slate-400">
                المنافس: <strong className="text-slate-200">{opponent.challengerName}</strong> ·
                المتبقي{' '}
                <span className="font-stats text-amber-300">
                  {opponent.cards.length - usedOpponentCardIds.length}
                </span>{' '}
                بطاقات
              </div>
              <div className="flex flex-wrap justify-center gap-2.5">
                {opponent.cards.map((card) => {
                  const isUsed = usedOpponentCardIds.includes(card.instanceId);
                  return (
                    <div
                      key={card.instanceId}
                      className={`transition-all duration-200 ${
                        isUsed ? 'opacity-20 scale-90' : ''
                      }`}
                    >
                      <SuperCard card={card} size="sm" facedown={!isUsed} />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Ring Clash Center */}
            <div className="relative rounded-2xl border border-amber-500/40 bg-black/75 p-4 md:p-6 overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.9)]">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4 relative z-10">
                <div>
                  <div className="text-xs text-amber-400 font-extrabold">
                    {currentStip.isTagTeam
                      ? 'مواجهة ثنائية (اختر بطاقتين)'
                      : 'مواجهة فردية (اختر بطاقة واحدة)'}
                  </div>
                  <h3 className="text-lg md:text-2xl font-black text-white">
                    {currentStip.title}
                  </h3>
                </div>

                {phase === 'SELECTING' && (
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-300 font-stats">
                      المحدد: {selectedCardIds.length} / {requiredCount}
                    </span>
                    <button
                      type="button"
                      disabled={selectedCardIds.length !== requiredCount}
                      onClick={lockInPlay}
                      className={`px-6 py-2.5 rounded-xl font-black text-sm transition-all whitespace-nowrap shrink-0 ${
                        selectedCardIds.length === requiredCount
                          ? 'bg-gradient-to-l from-red-600 to-amber-500 hover:brightness-110 text-white cursor-pointer shadow-[0_6px_20px_rgba(220,38,38,0.45)]'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      نفّذ الهجوم
                    </button>
                  </div>
                )}
              </div>

              <AnimatePresence mode="wait">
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
                  <motion.div
                    key="selecting"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-6 text-center text-slate-300 text-sm"
                  >
                    {selectedCardIds.length === 0
                      ? `اختر ${requiredCount === 2 ? 'بطاقتين' : 'بطاقة واحدة'} من يدك بالأسفل للمنافسة على ${currentStip.stats
                          .map((s) => STAT_LABELS[s].ar)
                          .join(' و ')}.`
                      : requiredCount === 2 && selectedCardIds.length === 1
                        ? 'اختر البطاقة الثانية لإكمال الثنائي الزوجي (الأسهم المتقابلة تضيف +١٢٪).'
                        : 'المقاتل جاهز! اضغط "نفّذ الهجوم" لبدء الصدام.'}
                  </motion.div>
                )}

                {phase === 'CLASH_RESULT' && latestOutcome && (
                  <motion.div
                    key={`clash-${latestOutcome.roundNumber}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-5 relative z-10"
                  >
                    {/* Animated Power Tug-of-War Bar */}
                    <div className="max-w-2xl mx-auto space-y-1.5">
                      <div className="flex justify-between text-xs font-condensed font-black tracking-wide">
                        <span className="text-amber-300">
                          YOU · {formatStat(latestOutcome.playerTotal)}
                        </span>
                        <span className="text-red-400">
                          {opponent.challengerName} · {formatStat(latestOutcome.opponentTotal)}
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-red-600/80 overflow-hidden border border-white/15 flex">
                        <motion.div
                          initial={{ width: '50%' }}
                          animate={{ width: `${clashRatio}%` }}
                          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full bg-gradient-to-l from-amber-400 to-yellow-500"
                        />
                      </div>
                    </div>

                    <div className="grid md:grid-cols-3 gap-5 items-center">
                      {/* Player Slam Side */}
                      <motion.div
                        initial={{ x: 60, opacity: 0, scale: 0.88 }}
                        animate={{ x: 0, opacity: 1, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                        className="flex flex-col items-center gap-2.5"
                      >
                        <div className="flex justify-center gap-2">
                          {latestOutcome.playerCards.map((c) => (
                            <SuperCard
                              key={c.instanceId}
                              card={c}
                              size="sm"
                              highlightStats={latestOutcome.stipulation.stats}
                            />
                          ))}
                        </div>
                        {latestOutcome.playerFinisherProc && (
                          <div className="px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400/60 text-amber-200 text-xs font-condensed font-black tracking-wide flex items-center gap-1.5">
                            <Flame className="w-3.5 h-3.5 text-amber-400" />
                            <span>
                              {latestOutcome.playerFinisherProc.finisher}! +
                              {formatStat(latestOutcome.playerFinisherProc.bonus)}
                            </span>
                          </div>
                        )}
                        <div className="text-xs text-slate-400 text-center">
                          {latestOutcome.playerSynergyBonus > 0 &&
                            `تناغم زوجي +${formatStat(latestOutcome.playerSynergyBonus)}`}
                          {latestOutcome.playerSupportUsed &&
                            ` · دعم: ${latestOutcome.playerSupportUsed.name}`}
                        </div>
                      </motion.div>

                      {/* Impact Shockwave Center */}
                      <motion.div
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ delay: 0.12, type: 'spring', stiffness: 300, damping: 18 }}
                        className="text-center space-y-3 py-2"
                      >
                        <div
                          className={`text-3xl font-black ${
                            latestOutcome.winner === 'player'
                              ? 'text-emerald-400'
                              : latestOutcome.winner === 'opponent'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {latestOutcome.winner === 'player'
                            ? 'انتصار ساحق!'
                            : latestOutcome.winner === 'opponent'
                              ? 'تفوق المنافس'
                              : 'تعادل متكافئ'}
                        </div>
                        <div className="text-xs text-slate-300">
                          الضربة القاضية:{' '}
                          <span className="font-condensed font-black text-white tracking-wider">
                            {getTemplate(
                              (latestOutcome.winner === 'opponent'
                                ? latestOutcome.opponentCards[0]
                                : latestOutcome.playerCards[0]
                              ).templateId
                            ).finisher}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={advanceAfterRound}
                          className="px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition-colors cursor-pointer shadow-lg"
                        >
                          {playerWins >= 2 || opponentWins >= 2 || currentRoundIdx >= 2
                            ? 'عرض نتيجة النزال'
                            : 'الجولة التالية'}
                        </button>
                      </motion.div>

                      {/* Opponent Slam Side */}
                      <motion.div
                        initial={{ x: -60, opacity: 0, scale: 0.88 }}
                        animate={{ x: 0, opacity: 1, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                        className="flex flex-col items-center gap-2.5"
                      >
                        <div className="flex justify-center gap-2">
                          {latestOutcome.opponentCards.map((c) => (
                            <SuperCard
                              key={c.instanceId}
                              card={c}
                              size="sm"
                              highlightStats={latestOutcome.stipulation.stats}
                            />
                          ))}
                        </div>
                        {latestOutcome.opponentFinisherProc && (
                          <div className="px-3 py-1 rounded-lg bg-red-500/20 border border-red-400/60 text-red-200 text-xs font-condensed font-black tracking-wide flex items-center gap-1.5">
                            <Flame className="w-3.5 h-3.5 text-red-400" />
                            <span>
                              {latestOutcome.opponentFinisherProc.finisher}! +
                              {formatStat(latestOutcome.opponentFinisherProc.bonus)}
                            </span>
                          </div>
                        )}
                        <div className="text-xs text-slate-400 text-center">
                          {latestOutcome.opponentSynergyBonus > 0 &&
                            `تناغم زوجي +${formatStat(latestOutcome.opponentSynergyBonus)}`}
                          {latestOutcome.opponentSupportUsed &&
                            ` · دعم: ${latestOutcome.opponentSupportUsed.name}`}
                        </div>
                      </motion.div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Player Hand & Support Cards */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-slate-300">
                  تشكيلتك (الإحصائية المطلوبة مضاءة بالذهبي)
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400">بطاقات الدعم:</span>
                  {equippedSupports.map((sup) => {
                    const isUsed = usedSupportIds.includes(sup.id);
                    const isActive = activeSupportId === sup.id;
                    return (
                      <button
                        key={sup.id}
                        type="button"
                        disabled={isUsed || phase !== 'SELECTING'}
                        onClick={() => toggleSupport(sup.id)}
                        title={sup.description}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          isUsed
                            ? 'bg-slate-900 border-white/5 text-slate-600 cursor-not-allowed line-through'
                            : isActive
                              ? 'bg-amber-500 border-amber-400 text-slate-950 cursor-pointer'
                              : 'bg-[#171D2B] border-white/15 text-slate-200 hover:border-amber-400/60 cursor-pointer'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>{sup.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3.5">
                {playerDeck.map((card) => {
                  const isUsed = usedPlayerCardIds.includes(card.instanceId);
                  const isSelected = selectedCardIds.includes(card.instanceId);
                  return (
                    <SuperCard
                      key={card.instanceId}
                      card={card}
                      size="md"
                      selected={isSelected}
                      disabled={isUsed || phase !== 'SELECTING'}
                      highlightStats={currentStip.stats}
                      onClick={() => toggleCardSelection(card.instanceId)}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* PHASE 5: MATCH OVER SUMMARY */}
        {phase === 'MATCH_OVER' && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="py-10 max-w-2xl mx-auto text-center space-y-6"
          >
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-400">
              {playerWins >= opponentWins ? (
                <Trophy className="w-8 h-8" />
              ) : (
                <Shield className="w-8 h-8 text-red-400" />
              )}
            </div>

            <div>
              <h2 className="text-3xl font-black text-white">
                {playerWins >= opponentWins
                  ? 'انتصار مدوٍ في الحلبة!'
                  : 'مواجهة قوية — استعد للجولة القادمة!'}
              </h2>
              <p className="text-slate-300 text-sm mt-2">
                النتيجة: <span className="font-stats font-bold text-amber-300">{playerWins}</span> مقابل{' '}
                <span className="font-stats font-bold text-red-400">{opponentWins}</span> ضد{' '}
                {opponent.challengerName}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto">
              <div className="p-4 rounded-xl bg-[#141926] border border-white/10">
                <div className="text-xs text-slate-400">رصيد الحلبة</div>
                <div className="font-stats text-2xl font-black text-amber-400 mt-1">
                  +{playerWins > opponentWins ? 150 + Math.max(0, streak - 1) * 20 : playerWins === opponentWins ? 95 : 60}
                </div>
              </div>
              <div className={`p-4 rounded-xl bg-[#141926] border ${lastMatchSummary?.hitTenBonus ? 'border-amber-400' : 'border-white/10'}`}>
                <div className="text-xs text-slate-400">
                  {lastMatchSummary?.hitTenBonus ? 'سحبات اللوحة (بونص ٣ انتصارات!)' : 'سحبات اللوحة'}
                </div>
                <div className="font-stats text-2xl font-black text-emerald-400 mt-1">
                  +{lastMatchSummary?.picksEarned ?? 1}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#141926] border border-white/10">
                <div className="text-xs text-slate-400">جارج حمراء + XP</div>
                <div className="font-stats text-xl font-black text-rose-400 mt-1">
                  +{lastMatchSummary?.redChargesEarned ?? 1} جارج
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onGoToDraft}
                className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Award className="w-4 h-4" />
                <span>افتح لوحة السحب الآن</span>
              </button>
              <button
                type="button"
                onClick={startNewMatch}
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                نزال جديد
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </section>
  );
};
