import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Coins, Layers, RefreshCw, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { SUPPORT_CARDS, TIER_CONFIG } from '../data/wrestlers';
import { DraftTile, PlayerCard } from '../types/game';
import { getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

interface DraftBoardProps {
  board: DraftTile[];
  boardLevel: number;
  picksRemaining: number;
  tbgCharges?: number;
  onPickTile: (tileId: number) => DraftTile | null;
  onGoToArena: () => void;
}

export const DraftBoard: React.FC<DraftBoardProps> = ({
  board,
  boardLevel,
  picksRemaining,
  tbgCharges = 0,
  onPickTile,
  onGoToArena,
}) => {
  const [lastRevealed, setLastRevealed] = useState<DraftTile | null>(null);

  const handleTileClick = (tile: DraftTile) => {
    if (tile.revealed || picksRemaining <= 0) return;
    soundEngine.playCardFlip();
    const result = onPickTile(tile.id);
    if (result) {
      if (result.rewardType === 'reset_shard') {
        soundEngine.playProCombine();
      } else if (result.rewardType === 'card') {
        soundEngine.playVictory();
      }
      setLastRevealed(result);
    }
  };

  const renderTileContent = (tile: DraftTile) => {
    if (!tile.revealed) {
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-2">
          <Shield className="w-7 h-7 text-amber-400/75 mb-1.5" />
          <span className="font-condensed text-xs tracking-wider text-slate-300 font-bold">
            #{tile.id + 1}
          </span>
          <span className="text-[11px] text-slate-500 mt-0.5">اسحب الآن</span>
        </div>
      );
    }

    if (tile.rewardType === 'card' && tile.card) {
      const tpl = getTemplate(tile.card.templateId);
      const tier = TIER_CONFIG[tile.card.tier] || TIER_CONFIG.swarm;
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-2">
          <span className="text-[10px] font-condensed font-extrabold tracking-wider" style={{ color: tier.textHex }}>
            {tier.nameEn}
          </span>
          <span className="text-xs font-condensed font-black text-white truncate max-w-full mt-0.5">
            {tpl.nameEn}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5">{tpl.nameAr}</span>
        </div>
      );
    }

    if (tile.rewardType === 'support') {
      const sup = SUPPORT_CARDS.find((s) => s.id === tile.supportId);
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-2">
          <Zap className="w-6 h-6 text-sky-400 mb-1" />
          <span className="text-xs font-bold text-white truncate max-w-full">
            {sup?.name ?? 'بطاقة دعم'}
          </span>
          <span className="text-[10px] text-sky-300 mt-0.5">دعم تكتيكي</span>
        </div>
      );
    }

    if (tile.rewardType === 'credits') {
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-2">
          <Coins className="w-6 h-6 text-amber-400 mb-1" />
          <span className="font-stats text-sm font-black text-amber-300">
            +{tile.creditsAmount}
          </span>
          <span className="text-[10px] text-slate-400">رصيد حلبة</span>
        </div>
      );
    }

    if (tile.rewardType === 'xp_pack') {
      return (
        <div className="flex flex-col items-center justify-center h-full text-center p-2">
          <Sparkles className="w-6 h-6 text-emerald-400 mb-1" />
          <span className="font-stats text-sm font-black text-emerald-300">
            +{tile.xpAmount} XP
          </span>
          <span className="text-[10px] text-slate-400">طاقة تدريب</span>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-2">
        <RefreshCw className="w-6 h-6 text-red-400 mb-1" />
        <span className="text-xs font-black text-red-300">بطاقة إعادة اللوحة</span>
        <span className="text-[10px] text-slate-300 mt-0.5">ترقية اللوحة</span>
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h1 className="text-2xl font-black text-white">لوحة السحب والجوائز</h1>
          <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span>مستوى اللوحة الحالي: <strong className="font-stats text-amber-300">{boardLevel}</strong></span>
            <span aria-hidden="true">·</span>
            <span>السحبات المتاحة: <strong className="font-stats text-emerald-400">{picksRemaining}</strong></span>
            <span aria-hidden="true">·</span>
            <span>جارج حمراء (لتيم باتل جراوند): <strong className="font-stats text-rose-400">{tbgCharges}</strong></span>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToArena}
          className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Swords className="w-4 h-4" />
          <span>العودة للحلبة لكسب سحبات</span>
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* 5x4 Tile Grid */}
        <div className="lg:col-span-8 bg-[#121723] border border-white/10 rounded-2xl p-4 md:p-5">
          {picksRemaining <= 0 && (
            <div className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs flex items-center justify-between gap-3">
              <span>نفدت سحباتك الحالية. فز بدون خسارة لـ ٤ سحبات · فز بـ ٣ سحبات · تعادل بـ ٢ · خسارة بـ ١ (و١٠ كروت كل ٣ انتصارات!).</span>
              <button
                type="button"
                onClick={onGoToArena}
                className="px-3 py-1.5 rounded bg-amber-500 text-slate-950 font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                ابدأ نزال
              </button>
            </div>
          )}

          <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5 md:gap-3">
            {board.map((tile) => {
              const canClick = !tile.revealed && picksRemaining > 0;
              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={!canClick}
                  onClick={() => handleTileClick(tile)}
                  className={`aspect-[4/5] rounded-xl border transition-all duration-150 ${
                    tile.revealed
                      ? 'bg-[#0B0E14] border-white/10 opacity-90 cursor-default'
                      : canClick
                        ? 'bg-gradient-to-br from-[#1C2436] to-[#121826] border-amber-400/40 hover:border-amber-400 hover:-translate-y-0.5 cursor-pointer shadow-md'
                        : 'bg-[#141925] border-white/5 opacity-55 cursor-not-allowed'
                  }`}
                >
                  {renderTileContent(tile)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Last Pull Showcase */}
        <div className="lg:col-span-4 bg-[#121723] border border-white/10 rounded-2xl p-5 flex flex-col items-center text-center">
          <div className="text-xs font-bold text-slate-400 mb-3 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-amber-400" />
            <span>آخر جائزة تم سحبها</span>
          </div>

          {!lastRevealed && (
            <div className="py-12 text-sm text-slate-400">
              اختر أي بطاقة مغلقة من اللوحة لكشف جائزتك الفورية.
            </div>
          )}

          {lastRevealed?.rewardType === 'card' && lastRevealed.card && (
            <motion.div
              key={lastRevealed.card.instanceId}
              initial={{ scale: 0.78, rotateY: 80, opacity: 0 }}
              animate={{ scale: 1, rotateY: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="space-y-3 flex flex-col items-center"
            >
              <SuperCard card={lastRevealed.card as PlayerCard} size="md" />
              <div className="text-xs text-emerald-400 font-bold">
                تمت إضافة البطاقة إلى قائمتك!
              </div>
            </motion.div>
          )}

          {lastRevealed?.rewardType === 'support' && (
            <div className="py-6 space-y-2">
              <Zap className="w-10 h-10 text-sky-400 mx-auto" />
              <div className="text-lg font-black text-white">
                {SUPPORT_CARDS.find((s) => s.id === lastRevealed.supportId)?.name}
              </div>
              <p className="text-xs text-slate-300">
                {SUPPORT_CARDS.find((s) => s.id === lastRevealed.supportId)?.description}
              </p>
            </div>
          )}

          {lastRevealed?.rewardType === 'credits' && (
            <div className="py-8 space-y-2">
              <Coins className="w-10 h-10 text-amber-400 mx-auto" />
              <div className="font-stats text-3xl font-black text-amber-300">
                +{lastRevealed.creditsAmount}
              </div>
              <div className="text-xs text-slate-300">رصيد حلبة لشراء الحزم من المتجر</div>
            </div>
          )}

          {lastRevealed?.rewardType === 'xp_pack' && (
            <div className="py-8 space-y-2">
              <Sparkles className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="font-stats text-3xl font-black text-emerald-300">
                +{lastRevealed.xpAmount} XP
              </div>
              <div className="text-xs text-slate-300">طاقة تدريب لتطوير مستويات مصارعيك</div>
            </div>
          )}

          {lastRevealed?.rewardType === 'reset_shard' && (
            <div className="py-8 space-y-2">
              <RefreshCw className="w-10 h-10 text-red-400 mx-auto" />
              <div className="text-lg font-black text-white">ترقية وإعادة تعيين اللوحة!</div>
              <div className="text-xs text-slate-300">
                ارتفع مستوى اللوحة وزادت فرص سحب بطاقات أسطورية وتيتان + رصيد إضافي{' '}
                <span className="font-stats text-amber-300">+{lastRevealed.creditsAmount}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
