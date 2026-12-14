import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Flame, Sparkles, Zap } from 'lucide-react';
import { TIER_CONFIG } from '../data/wrestlers';
import { PlayerCard } from '../types/game';
import { getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';

interface RingBattleStageProps {
  playerCard: PlayerCard;
  opponentCard: PlayerCard;
  winner: 'player' | 'opponent' | 'draw';
  finisherName?: string;
  accentTheme?: 'emerald' | 'amber';
  onImpact?: () => void;
  onComplete: () => void;
}

type FightBeat = 'enter' | 'brawl1' | 'brawl2' | 'knockout';

export const RingBattleStage: React.FC<RingBattleStageProps> = ({
  playerCard,
  opponentCard,
  winner,
  finisherName,
  accentTheme = 'emerald',
  onImpact,
  onComplete,
}) => {
  const [beat, setBeat] = useState<FightBeat>('enter');

  const pTpl = getTemplate(playerCard.templateId);
  const oTpl = getTemplate(opponentCard.templateId);
  const pTier = TIER_CONFIG[playerCard.tier] || TIER_CONFIG.swarm;
  const oTier = TIER_CONFIG[opponentCard.tier] || TIER_CONFIG.swarm;

  const isEmerald = accentTheme === 'emerald';
  const ropeColor = isEmerald ? 'rgba(16, 185, 129, 0.72)' : 'rgba(245, 158, 11, 0.72)';
  const postColor = isEmerald ? '#10B981' : '#F59E0B';

  useEffect(() => {
    soundEngine.playCrowdRoar(0.75, 0.1);

    const t1 = window.setTimeout(() => {
      setBeat('brawl1');
      soundEngine.playPunch();
      onImpact?.();
    }, 360);

    const t2 = window.setTimeout(() => {
      setBeat('brawl2');
      soundEngine.playSlam();
      onImpact?.();
    }, 820);

    const t3 = window.setTimeout(() => {
      setBeat('knockout');
      soundEngine.playRingOut();
      onImpact?.();
      if (winner === 'player') {
        window.setTimeout(() => soundEngine.playVictory(), 280);
      } else if (winner === 'opponent') {
        window.setTimeout(() => soundEngine.playDefeat(), 280);
      }
    }, 1300);

    const tDone = window.setTimeout(() => {
      onComplete();
    }, 2250);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tDone);
    };
  }, []);

  const winningTpl = winner === 'player' ? pTpl : oTpl;
  const losingTpl = winner === 'player' ? oTpl : pTpl;

  // Determine motion variants per fighter (note dir="rtl" vs explicit LTR stage so X directions are predictable!)
  const getPlayerAnimate = () => {
    if (beat === 'enter') return { x: -75, y: 0, rotate: -3, scale: 1, opacity: 1 };
    if (beat === 'brawl1') return { x: -16, y: -6, rotate: 6, scale: 1.05, opacity: 1 };
    if (beat === 'brawl2') return { x: -24, y: 4, rotate: -5, scale: 1.06, opacity: 1 };
    // knockout
    if (winner === 'player') {
      return { x: 0, y: -8, rotate: 0, scale: 1.15, opacity: 1 };
    }
    if (winner === 'opponent') {
      // Thrown OVER the top rope out to the left!
      return { x: -230, y: -120, rotate: -48, scale: 0.42, opacity: 0 };
    }
    return { x: -75, y: 8, rotate: -10, scale: 0.96, opacity: 0.85 };
  };

  const getOpponentAnimate = () => {
    if (beat === 'enter') return { x: 75, y: 0, rotate: 3, scale: 1, opacity: 1 };
    if (beat === 'brawl1') return { x: 16, y: 4, rotate: -6, scale: 1.05, opacity: 1 };
    if (beat === 'brawl2') return { x: 24, y: -6, rotate: 5, scale: 1.06, opacity: 1 };
    // knockout
    if (winner === 'opponent') {
      return { x: 0, y: -8, rotate: 0, scale: 1.15, opacity: 1 };
    }
    if (winner === 'player') {
      // Thrown OVER the top rope out to the right!
      return { x: 230, y: -120, rotate: 48, scale: 0.42, opacity: 0 };
    }
    return { x: 75, y: 8, rotate: 10, scale: 0.96, opacity: 0.85 };
  };

  return (
    <div className="space-y-4">
      {/* Live Play-by-Play Commentary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-black/75 border border-white/10">
        <div className="flex items-center gap-2 text-xs md:text-sm font-black text-white">
          <Flame className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {beat === 'enter' && `دخول ${pTpl.nameAr} و ${oTpl.nameAr} إلى حلبة المصارعة!`}
            {beat === 'brawl1' && 'اشتباك قوي وضربات متبادلة وسط الحلبة!'}
            {beat === 'brawl2' &&
              (finisherName
                ? `${winningTpl.nameAr} ينفّذ الفينشر (${finisherName})!`
                : 'اصطدام عنيف على الحبال الوسطى!')}
            {beat === 'knockout' &&
              (winner === 'draw'
                ? 'تعادل مزدوج! كلا المصارعين سقطا على أرض الحلبة!'
                : `${winningTpl.nameAr} يضرب ${losingTpl.nameAr} ويرميه بره الحلبة!`)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onComplete();
          }}
          className="text-[11px] font-bold text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          عرض النتيجة فوراً
        </button>
      </div>

      {/* Wrestling Ring Stage (LTR for consistent left/right ring geometry) */}
      <div
        dir="ltr"
        className="relative h-64 sm:h-72 rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-b from-[#0A0F1A] via-[#0F172A] to-[#080B11] select-none flex items-center justify-center"
      >
        {/* Overhead Arena Spotlight */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: isEmerald
              ? 'radial-gradient(ellipse 65% 55% at 50% 42%, rgba(16,185,129,0.22), transparent 72%)'
              : 'radial-gradient(ellipse 65% 55% at 50% 42%, rgba(245,158,11,0.22), transparent 72%)',
          }}
        />

        {/* Ring Canvas / Mat */}
        <div className="absolute inset-x-4 sm:inset-x-10 bottom-4 top-10 rounded-xl border-2 border-slate-500/45 bg-gradient-to-b from-slate-800/75 via-slate-900/90 to-slate-950 shadow-[inset_0_0_40px_rgba(0,0,0,0.85)]">
          {/* Center Ring Logo */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
            <div
              className="w-28 h-28 rounded-full border-4 flex items-center justify-center font-condensed font-black text-xs tracking-widest"
              style={{ borderColor: postColor, color: postColor }}
            >
              RING CLASH
            </div>
          </div>

          {/* 3 Ring Ropes */}
          <div
            className="absolute inset-x-0 top-4 h-[2px]"
            style={{ backgroundColor: ropeColor, boxShadow: `0 0 8px ${ropeColor}` }}
          />
          <div
            className="absolute inset-x-0 top-10 h-[2px]"
            style={{ backgroundColor: 'rgba(255,255,255,0.45)' }}
          />
          <div
            className="absolute inset-x-0 top-16 h-[2px]"
            style={{ backgroundColor: ropeColor }}
          />

          {/* Corner Turnbuckle Posts */}
          <div
            className="absolute -top-2 -left-1.5 w-3.5 h-20 rounded-sm border border-white/30"
            style={{ backgroundColor: '#10B981' }}
          />
          <div
            className="absolute -top-2 -right-1.5 w-3.5 h-20 rounded-sm border border-white/30"
            style={{ backgroundColor: '#EF4444' }}
          />
        </div>

        {/* Center Impact Flash */}
        {(beat === 'brawl1' || beat === 'brawl2' || beat === 'knockout') && (
          <motion.div
            key={beat}
            initial={{ scale: 0.4, opacity: 1 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 0.42 }}
            className="absolute z-30 pointer-events-none flex flex-col items-center justify-center"
          >
            <div className="px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-condensed font-black text-base tracking-wider shadow-[0_0_28px_rgba(250,204,21,0.9)] flex items-center gap-1">
              <Zap className="w-4 h-4 fill-slate-950" />
              <span>
                {beat === 'brawl1'
                  ? 'IMPACT!'
                  : beat === 'brawl2'
                    ? finisherName || 'FINISHER!'
                    : winner === 'draw'
                      ? 'DOUBLE KO!'
                      : 'OVER THE TOP ROPE!'}
              </span>
            </div>
          </motion.div>
        )}

        {/* Fighter 1: Player Card */}
        <motion.div
          initial={{ x: -190, y: 10, opacity: 0, scale: 0.9 }}
          animate={getPlayerAnimate()}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
          className="relative z-20 w-28 sm:w-32 h-40 sm:h-44 rounded-xl overflow-hidden border-2 bg-[#070B12] shadow-2xl"
          style={{
            borderColor: beat === 'knockout' && winner === 'player' ? '#10B981' : pTier.borderHex,
            boxShadow:
              beat === 'knockout' && winner === 'player'
                ? '0 0 28px rgba(16,185,129,0.75)'
                : `0 12px 24px rgba(0,0,0,0.85)`,
          }}
        >
          <img
            src={pTpl.imageUrl}
            alt={pTpl.nameEn}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent px-2 py-1.5 text-center">
            <div className="text-[9px] font-black text-emerald-400">أنت</div>
            <div className="font-condensed text-xs font-black text-white truncate">
              {pTpl.nameEn}
            </div>
          </div>
          {beat === 'knockout' && winner === 'player' && (
            <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-black text-[9px] flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              <span>WIN</span>
            </div>
          )}
        </motion.div>

        {/* Fighter 2: Opponent Card */}
        <motion.div
          initial={{ x: 190, y: 10, opacity: 0, scale: 0.9 }}
          animate={getOpponentAnimate()}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
          className="relative z-20 w-28 sm:w-32 h-40 sm:h-44 rounded-xl overflow-hidden border-2 bg-[#070B12] shadow-2xl"
          style={{
            borderColor: beat === 'knockout' && winner === 'opponent' ? '#EF4444' : oTier.borderHex,
            boxShadow:
              beat === 'knockout' && winner === 'opponent'
                ? '0 0 28px rgba(239,68,68,0.75)'
                : `0 12px 24px rgba(0,0,0,0.85)`,
          }}
        >
          <img
            src={oTpl.imageUrl}
            alt={oTpl.nameEn}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent px-2 py-1.5 text-center">
            <div className="text-[9px] font-black text-red-400">الخصم</div>
            <div className="font-condensed text-xs font-black text-white truncate">
              {oTpl.nameEn}
            </div>
          </div>
          {beat === 'knockout' && winner === 'opponent' && (
            <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-red-500 text-white font-black text-[9px] flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              <span>WIN</span>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
};
