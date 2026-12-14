import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpCircle,
  Check,
  Image as ImageIcon,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import {
  ARROW_LABELS,
  getWrestlerArtworkOptions,
  STAT_LABELS,
  TIER_CONFIG,
} from '../data/wrestlers';
import { PlayerCard } from '../types/game';
import {
  formatStat,
  getCardFeedXpValue,
  getCardOverall,
  getCardStats,
  getTemplate,
  getXpToNextLevel,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

interface CardDetailModalProps {
  card: PlayerCard | null;
  onClose: () => void;
  xpBank: number;
  inDeck?: boolean;
  onToggleDeck?: (cardId: string) => void;
  onTrainWithXpBank?: (cardId: string, amount: number | 'max') => void;
  availableFodder?: PlayerCard[];
  onTrainWithSacrifice?: (cardId: string, fodderIds: string[]) => void;
  onChangeArtwork?: (cardId: string, customImageUrl?: string) => void;
  roster?: PlayerCard[];
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({
  card,
  onClose,
  xpBank,
  inDeck = false,
  onToggleDeck,
  onTrainWithXpBank,
  availableFodder = [],
  onTrainWithSacrifice,
  onChangeArtwork,
  roster = [],
}) => {
  const [activeTab, setActiveTab] = useState<'improve' | 'change_image'>('improve');
  const [selectedFodderIds, setSelectedFodderIds] = useState<string[]>([]);

  const tpl = useMemo(() => (card ? getTemplate(card.templateId) : null), [card]);
  const tierCfg = useMemo(() => (card ? TIER_CONFIG[card.tier] : null), [card]);
  const stats = useMemo(() => (card ? getCardStats(card) : null), [card]);

  const artworkOptions = useMemo(() => {
    if (!card) return [];
    const baseOpts = getWrestlerArtworkOptions(card.templateId);
    const seen = new Set(baseOpts.map((o) => o.imageUrl));
    const extraFromRoster = roster
      .filter((c) => c.templateId === card.templateId && c.customImageUrl && !seen.has(c.customImageUrl))
      .map((c, idx) => {
        seen.add(c.customImageUrl!);
        return {
          id: `owned_${idx}`,
          labelAr: `نسخة ${TIER_CONFIG[c.tier]?.nameEn || c.tier}`,
          imageUrl: c.customImageUrl!,
        };
      });
    return [...baseOpts, ...extraFromRoster];
  }, [card, roster]);

  if (!card || !tpl || !tierCfg || !stats) return null;

  const totalFodderXp = selectedFodderIds.reduce((sum, fid) => {
    const fCard = availableFodder.find((c) => c.instanceId === fid);
    return sum + (fCard ? getCardFeedXpValue(fCard) : 0);
  }, 0);

  const toggleFodder = (fodderId: string) => {
    soundEngine.playClick();
    setSelectedFodderIds((prev) =>
      prev.includes(fodderId) ? prev.filter((id) => id !== fodderId) : [...prev, fodderId]
    );
  };

  const handleApplyFodder = () => {
    if (selectedFodderIds.length === 0 || !onTrainWithSacrifice) return;
    soundEngine.playVictory();
    onTrainWithSacrifice(card.instanceId, selectedFodderIds);
    setSelectedFodderIds([]);
  };

  const isMaxLevel = card.level >= tierCfg.maxLevel;
  const activeImg = card.customImageUrl || tpl.imageUrl;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/85 backdrop-blur-md"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="relative z-10 w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0B0F19] border border-white/15 p-4 sm:p-6 shadow-[0_0_50px_rgba(0,0,0,0.8)] space-y-4"
        >
          {/* Top Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 left-4 z-20 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Center Card Zoom Presentation */}
          <div className="flex flex-col items-center text-center space-y-3">
            <motion.div
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.2 }}
              className="drop-shadow-[0_15px_30px_rgba(0,0,0,0.7)]"
            >
              <SuperCard card={card} size="md" />
            </motion.div>

            <div className="space-y-1">
              <div
                className="text-xs font-black tracking-wider uppercase"
                style={{ color: tierCfg.textHex }}
              >
                {tierCfg.nameEn} {card.isPro ? '· محترف PRO ★' : ''}
              </div>
              <h2 className="text-2xl font-black text-white font-condensed tracking-wide">
                {tpl.nameEn} · {tpl.nameAr}
              </h2>
              <div className="text-xs text-slate-400">
                {tpl.nickname} · سهم {ARROW_LABELS[tpl.arrow].ar} · فينشر ({tpl.finisher})
              </div>
            </div>
          </div>

          {/* The 2 Primary Action Buttons: "تطوير (Improve)" & "تعديل صورة المصارع (Change Artwork)" */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-black/60 border border-white/10">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('improve');
              }}
              className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'improve'
                  ? 'bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.5)]'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <ArrowUpCircle className="w-5 h-5 shrink-0" />
              <span>تطوير (Improve)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('change_image');
              }}
              className={`py-3 px-3 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'change_image'
                  ? 'bg-cyan-500 text-slate-950 shadow-[0_0_16px_rgba(6,182,212,0.5)]'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <ImageIcon className="w-5 h-5 shrink-0" />
              <span>تعديل صورة المصارع</span>
              {artworkOptions.length > 1 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-stats ${
                    activeTab === 'change_image'
                      ? 'bg-black/40 text-cyan-200'
                      : 'bg-cyan-500/20 text-cyan-300'
                  }`}
                >
                  {artworkOptions.length}
                </span>
              )}
            </button>
          </div>

          {/* TAB 1: IMPROVE (تطوير ورفع المستوى) */}
          {activeTab === 'improve' && (
            <div className="space-y-4 pt-1 animate-in fade-in">
              {/* Level & XP Progress */}
              <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-bold">
                    المستوى <span className="font-stats text-amber-300 text-sm">{card.level}</span> /{' '}
                    <span className="font-stats text-sm">{tierCfg.maxLevel}</span>
                  </span>
                  <span className="font-stats text-slate-400">
                    {isMaxLevel ? 'الحد الأقصى للمستوى' : `${card.xp} / ${getXpToNextLevel(card)} XP`}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-amber-400 to-yellow-300 transition-all duration-300"
                    style={{
                      width: isMaxLevel
                        ? '100%'
                        : `${Math.min(100, Math.round((card.xp / getXpToNextLevel(card)) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              {/* Detailed Stats Grid */}
              <div className="grid grid-cols-2 gap-2">
                {(['pow', 'tgh', 'spd', 'cha'] as const).map((k) => (
                  <div
                    key={k}
                    className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                  >
                    <span className="text-xs text-slate-400">{STAT_LABELS[k].ar}</span>
                    <span className="font-stats text-sm font-black text-white">
                      {formatStat(stats[k])}
                    </span>
                  </div>
                ))}
              </div>

              {/* Quick XP Bank Training Buttons */}
              {!isMaxLevel ? (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span>ترقية فورية من بنك الـ XP</span>
                    </span>
                    <span className="text-xs text-emerald-300 font-stats">
                      رصيدك: {xpBank} XP
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={xpBank < 40 || !onTrainWithXpBank}
                      onClick={() => {
                        soundEngine.playVictory();
                        onTrainWithXpBank?.(card.instanceId, 80);
                      }}
                      className={`py-2.5 px-2 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-1 ${
                        xpBank >= 40
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow'
                          : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <span>+80 XP</span>
                    </button>
                    <button
                      type="button"
                      disabled={xpBank < 80 || !onTrainWithXpBank}
                      onClick={() => {
                        soundEngine.playVictory();
                        onTrainWithXpBank?.(card.instanceId, 800);
                      }}
                      className={`py-2.5 px-2 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-1 ${
                        xpBank >= 80
                          ? 'bg-teal-400 hover:bg-teal-300 text-slate-950 cursor-pointer shadow'
                          : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <span>+800 XP</span>
                    </button>
                    <button
                      type="button"
                      disabled={xpBank < 40 || !onTrainWithXpBank}
                      onClick={() => {
                        soundEngine.playVictory();
                        onTrainWithXpBank?.(card.instanceId, 'max');
                      }}
                      className={`py-2.5 px-2 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-1 ${
                        xpBank >= 40
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer shadow'
                          : 'bg-slate-800/80 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <span>ماكس سريع</span>
                    </button>
                  </div>

                  {/* Fodder Sacrifice */}
                  {availableFodder.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-[11px] text-slate-400">
                        أو ضحِّ ببطاقات إضافية لتغذية هذا المصارع:
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                        {availableFodder.map((fod) => {
                          const fTpl = getTemplate(fod.templateId);
                          const fTier = TIER_CONFIG[fod.tier];
                          const checked = selectedFodderIds.includes(fod.instanceId);
                          return (
                            <button
                              key={fod.instanceId}
                              type="button"
                              onClick={() => toggleFodder(fod.instanceId)}
                              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                checked
                                  ? 'bg-amber-500/20 border-amber-400 text-white'
                                  : 'bg-white/[0.02] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <span className="truncate">
                                {fTpl.nameEn} ({fTier.nameEn} Lv{fod.level})
                              </span>
                              <span className="font-stats text-emerald-400 shrink-0 mr-2">
                                +{getCardFeedXpValue(fod)} XP
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={selectedFodderIds.length === 0}
                        onClick={handleApplyFodder}
                        className={`w-full py-2.5 rounded-xl text-xs font-black transition-colors ${
                          selectedFodderIds.length > 0
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        تطبيق التدريب ({selectedFodderIds.length} بطاقات · +{totalFodderXp} XP)
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 text-center font-bold">
                  وصلت هذه البطاقة إلى مستواها الأقصى!
                </div>
              )}

              {/* Deck Toggle Action */}
              {onToggleDeck && (
                <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                  <span className="text-xs text-slate-400">التشكيلة الأساسية (Exhibition Deck):</span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onToggleDeck(card.instanceId);
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors flex items-center gap-1.5 ${
                      inDeck
                        ? 'bg-red-500/20 border border-red-400/50 text-red-300 hover:bg-red-500/30'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>{inDeck ? 'إزالة من التشكيلة' : 'وضع في التشكيلة'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CHANGE IMAGE (تعديل صورة المصارع) */}
          {activeTab === 'change_image' && (
            <div className="space-y-4 pt-1 animate-in fade-in">
              <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-400/20 text-right space-y-1">
                <div className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4" />
                  <span>تعديل مظهر وصورة المصارع</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  تغيير الصورة يحافظ بنسبة ١٠٠٪ على التير والمستوى والقوة الكاملة لبطاقتك!
                </p>
              </div>

              {onChangeArtwork && artworkOptions.length > 1 ? (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-300">
                    الصور البديلة المتاحة ({artworkOptions.length}):
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {artworkOptions.map((opt) => {
                      const isSelectedArt = activeImg === opt.imageUrl;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playCardFlip();
                            onChangeArtwork(
                              card.instanceId,
                              opt.imageUrl === tpl.imageUrl ? undefined : opt.imageUrl
                            );
                          }}
                          className={`rounded-2xl border p-2.5 flex items-center gap-2.5 text-right transition-all cursor-pointer ${
                            isSelectedArt
                              ? 'border-cyan-400 bg-cyan-500/20 ring-2 ring-cyan-400/70 shadow-[0_0_16px_rgba(6,182,212,0.4)]'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/30'
                          }`}
                        >
                          <img
                            src={opt.imageUrl}
                            alt={opt.labelAr}
                            referrerPolicy="no-referrer"
                            className="w-12 h-14 rounded-xl object-cover object-top border border-white/20 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-black text-white leading-tight">
                              {opt.labelAr}
                            </div>
                            {isSelectedArt ? (
                              <span className="text-[10px] font-bold text-cyan-300 flex items-center gap-1 mt-1">
                                <Check className="w-3 h-3" />
                                <span>مفعّلة الآن</span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400 block mt-1">
                                انقر للتعيين
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-black/45 border border-white/10 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center mx-auto text-slate-400">
                    <ImageIcon className="w-6 h-6 text-slate-500" />
                  </div>
                  <div className="text-sm font-black text-amber-200">
                    لا توجد صور أخرى متاحة لهذا المصارع
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                    لا تتوفر صور بديلة لـ <strong className="text-white">{tpl.nameAr}</strong> حالياً في مجموعتك. عندما تفتح بطاقات أخرى لنفس المصارع بتيرات مختلفة (مثل Hoard أو Royal Rumble أو WrestleMania) ستتمكن من تبديل مظهره بحرية مع الحفاظ على التير والمستوى والقوة!
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('improve')}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                  >
                    العودة إلى تطوير البطاقة (Improve)
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
