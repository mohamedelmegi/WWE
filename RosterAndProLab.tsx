import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, Check, Image as ImageIcon, Sparkles, Star, Swords, Zap } from 'lucide-react';
import {
  ARROW_LABELS,
  getWrestlerArtworkOptions,
  STAT_LABELS,
  SUPPORT_CARDS,
  TIER_CONFIG,
  TIER_ORDER,
} from '../data/wrestlers';
import { PlayerCard, TierId } from '../types/game';
import {
  formatStat,
  getCardFeedXpValue,
  getCardOverall,
  getCardStats,
  getDeckTierProgress,
  getTemplate,
  getXpToNextLevel,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

interface RosterAndProLabProps {
  roster: PlayerCard[];
  deckIds: string[];
  supportIds: string[];
  ownedSupports: string[];
  xpBank: number;
  onToggleDeckCard: (instanceId: string) => void;
  onAutoBestDeck: () => void;
  onToggleSupportSlot: (supportId: string) => void;
  onTrainWithXpBank: (targetId: string, amount?: number | 'max') => void;
  onTrainWithSacrifice: (targetId: string, fodderIds: string[]) => void;
  onCombinePro: (cardIdA: string, cardIdB: string) => void;
  onChangeCardArtwork?: (instanceId: string, customImageUrl?: string) => void;
}

export const RosterAndProLab: React.FC<RosterAndProLabProps> = ({
  roster,
  deckIds,
  supportIds,
  ownedSupports,
  xpBank,
  onToggleDeckCard,
  onAutoBestDeck,
  onToggleSupportSlot,
  onTrainWithXpBank,
  onTrainWithSacrifice,
  onCombinePro,
  onChangeCardArtwork,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | TierId>('all');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(
    roster[0]?.instanceId ?? null
  );
  const [fodderIds, setFodderIds] = useState<string[]>([]);
  const [proMessage, setProMessage] = useState<string | null>(null);
  const [cardDetailTab, setCardDetailTab] = useState<'improve' | 'change_image'>('improve');

  const sortedRoster = useMemo(() => {
    return [...roster]
      .filter((c) => (tierFilter === 'all' ? true : c.tier === tierFilter))
      .sort((a, b) => getCardOverall(b) - getCardOverall(a));
  }, [roster, tierFilter]);

  const deckCards = useMemo(
    () => deckIds.map((id) => roster.find((c) => c.instanceId === id)).filter((c): c is PlayerCard => Boolean(c)),
    [deckIds, roster]
  );

  const tierProgress = useMemo(() => getDeckTierProgress(deckCards), [deckCards]);

  // Detect pairs eligible for PRO Combine (same templateId, same tier, neither is already PRO)
  const proPairs = useMemo(() => {
    const groups = new Map<string, PlayerCard[]>();
    for (const c of roster) {
      if (c.isPro) continue;
      const key = `${c.templateId}__${c.tier}`;
      const list = groups.get(key) ?? [];
      list.push(c);
      groups.set(key, list);
    }
    const pairs: Array<{ a: PlayerCard; b: PlayerCard; isPerfect: boolean }> = [];
    groups.forEach((list) => {
      if (list.length >= 2) {
        const sorted = [...list].sort((x, y) => y.level - x.level);
        const maxLvl = TIER_CONFIG[sorted[0].tier].maxLevel;
        pairs.push({
          a: sorted[0],
          b: sorted[1],
          isPerfect: sorted[0].level >= maxLvl && sorted[1].level >= maxLvl,
        });
      }
    });
    return pairs;
  }, [roster]);

  const selectedCard = roster.find((c) => c.instanceId === selectedCardId) ?? roster[0] ?? null;
  const selectedTpl = selectedCard ? getTemplate(selectedCard.templateId) : null;
  const selectedTier = selectedCard ? TIER_CONFIG[selectedCard.tier] : null;
  const selectedStats = selectedCard ? getCardStats(selectedCard) : null;

  const artworkOptions = useMemo(() => {
    if (!selectedCard) return [];
    const baseOpts = getWrestlerArtworkOptions(selectedCard.templateId);
    const seen = new Set(baseOpts.map((o) => o.imageUrl));
    const extraFromRoster = roster
      .filter((c) => c.templateId === selectedCard.templateId && c.customImageUrl && !seen.has(c.customImageUrl))
      .map((c, idx) => {
        seen.add(c.customImageUrl!);
        return {
          id: `owned_${idx}`,
          labelAr: `نسخة ${TIER_CONFIG[c.tier]?.nameEn || c.tier}`,
          imageUrl: c.customImageUrl!,
        };
      });
    return [...baseOpts, ...extraFromRoster];
  }, [roster, selectedCard]);

  const availableFodder = useMemo(() => {
    if (!selectedCard) return [];
    return roster.filter(
      (c) => c.instanceId !== selectedCard.instanceId && !deckIds.includes(c.instanceId)
    );
  }, [roster, selectedCard, deckIds]);

  const totalSacrificeXp = useMemo(
    () =>
      fodderIds.reduce((sum, id) => {
        const card = roster.find((c) => c.instanceId === id);
        return sum + (card ? getCardFeedXpValue(card) : 0);
      }, 0),
    [fodderIds, roster]
  );

  const toggleFodder = (id: string) => {
    soundEngine.playClick();
    setFodderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleFeedCards = () => {
    if (!selectedCard || fodderIds.length === 0) return;
    soundEngine.playVictory();
    onTrainWithSacrifice(selectedCard.instanceId, fodderIds);
    setFodderIds([]);
  };

  const handleProFuse = (a: PlayerCard, b: PlayerCard, isPerfect: boolean) => {
    soundEngine.playProCombine();
    onCombinePro(a.instanceId, b.instanceId);
    const tpl = getTemplate(a.templateId);
    setProMessage(
      isPerfect
        ? `تم دمج ${tpl.nameEn} (${tpl.nameAr}) إلى نسخة محترف مثالي PRO+ بحدها الأقصى!`
        : `تم دمج ${tpl.nameEn} (${tpl.nameAr}) إلى نسخة محترف PRO ★ بنجاح!`
    );
    window.setTimeout(() => setProMessage(null), 4000);
  };

  return (
    <section className="space-y-8">
      {/* Active 4-Card Exhibition Deck + Supports */}
      <div className="bg-[#121723] border border-white/10 rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-white">
              تشكيلتي النشطة للحلبة ({deckCards.length}/4)
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              اضغط على أي بطاقة بالأسفل لإضافتها أو إخراجها من التشكيلة، وحاول الموازنة بين اتجاهات الأسهم.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onAutoBestDeck();
            }}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            اختيار أقوى تشكيلة تلقائياً
          </button>
        </div>

        <div className="rounded-xl bg-[#0D121C] border border-white/10 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">مستوى التشكيلة الحالي:</span>
              <strong
                className="font-condensed text-sm tracking-wider"
                style={{ color: TIER_CONFIG[tierProgress.currentTier].textHex }}
              >
                {TIER_CONFIG[tierProgress.currentTier].nameEn}
              </strong>
              <span className="text-slate-400">({TIER_CONFIG[tierProgress.currentTier].nameAr})</span>
            </div>
            <div className="font-stats text-slate-300">
              {tierProgress.nextTier ? (
                <>
                  التير القادم:{' '}
                  <strong
                    className="font-condensed"
                    style={{ color: TIER_CONFIG[tierProgress.nextTier].textHex }}
                  >
                    {TIER_CONFIG[tierProgress.nextTier].nameEn}
                  </strong>{' '}
                  ({tierProgress.percent}%)
                </>
              ) : (
                <span className="text-rose-400 font-black">وصلت إلى أعلى تير في اللعبة: IMMORTAL!</span>
              )}
            </div>
          </div>

          <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full transition-all duration-300 rounded-full"
              style={{
                width: `${tierProgress.percent}%`,
                backgroundColor: TIER_CONFIG[tierProgress.currentTier].borderHex,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>كلما طورت بطاقاتك بالـ XP أو دمجت PRO ترتفع للتير التالي تلقائياً حتى IMMORTAL (S14).</span>
            <span className="font-stats text-amber-300">
              قوة التشكيلة: {formatStat(tierProgress.totalPower)}
              {tierProgress.nextTier ? ` / ${formatStat(tierProgress.nextThreshold)}` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap justify-center md:justify-start gap-3">
          {deckCards.map((card) => (
            <SuperCard
              key={card.instanceId}
              card={card}
              size="sm"
              selected={selectedCard?.instanceId === card.instanceId}
              onClick={() => {
                soundEngine.playClick();
                setSelectedCardId(card.instanceId);
                setFodderIds([]);
              }}
            />
          ))}
          {Array.from({ length: Math.max(0, 4 - deckCards.length) }).map((_, idx) => (
            <div
              key={idx}
              className="w-36 h-52 rounded-xl border-2 border-dashed border-white/15 flex items-center justify-center text-xs text-slate-500 text-center p-3"
            >
              خانة فارغة · اختر بطاقة من الأسفل
            </div>
          ))}
        </div>

        {/* Equipped Support Cards */}
        <div className="pt-3 border-t border-white/10">
          <div className="text-xs font-bold text-slate-300 mb-2">
            بطاقات الدعم المجهّزة ({supportIds.length}/2):
          </div>
          <div className="flex flex-wrap gap-2">
            {SUPPORT_CARDS.filter((s) => ownedSupports.includes(s.id)).map((sup) => {
              const equipped = supportIds.includes(sup.id);
              return (
                <button
                  key={sup.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onToggleSupportSlot(sup.id);
                  }}
                  title={sup.description}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
                    equipped
                      ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{sup.name}</span>
                  {equipped && <Check className="w-3.5 h-3.5 text-amber-400" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* PRO Combine Detection Banner */}
      {(proPairs.length > 0 || proMessage) && (
        <div className="bg-[#161B29] border border-amber-400/40 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
              <h2 className="text-lg font-black text-white">
                معمل الدمج الاحترافي (PRO Combine)
              </h2>
            </div>
            <span className="text-xs text-amber-200/80">
              نصيحة: ارفع كلا البطاقتين للحد الأقصى قبل الدمج للحصول على PRO+ مثالي
            </span>
          </div>

          {proMessage && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-sm font-bold">
              {proMessage}
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {proPairs.map(({ a, b, isPerfect }) => {
              const tpl = getTemplate(a.templateId);
              const tier = TIER_CONFIG[a.tier];
              return (
                <div
                  key={`${a.instanceId}_${b.instanceId}`}
                  className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-xs font-bold" style={{ color: tier.textHex }}>
                      {tier.nameEn} · {isPerfect ? 'دمج مثالي PRO+' : 'دمج محترف PRO'}
                    </div>
                    <div className="text-base font-black text-white mt-0.5">
                      {tpl.nameEn} · <span className="text-slate-300 text-sm">{tpl.nameAr}</span>
                    </div>
                    <div className="text-xs text-slate-400 font-stats mt-1">
                      Lv{a.level} + Lv{b.level} (الحد الأقصى {tier.maxLevel})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleProFuse(a, b, isPerfect)}
                    className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    ادمج إلى PRO ★
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Split: Card Roster Grid + Selected Card Inspector & Training */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Roster Grid */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black text-white">
              خزانة البطاقات ({sortedRoster.length})
            </h2>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#121723] border border-white/10 rounded-lg">
              <button
                type="button"
                onClick={() => setTierFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tierFilter === 'all'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                الكل
              </button>
              {TIER_ORDER.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTierFilter(t)}
                  className={`px-2.5 py-1.5 rounded-md font-condensed text-xs font-extrabold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tierFilter === t
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {TIER_CONFIG[t].nameEn}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 justify-items-center">
            {sortedRoster.map((card) => (
              <SuperCard
                key={card.instanceId}
                card={card}
                size="sm"
                inDeck={deckIds.includes(card.instanceId)}
                selected={selectedCard?.instanceId === card.instanceId}
                onClick={() => {
                  soundEngine.playClick();
                  setSelectedCardId(card.instanceId);
                  setFodderIds([]);
                }}
              />
            ))}
          </div>
        </div>

        {/* Selected Card Training & Deck Toggle Panel */}
        {selectedCard && selectedTpl && selectedTier && selectedStats && (
          <div className="lg:col-span-4 bg-[#121723] border border-white/10 rounded-2xl p-5 space-y-5 sticky top-20">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold" style={{ color: selectedTier.textHex }}>
                  {selectedTier.nameEn} {selectedCard.isPro ? '· محترف PRO ★' : ''}
                </div>
                <h3 className="text-xl font-black text-white mt-0.5 font-condensed tracking-wide">
                  {selectedTpl.nameEn}
                </h3>
                <div className="text-xs text-slate-400 mt-0.5">
                  {selectedTpl.nameAr} · {selectedTpl.nickname} · سهم {ARROW_LABELS[selectedTpl.arrow].ar}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onToggleDeckCard(selectedCard.instanceId);
                }}
                className={`px-3 py-2 rounded-lg text-xs font-black transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  deckIds.includes(selectedCard.instanceId)
                    ? 'bg-red-500/20 border border-red-400/50 text-red-300 hover:bg-red-500/30'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                <span>
                  {deckIds.includes(selectedCard.instanceId) ? 'إزالة من التشكيلة' : 'ضع بالتشكيلة'}
                </span>
              </button>
            </div>

            {/* Quick Action Navigation: "تطوير (Improve)" & "تعديل صورة المصارع (Change Image)" */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-black/60 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setCardDetailTab('improve');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  cardDetailTab === 'improve'
                    ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4 shrink-0" />
                <span>تطوير (Improve)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setCardDetailTab('change_image');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  cardDetailTab === 'change_image'
                    ? 'bg-cyan-500 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.4)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span>تعديل صورة المصارع</span>
                {artworkOptions.length > 1 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-stats ${
                      cardDetailTab === 'change_image'
                        ? 'bg-black/35 text-cyan-200'
                        : 'bg-cyan-500/20 text-cyan-300'
                    }`}
                  >
                    {artworkOptions.length}
                  </span>
                )}
              </button>
            </div>

            {/* TAB 1: IMPROVE (تطوير وترقية البطاقة بالـ XP والتضحية) */}
            {cardDetailTab === 'improve' && (
              <div className="space-y-4">
                {/* Level & XP Progress */}
                <div className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-bold">
                      المستوى <span className="font-stats text-amber-300">{selectedCard.level}</span> /{' '}
                      <span className="font-stats">{selectedTier.maxLevel}</span>
                    </span>
                    <span className="font-stats text-slate-400">
                      {selectedCard.level >= selectedTier.maxLevel
                        ? 'الحد الأقصى'
                        : `${selectedCard.xp} / ${getXpToNextLevel(selectedCard)} XP`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-200"
                      style={{
                        width:
                          selectedCard.level >= selectedTier.maxLevel
                            ? '100%'
                            : `${Math.min(
                                100,
                                Math.round((selectedCard.xp / getXpToNextLevel(selectedCard)) * 100)
                              )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Detailed Stats */}
                <div className="grid grid-cols-2 gap-2">
                  {(['pow', 'tgh', 'spd', 'cha'] as const).map((k) => (
                    <div
                      key={k}
                      className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 flex items-center justify-between"
                    >
                      <span className="text-xs text-slate-400">{STAT_LABELS[k].ar}</span>
                      <span className="font-stats text-sm font-black text-white">
                        {formatStat(selectedStats[k])}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Training Actions */}
                {selectedCard.level < selectedTier.maxLevel ? (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <ArrowUpCircle className="w-4 h-4 text-emerald-400" />
                        <span>تدريب ورفع المستوى (Improve)</span>
                      </span>
                      <span className="text-xs text-emerald-300 font-stats">
                        رصيد XP: {xpBank}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={xpBank < 40}
                        onClick={() => {
                          soundEngine.playVictory();
                          onTrainWithXpBank(selectedCard.instanceId, 80);
                        }}
                        className={`py-2.5 px-2 rounded-lg text-[11px] font-black transition-colors flex items-center justify-center gap-1 ${
                          xpBank >= 40
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>+80 XP</span>
                      </button>
                      <button
                        type="button"
                        disabled={xpBank < 80}
                        onClick={() => {
                          soundEngine.playVictory();
                          onTrainWithXpBank(selectedCard.instanceId, 800);
                        }}
                        className={`py-2.5 px-2 rounded-lg text-[11px] font-black transition-colors flex items-center justify-center gap-1 ${
                          xpBank >= 80
                            ? 'bg-teal-400 hover:bg-teal-300 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>+800 XP</span>
                      </button>
                      <button
                        type="button"
                        disabled={xpBank < 40}
                        onClick={() => {
                          soundEngine.playVictory();
                          onTrainWithXpBank(selectedCard.instanceId, 'max');
                        }}
                        className={`py-2.5 px-2 rounded-lg text-[11px] font-black transition-colors flex items-center justify-center gap-1 ${
                          xpBank >= 40
                            ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>ماكس سريع</span>
                      </button>
                    </div>

                    {availableFodder.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-400">
                          أو ضحِّ ببطاقات احتياطية لتغذية هذه البطاقة:
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                          {availableFodder.map((fod) => {
                            const fTpl = getTemplate(fod.templateId);
                            const fTier = TIER_CONFIG[fod.tier];
                            const checked = fodderIds.includes(fod.instanceId);
                            return (
                              <button
                                key={fod.instanceId}
                                type="button"
                                onClick={() => toggleFodder(fod.instanceId)}
                                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-amber-500/15 border-amber-400 text-white'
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
                          disabled={fodderIds.length === 0}
                          onClick={handleFeedCards}
                          className={`w-full py-2 rounded-lg text-xs font-black transition-colors ${
                            fodderIds.length > 0
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          تطبيق التدريب ({fodderIds.length} بطاقات · +{totalSacrificeXp} XP)
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 text-center font-bold">
                    وصلت هذه البطاقة إلى مستواها الأقصى!
                  </div>
                )}

                {artworkOptions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setCardDetailTab('change_image');
                    }}
                    className="w-full py-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 text-xs font-bold text-cyan-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>تتوفر {artworkOptions.length} صور بديلة لهذا المصارع — انقر لتعديل الصورة</span>
                  </button>
                )}
              </div>
            )}

            {/* TAB 2: CHANGE IMAGE (تعديل صورة المصارع) */}
            {cardDetailTab === 'change_image' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-cyan-950/20 border border-cyan-400/20 text-right space-y-1">
                  <div className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4" />
                    <span>تعديل مظهر المصارع</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    تغيير الصورة يحافظ بنسبة ١٠٠٪ على التير والمستوى والقوة الكاملة للبطاقة.
                  </p>
                </div>

                {onChangeCardArtwork && artworkOptions.length > 1 ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-slate-300">
                      الصور البديلة المتاحة ({artworkOptions.length}):
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {artworkOptions.map((opt) => {
                        const activeImg = selectedCard.customImageUrl || selectedTpl.imageUrl;
                        const isSelectedArt = activeImg === opt.imageUrl;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playCardFlip();
                              onChangeCardArtwork(
                                selectedCard.instanceId,
                                opt.imageUrl === selectedTpl.imageUrl ? undefined : opt.imageUrl
                              );
                            }}
                            className={`rounded-xl border p-2 flex items-center gap-2 text-right transition-all cursor-pointer ${
                              isSelectedArt
                                ? 'border-cyan-400 bg-cyan-500/20 ring-1 ring-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.3)]'
                                : 'border-white/10 bg-white/[0.03] hover:border-white/30'
                            }`}
                          >
                            <img
                              src={opt.imageUrl}
                              alt={opt.labelAr}
                              referrerPolicy="no-referrer"
                              className="w-10 h-12 rounded-lg object-cover object-top border border-white/20 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-black text-white leading-tight line-clamp-2">
                                {opt.labelAr}
                              </div>
                              {isSelectedArt ? (
                                <span className="text-[10px] font-bold text-cyan-300 block mt-0.5">
                                  مفعّلة الآن ✓
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 block mt-0.5">
                                  اختر الصورة
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-2xl bg-black/45 border border-white/10 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center mx-auto text-slate-400">
                      <ImageIcon className="w-6 h-6 text-slate-500" />
                    </div>
                    <div className="text-sm font-black text-amber-200">
                      لا توجد صور أخرى متاحة لهذا المصارع
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed max-w-xs mx-auto">
                      لا تتوفر صور بديلة لـ <strong className="text-white">{selectedTpl.nameAr}</strong> حالياً في مجموعتك. عندما تفتح بطاقات أخرى لنفس المصارع بتيرات مختلفة (مثل Hoard أو Royal Rumble أو WrestleMania) ستتمكن من تبديل مظهره بحرية مع الحفاظ على التير والمستوى والقوة!
                    </p>
                    <button
                      type="button"
                      onClick={() => setCardDetailTab('improve')}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                    >
                      العودة إلى تطوير البطاقة (Improve)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
