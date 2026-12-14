import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Flame, Sparkles, Zap } from 'lucide-react';
import { STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import { PlayerCard, StatKey, SupportCard } from '../types/game';
import { getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { BriefcaseIcon } from './BriefcaseIcon';

const CASH_BILLS = [
  { id: 1, left: '6%', delay: 0, dur: 5.4, rot: -18, scale: 0.9 },
  { id: 2, left: '16%', delay: 1.1, dur: 6.2, rot: 22, scale: 0.75 },
  { id: 3, left: '28%', delay: 2.3, dur: 5.0, rot: -26, scale: 0.85 },
  { id: 4, left: '42%', delay: 0.6, dur: 6.5, rot: 14, scale: 0.7 },
  { id: 5, left: '58%', delay: 1.8, dur: 5.7, rot: -15, scale: 0.9 },
  { id: 6, left: '72%', delay: 0.3, dur: 6.0, rot: 28, scale: 0.8 },
  { id: 7, left: '84%', delay: 2.1, dur: 5.2, rot: -20, scale: 0.75 },
  { id: 8, left: '92%', delay: 1.4, dur: 6.1, rot: 18, scale: 0.85 },
];

export const FloatingMitbCash: React.FC<{ density?: 'normal' | 'dense' }> = ({
  density = 'normal',
}) => {
  const list = density === 'dense' ? CASH_BILLS : CASH_BILLS.slice(0, 5);
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
      {list.map((bill) => (
        <motion.div
          key={bill.id}
          initial={{ y: -40, opacity: 0, rotate: bill.rot }}
          animate={{
            y: ['-10%', '115%'],
            opacity: [0, 0.75, 0.75, 0],
            rotate: [bill.rot, bill.rot + 24, bill.rot - 12],
            x: [0, 12, -10, 6],
          }}
          transition={{
            duration: bill.dur,
            delay: bill.delay,
            repeat: Infinity,
            ease: 'linear',
          }}
          style={{ left: bill.left, scale: bill.scale }}
          className="absolute -top-6 w-11 h-5 rounded-[3px] border border-emerald-300/70 bg-gradient-to-br from-emerald-500/80 via-emerald-700/85 to-emerald-950/90 shadow-[0_0_12px_rgba(16,185,129,0.45)] flex items-center justify-between px-1.5"
        >
          <span className="text-[7px] font-black text-emerald-100">$</span>
          <span className="text-[6px] font-condensed font-black text-amber-200 tracking-wider">
            MITB
          </span>
          <span className="text-[7px] font-black text-emerald-100">$</span>
        </motion.div>
      ))}
    </div>
  );
};

export const SteelLadderGraphic: React.FC<{
  className?: string;
  rungs?: number;
  glow?: boolean;
}> = ({ className = '', rungs = 7, glow = false }) => {
  return (
    <div
      className={`relative flex flex-col justify-between py-1.5 px-1 border-x-[3px] border-slate-300/85 bg-gradient-to-b from-slate-700/20 via-slate-800/35 to-slate-900/50 ${
        glow ? 'shadow-[0_0_18px_rgba(16,185,129,0.35)] border-emerald-200/75' : ''
      } ${className}`}
    >
      {Array.from({ length: rungs }).map((_, idx) => (
        <div
          key={idx}
          className="h-[3px] w-full rounded-full bg-gradient-to-r from-slate-400 via-slate-100 to-slate-400 shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
        />
      ))}
    </div>
  );
};

export const MitbTitleEmblem: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div dir="ltr" className="inline-flex flex-col items-center select-none">
      <div
        className={`relative rounded-xl border-2 border-amber-300/85 bg-gradient-to-b from-emerald-400 via-emerald-600 to-emerald-950 shadow-[0_0_32px_rgba(16,185,129,0.55),inset_0_2px_6px_rgba(255,255,255,0.4)] ${
          compact ? 'px-3.5 py-1.5' : 'px-5 py-2.5'
        }`}
      >
        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-10 h-2.5 rounded-t-md border-2 border-b-0 border-amber-300 bg-slate-900" />
        <div className="text-center leading-none">
          <div
            className={`font-condensed font-black tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${
              compact ? 'text-base sm:text-lg' : 'text-xl sm:text-3xl'
            }`}
          >
            MONEY{' '}
            <span className="text-amber-300 text-[0.68em] align-middle">IN THE</span>{' '}
            BANK
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 1. DIAMOND BLAST GATE + STAGE RAMP FLY-THROUGH INTRO
 * ==========================================================================*/
interface MitbStageIntroOverlayProps {
  challengerName: string;
  onComplete: () => void;
}

export const MitbStageIntroOverlay: React.FC<MitbStageIntroOverlayProps> = ({
  challengerName,
  onComplete,
}) => {
  const [step, setStep] = useState<'gate' | 'ramp'>('gate');

  useEffect(() => {
    soundEngine.playGateOpen();
    const tRamp = window.setTimeout(() => {
      setStep('ramp');
      soundEngine.playCrowdRoar(0.95, 0.14);
    }, 760);
    const tDone = window.setTimeout(() => {
      onComplete();
    }, 2250);

    return () => {
      window.clearTimeout(tRamp);
      window.clearTimeout(tDone);
    };
  }, []);

  return (
    <div
      dir="ltr"
      className="relative h-80 sm:h-96 rounded-2xl overflow-hidden border border-emerald-400/50 bg-[#04090A] select-none shadow-[0_0_45px_rgba(16,185,129,0.28)]"
    >
      {/* Background: 3D Arena Stage & Ramp */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_18%,rgba(16,185,129,0.42),rgba(4,12,10,0.95)_72%)]">
        {/* Overhead Spotlights */}
        <div className="absolute top-0 left-1/4 w-24 h-72 bg-gradient-to-b from-emerald-300/25 via-emerald-500/10 to-transparent -rotate-12 blur-sm" />
        <div className="absolute top-0 right-1/4 w-24 h-72 bg-gradient-to-b from-amber-300/20 via-emerald-500/10 to-transparent rotate-12 blur-sm" />

        {/* Hanging Giant Briefcase Marquee above Stage */}
        <motion.div
          initial={{ scale: 0.75, y: -25 }}
          animate={{ scale: step === 'ramp' ? 1.15 : 0.85, y: step === 'ramp' ? 6 : -12 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center pt-5"
        >
          <MitbTitleEmblem />
          <div className="mt-2 flex items-center gap-2">
            <div className="hidden sm:grid grid-cols-3 gap-1 opacity-75">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="w-6 h-3.5 rounded-[2px] border border-emerald-400/60 bg-emerald-500/30 animate-pulse"
                />
              ))}
            </div>
            <div className="w-28 h-14 rounded-lg border-2 border-emerald-400/70 bg-gradient-to-b from-emerald-500/35 to-black/90 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.5)]">
              <BriefcaseIcon className="w-11 h-9" />
            </div>
            <div className="hidden sm:grid grid-cols-3 gap-1 opacity-75">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="w-6 h-3.5 rounded-[2px] border border-emerald-400/60 bg-emerald-500/30 animate-pulse"
                />
              ))}
            </div>
          </div>
        </motion.div>

        {/* Glowing Green Entrance Ramp Leading to Ring */}
        <div className="mitb-stage-3d absolute inset-x-0 bottom-0 h-44 flex items-end justify-center pointer-events-none">
          <motion.div
            animate={step === 'ramp' ? { scale: 1.28, y: 12 } : { scale: 1, y: 0 }}
            transition={{ duration: 1.1 }}
            className="mitb-ramp-plane w-56 sm:w-72 h-52 bg-gradient-to-b from-emerald-400/80 via-emerald-600/45 to-slate-900/95 border-x-4 border-emerald-300/80 shadow-[0_0_36px_rgba(16,185,129,0.65)] flex flex-col items-center justify-end pb-4"
          >
            <div className="w-full h-1.5 bg-amber-300/70 mb-3" />
            <div className="px-3 py-1 rounded bg-black/85 border border-emerald-400/60 font-condensed text-xs font-black tracking-widest text-emerald-300">
              CHALLENGER: {challengerName}
            </div>
          </motion.div>
        </div>

        {/* Flanking Stage Ladders */}
        <SteelLadderGraphic className="absolute left-8 sm:left-16 bottom-6 w-7 h-36 opacity-80" glow />
        <SteelLadderGraphic className="absolute right-8 sm:right-16 bottom-6 w-7 h-36 opacity-80" glow />
      </div>

      {/* Diamond X Metallic Blast Doors */}
      <motion.div
        initial={{ x: '0%', y: '0%', opacity: 1 }}
        animate={step === 'ramp' ? { x: '-115%', y: '-35%', opacity: 0 } : { x: '0%', y: '0%', opacity: 1 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-y-0 left-0 w-1/2 z-30 bg-[repeating-linear-gradient(-45deg,#1e293b,#1e293b_14px,#eab308_14px,#eab308_24px,#10b981_24px,#10b981_34px)] border-r-4 border-amber-400 shadow-2xl"
      />
      <motion.div
        initial={{ x: '0%', y: '0%', opacity: 1 }}
        animate={step === 'ramp' ? { x: '115%', y: '35%', opacity: 0 } : { x: '0%', y: '0%', opacity: 1 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-y-0 right-0 w-1/2 z-30 bg-[repeating-linear-gradient(45deg,#1e293b,#1e293b_14px,#eab308_14px,#eab308_24px,#10b981_24px,#10b981_34px)] border-l-4 border-amber-400 shadow-2xl"
      />

      {/* Spinning Center Gate Seal */}
      {step === 'gate' && (
        <motion.div
          initial={{ scale: 0.8, rotate: 0, opacity: 1 }}
          animate={{ scale: 1.15, rotate: 180, opacity: 1 }}
          transition={{ duration: 0.68 }}
          className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none"
        >
          <div className="w-24 h-24 rounded-full border-4 border-amber-300 bg-slate-950/95 shadow-[0_0_40px_rgba(16,185,129,0.9)] flex items-center justify-center">
            <BriefcaseIcon className="w-12 h-10" />
          </div>
        </motion.div>
      )}

      {/* Skip CTA */}
      <button
        type="button"
        onClick={() => {
          soundEngine.playClick();
          onComplete();
        }}
        dir="rtl"
        className="absolute bottom-3 left-3 z-50 px-3.5 py-1.5 rounded-lg bg-black/80 hover:bg-emerald-500 hover:text-slate-950 border border-emerald-400/50 text-xs font-black text-emerald-200 cursor-pointer transition-colors"
      >
        تخطي الدخول واللعب فوراً
      </button>
    </div>
  );
};

/* ============================================================================
 * 2. 3D PERSPECTIVE STAGE ENTRANCE + LADDER RING CLASH
 * ==========================================================================*/
interface MitbRingClash3DProps {
  playerCard: PlayerCard;
  opponentCard: PlayerCard;
  winner: 'player' | 'opponent' | 'draw';
  stats: StatKey[];
  playerSupport?: SupportCard;
  finisherName?: string;
  isFinalRound?: boolean;
  onImpact?: () => void;
  onComplete: () => void;
}

type MitbClashBeat = 'stage_entrance' | 'brawl1' | 'brawl2' | 'climb_ko';

export const MitbRingClash3D: React.FC<MitbRingClash3DProps> = ({
  playerCard,
  opponentCard,
  winner,
  stats,
  playerSupport,
  finisherName,
  isFinalRound = false,
  onImpact,
  onComplete,
}) => {
  const [beat, setBeat] = useState<MitbClashBeat>('stage_entrance');

  const pTpl = getTemplate(playerCard.templateId);
  const oTpl = getTemplate(opponentCard.templateId);
  const pTier = TIER_CONFIG[playerCard.tier] || TIER_CONFIG.swarm;
  const oTier = TIER_CONFIG[opponentCard.tier] || TIER_CONFIG.swarm;

  useEffect(() => {
    soundEngine.playCrowdRoar(0.85, 0.13);

    const t1 = window.setTimeout(() => {
      setBeat('brawl1');
      soundEngine.playPunch();
      onImpact?.();
    }, 680);

    const t2 = window.setTimeout(() => {
      setBeat('brawl2');
      soundEngine.playSlam();
      soundEngine.playLadderClang();
      onImpact?.();
    }, 1220);

    const t3 = window.setTimeout(() => {
      setBeat('climb_ko');
      soundEngine.playRingOut();
      if (isFinalRound && winner === 'player') {
        window.setTimeout(() => soundEngine.playBriefcaseSnap(), 260);
      } else if (winner === 'player') {
        window.setTimeout(() => soundEngine.playVictory(), 260);
      } else if (winner === 'opponent') {
        window.setTimeout(() => soundEngine.playDefeat(), 260);
      }
      onImpact?.();
    }, 1780);

    const tDone = window.setTimeout(() => {
      onComplete();
    }, 2850);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tDone);
    };
  }, []);

  const winningTpl = winner === 'player' ? pTpl : oTpl;
  const losingTpl = winner === 'player' ? oTpl : pTpl;

  const getPlayerAnimate = () => {
    if (beat === 'stage_entrance') {
      return { x: -86, y: 12, scale: 1, rotate: -4, opacity: 1 };
    }
    if (beat === 'brawl1') {
      return { x: -18, y: -4, scale: 1.06, rotate: 6, opacity: 1 };
    }
    if (beat === 'brawl2') {
      return { x: -24, y: 6, scale: 1.08, rotate: -5, opacity: 1 };
    }
    // climb_ko
    if (winner === 'player') {
      return {
        x: 0,
        y: isFinalRound ? -52 : -38,
        scale: 1.12,
        rotate: 0,
        opacity: 1,
      };
    }
    if (winner === 'opponent') {
      return { x: -235, y: -110, scale: 0.44, rotate: -52, opacity: 0 };
    }
    return { x: -80, y: 14, scale: 0.94, rotate: -10, opacity: 0.85 };
  };

  const getOpponentAnimate = () => {
    if (beat === 'stage_entrance') {
      return { x: 86, y: 12, scale: 1, rotate: 4, opacity: 1 };
    }
    if (beat === 'brawl1') {
      return { x: 18, y: 4, scale: 1.06, rotate: -6, opacity: 1 };
    }
    if (beat === 'brawl2') {
      return { x: 24, y: -6, scale: 1.08, rotate: 5, opacity: 1 };
    }
    // climb_ko
    if (winner === 'opponent') {
      return {
        x: 0,
        y: isFinalRound ? -52 : -38,
        scale: 1.12,
        rotate: 0,
        opacity: 1,
      };
    }
    if (winner === 'player') {
      return { x: 235, y: -110, scale: 0.44, rotate: 52, opacity: 0 };
    }
    return { x: 80, y: 14, scale: 0.94, rotate: 10, opacity: 0.85 };
  };

  return (
    <div className="space-y-3">
      {/* Live Play-by-Play Commentary */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-black/85 border border-emerald-400/35">
        <div className="flex items-center gap-2 text-xs md:text-sm font-black text-white">
          <Flame className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            {beat === 'stage_entrance' &&
              `دخول ${pTpl.nameAr} و ${oTpl.nameAr} من مسرح Money in the Bank عبر الممر المضيء إلى الحلبة!`}
            {beat === 'brawl1' &&
              `اشتباك عنيف وسط السلالم على (${stats.map((s) => STAT_LABELS[s].ar).join(' + ')})!`}
            {beat === 'brawl2' &&
              (finisherName
                ? `${winningTpl.nameAr} يضرب بالفينشر (${finisherName}) فوق السلم المعدني!`
                : 'اصطدام مدوٍ على السلم الحديدي!')}
            {beat === 'climb_ko' &&
              (winner === 'draw'
                ? 'سقوط مزدوج بجانب السلم!'
                : isFinalRound
                  ? `${winningTpl.nameAr} يطرد ${losingTpl.nameAr} ويتسلق السلم لانتزاع حقيبة Money in the Bank!`
                  : `${winningTpl.nameAr} يرمي ${losingTpl.nameAr} خارج الحلبة ويتسلق السلم!`)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onComplete();
          }}
          className="text-[11px] font-bold text-emerald-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          تخطي للنتيجة
        </button>
      </div>

      {/* 3D Perspective Stage + Ramp + Ladder Ring */}
      <div
        dir="ltr"
        className="relative h-80 sm:h-96 rounded-2xl overflow-hidden border border-emerald-400/45 bg-[#04070B] select-none flex items-center justify-center"
      >
        {/* Arena Crowd + Emerald Spotlights */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_22%,rgba(16,185,129,0.3),rgba(3,6,10,0.98)_75%)] pointer-events-none" />
        <div className="absolute top-0 left-1/3 w-20 h-60 bg-gradient-to-b from-emerald-300/20 to-transparent -rotate-12 blur-md pointer-events-none" />
        <div className="absolute top-0 right-1/3 w-20 h-60 bg-gradient-to-b from-amber-300/15 to-transparent rotate-12 blur-md pointer-events-none" />

        {/* Far Titantron Stage & Green LED Screens */}
        <div className="absolute top-2 inset-x-0 flex flex-col items-center pointer-events-none z-0">
          <div className="flex items-center gap-2">
            <div className="hidden sm:grid grid-cols-3 gap-1 opacity-75">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="w-5 h-3 rounded-[2px] bg-emerald-500/45 border border-emerald-300/40" />
              ))}
            </div>
            <div className="px-4 py-1 rounded-md border border-emerald-300/75 bg-gradient-to-b from-emerald-500/50 to-black text-[10px] font-condensed font-black tracking-[0.18em] text-white shadow-[0_0_20px_rgba(16,185,129,0.65)]">
              MONEY IN THE BANK
            </div>
            <div className="hidden sm:grid grid-cols-3 gap-1 opacity-75">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="w-5 h-3 rounded-[2px] bg-emerald-500/45 border border-emerald-300/40" />
              ))}
            </div>
          </div>

          {/* Glowing Green Entrance Ramp connecting Stage -> Ring */}
          <div className="mitb-stage-3d w-28 h-24 -mt-1 flex justify-center">
            <div className="mitb-ramp-plane w-20 h-28 bg-gradient-to-b from-emerald-400/70 via-emerald-600/35 to-emerald-950/60 border-x-2 border-emerald-300/75 shadow-[0_0_20px_rgba(16,185,129,0.5)]" />
          </div>
        </div>

        {/* Hanging MITB Briefcase at the Top Center */}
        <motion.div
          animate={
            beat === 'climb_ko' && isFinalRound && winner !== 'draw'
              ? { y: -12, scale: 1.2 }
              : { y: [0, 3, 0] }
          }
          transition={{ duration: 1.4, repeat: beat === 'climb_ko' ? 0 : Infinity }}
          className="absolute top-10 z-20 flex flex-col items-center pointer-events-none"
        >
          <div className="w-[2px] h-4 bg-slate-300/80" />
          <div className="px-2 py-1 rounded-lg bg-black/75 border border-amber-300/70 shadow-[0_0_22px_rgba(250,204,21,0.65)]">
            <BriefcaseIcon className="w-9 h-7" />
          </div>
        </motion.div>

        {/* Active Manager Support Card Flash on Stage Entrance */}
        {playerSupport && beat === 'stage_entrance' && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            className="absolute top-3 left-3 z-40 px-3 py-1.5 rounded-lg border border-amber-300 bg-black/90 text-xs font-black text-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.5)] flex items-center gap-1.5"
            dir="rtl"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span>دعم {playerSupport.name} مُفعّل!</span>
          </motion.div>
        )}

        {/* 3D Perspective Ring Canvas + Steel Ladders */}
        <div className="mitb-stage-3d absolute inset-x-3 sm:inset-x-10 bottom-3 top-20 flex items-end justify-center pointer-events-none z-10">
          <div className="mitb-ring-plane relative w-full h-full rounded-xl border-2 border-emerald-400/50 bg-gradient-to-b from-slate-800/80 via-slate-900/95 to-black shadow-[0_20px_40px_rgba(0,0,0,0.9),inset_0_0_32px_rgba(16,185,129,0.16)]">
            {/* Ring Center MITB Watermark */}
            <div className="absolute inset-0 flex items-center justify-center opacity-20">
              <div className="w-28 h-28 rounded-full border-4 border-emerald-400 flex items-center justify-center font-condensed font-black text-xs tracking-widest text-emerald-300">
                MITB ARENA
              </div>
            </div>

            {/* 3 Ring Ropes */}
            <div className="absolute inset-x-0 top-4 h-[2px] bg-emerald-400/80 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            <div className="absolute inset-x-0 top-10 h-[2px] bg-white/45" />
            <div className="absolute inset-x-0 top-16 h-[2px] bg-emerald-400/75" />

            {/* Corner Turnbuckle Posts */}
            <div className="absolute -top-2 -left-1.5 w-3.5 h-20 rounded-sm bg-emerald-500 border border-white/40" />
            <div className="absolute -top-2 -right-1.5 w-3.5 h-20 rounded-sm bg-amber-400 border border-white/40" />

            {/* Flanking Steel Ladders + Tall Center Climbing Ladder */}
            <SteelLadderGraphic className="absolute left-6 sm:left-12 bottom-6 w-6 h-32 opacity-85 -rotate-6" />
            <SteelLadderGraphic className="absolute right-6 sm:right-12 bottom-6 w-6 h-32 opacity-85 rotate-6" />
            <SteelLadderGraphic
              className="absolute left-1/2 -translate-x-1/2 bottom-5 w-9 h-44 opacity-95"
              rungs={9}
              glow
            />

            {/* Ring Apron LED Skirts */}
            <div className="absolute inset-x-0 -bottom-5 h-6 rounded-b-lg bg-gradient-to-r from-emerald-950 via-emerald-600/85 to-emerald-950 border-t-2 border-emerald-300 flex items-center justify-between px-4 font-condensed text-[10px] font-black tracking-[0.22em] text-white">
              <span>MONEY IN THE BANK</span>
              <span className="text-amber-200">SUPER ARENA</span>
              <span>MONEY IN THE BANK</span>
            </div>
          </div>
        </div>

        {/* Center Impact Flash */}
        {(beat === 'brawl1' || beat === 'brawl2' || beat === 'climb_ko') && (
          <motion.div
            key={beat}
            initial={{ scale: 0.45, opacity: 1 }}
            animate={{ scale: 1.4, opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="absolute z-40 pointer-events-none flex flex-col items-center justify-center"
          >
            <div className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-amber-300 text-slate-950 font-condensed font-black text-base tracking-wider shadow-[0_0_28px_rgba(16,185,129,0.95)] flex items-center gap-1.5">
              <Zap className="w-4 h-4 fill-slate-950" />
              <span>
                {beat === 'brawl1'
                  ? 'LADDER CLASH!'
                  : beat === 'brawl2'
                    ? finisherName || 'LADDER SLAM!'
                    : winner === 'draw'
                      ? 'DOUBLE KO!'
                      : isFinalRound
                        ? 'BRIEFCASE CAPTURED!'
                        : 'CLIMB & ELIMINATE!'}
              </span>
            </div>
          </motion.div>
        )}

        {/* Fighter 1: Player Card (flies in from Stage down Ramp!) */}
        <motion.div
          initial={{ x: -24, y: -110, scale: 0.36, opacity: 0.2 }}
          animate={getPlayerAnimate()}
          transition={{ type: 'spring', stiffness: 220, damping: 18 }}
          className="relative z-30 w-28 sm:w-32 h-40 sm:h-44 rounded-xl overflow-hidden border-2 bg-[#070B12] shadow-2xl mt-8"
          style={{
            borderColor: beat === 'climb_ko' && winner === 'player' ? '#10B981' : pTier.borderHex,
            boxShadow:
              beat === 'climb_ko' && winner === 'player'
                ? '0 0 30px rgba(16,185,129,0.85)'
                : '0 14px 28px rgba(0,0,0,0.88)',
          }}
        >
          <img
            src={pTpl.imageUrl}
            alt={pTpl.nameEn}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-2 py-1.5 text-center">
            <div className="text-[9px] font-black text-emerald-400">أنت</div>
            <div className="font-condensed text-xs font-black text-white truncate">
              {pTpl.nameEn}
            </div>
          </div>
          {beat === 'climb_ko' && winner === 'player' && (
            <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-emerald-400 text-slate-950 font-black text-[9px] flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              <span>WIN</span>
            </div>
          )}
        </motion.div>

        {/* Fighter 2: Opponent Card (flies in from Stage down Ramp!) */}
        <motion.div
          initial={{ x: 24, y: -110, scale: 0.36, opacity: 0.2 }}
          animate={getOpponentAnimate()}
          transition={{ type: 'spring', stiffness: 220, damping: 18 }}
          className="relative z-30 w-28 sm:w-32 h-40 sm:h-44 rounded-xl overflow-hidden border-2 bg-[#070B12] shadow-2xl mt-8"
          style={{
            borderColor: beat === 'climb_ko' && winner === 'opponent' ? '#EF4444' : oTier.borderHex,
            boxShadow:
              beat === 'climb_ko' && winner === 'opponent'
                ? '0 0 30px rgba(239,68,68,0.85)'
                : '0 14px 28px rgba(0,0,0,0.88)',
          }}
        >
          <img
            src={oTpl.imageUrl}
            alt={oTpl.nameEn}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-2 py-1.5 text-center">
            <div className="text-[9px] font-black text-red-400">الخصم</div>
            <div className="font-condensed text-xs font-black text-white truncate">
              {oTpl.nameEn}
            </div>
          </div>
          {beat === 'climb_ko' && winner === 'opponent' && (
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

/* ============================================================================
 * 3. BRIEFCASE OPEN & 2X CONTRACTS EXPLOSION
 * ==========================================================================*/
interface MitbBriefcaseExplosionProps {
  didWinBriefcase: boolean;
  isDoubleBonus: boolean;
  coinsEarned: number;
}

export const MitbBriefcaseExplosion: React.FC<MitbBriefcaseExplosionProps> = ({
  didWinBriefcase,
  isDoubleBonus,
  coinsEarned,
}) => {
  return (
    <div
      dir="ltr"
      className="relative mx-auto w-full max-w-md h-44 rounded-2xl border border-emerald-400/40 bg-gradient-to-b from-emerald-950/55 via-[#091216] to-[#06090E] overflow-hidden flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.28)]"
    >
      <FloatingMitbCash density={didWinBriefcase ? 'dense' : 'normal'} />

      {/* Bursting Light Rays */}
      {didWinBriefcase && (
        <motion.div
          initial={{ scale: 0.4, opacity: 0.9 }}
          animate={{ scale: 1.5, opacity: 0.35 }}
          transition={{ duration: 1.2, repeat: Infinity, repeatType: 'reverse' }}
          className="absolute w-48 h-48 rounded-full bg-[radial-gradient(circle,rgba(250,204,21,0.45),rgba(16,185,129,0.22),transparent_70%)] pointer-events-none"
        />
      )}

      {/* Flying Contracts Popping Out of Briefcase */}
      {didWinBriefcase &&
        [-46, 0, 46].map((offsetX, i) => (
          <motion.div
            key={i}
            initial={{ y: 20, x: 0, opacity: 0, rotate: 0, scale: 0.6 }}
            animate={{
              y: -36 - (i === 1 ? 14 : 0),
              x: offsetX,
              opacity: 1,
              rotate: i === 0 ? -16 : i === 2 ? 16 : 0,
              scale: 1,
            }}
            transition={{ duration: 0.65, delay: 0.12 * i, ease: [0.16, 1, 0.3, 1] }}
            className="absolute z-20 w-16 h-20 rounded-lg border-2 border-emerald-300 bg-gradient-to-b from-emerald-500 via-emerald-700 to-emerald-950 shadow-[0_8px_20px_rgba(0,0,0,0.75)] flex flex-col items-center justify-center px-1 text-center"
          >
            <div className="text-[8px] font-condensed font-black tracking-widest text-amber-200">
              CONTRACT
            </div>
            <div className="w-8 h-[1px] bg-white/40 my-1" />
            <div className="font-stats text-xs font-black text-white">MITB</div>
          </motion.div>
        ))}

      {/* Central Gold/Green Briefcase */}
      <motion.div
        initial={{ scale: 0.7, y: 20 }}
        animate={{ scale: 1.05, y: 14 }}
        transition={{ type: 'spring', stiffness: 240, damping: 16 }}
        className="relative z-30 flex flex-col items-center"
      >
        <div className="px-5 py-3 rounded-2xl bg-black/75 border-2 border-amber-400/75 shadow-[0_0_28px_rgba(250,204,21,0.5)]">
          <BriefcaseIcon className="w-16 h-12" />
        </div>
      </motion.div>

      {/* Coins + 2X Stamp */}
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.35, type: 'spring', stiffness: 260 }}
        className="absolute bottom-2.5 right-3 z-40 flex items-center gap-1.5 px-3 py-1 rounded-lg bg-black/90 border border-amber-400 shadow-lg"
      >
        {isDoubleBonus && (
          <span className="font-condensed font-black text-sm px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
            2X
          </span>
        )}
        <span className="font-stats text-base font-black text-emerald-300">
          +{coinsEarned}
        </span>
      </motion.div>
    </div>
  );
};
