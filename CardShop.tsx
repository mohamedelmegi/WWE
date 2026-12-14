import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Coins,
  Gift,
  Repeat,
  Shield,
  Sparkles,
  Tag,
} from 'lucide-react';
import { ROYAL_RUMBLE_26_ROSTER_IDS, TIER_CONFIG, WRESTLER_TEMPLATES } from '../data/wrestlers';
import { PlayerCard, SaveState, TierId } from '../types/game';
import {
  createCard,
  getCardSellValue,
  getTemplate,
  rollTierForBoardLevel,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { ChampionshipBeltIcon } from './ChampionshipBeltIcon';
import { SuperCard } from './SuperCard';

interface PackOption {
  id: string;
  name: string;
  subtitle: string;
  currency?: 'credits' | 'graded';
  cost: number;
  cardCount: number;
  minTier: TierId;
  accentHex: string;
  showcaseSamples: Array<{
    templateId: string;
    tier: TierId;
    level: number;
    customImageUrl?: string;
  }>;
}

const PACK_OPTIONS: PackOption[] = [
  {
    id: 'starter_pack',
    name: 'حزمة سوارم الفضية',
    subtitle: '٣ بطاقات مصارعين · تضمن بطاقة SWARM أو BIO-MECHANICAL',
    cost: 160,
    cardCount: 3,
    minTier: 'swarm',
    accentHex: '#22D3EE',
    showcaseSamples: [
      { templateId: 'tiffany_stratton', tier: 'swarm', level: 8 },
      { templateId: 'eddie_guerrero', tier: 'biomech', level: 6 },
      { templateId: 'carmelo_hayes', tier: 'swarm', level: 7 },
      { templateId: 'rey_mysterio', tier: 'biomech', level: 8 },
      { templateId: 'logan_paul', tier: 'swarm', level: 6 },
    ],
  },
  {
    id: 'gold_legend_pack',
    name: 'حزمة بيهيموث الذهبية',
    subtitle: '٣ بطاقات · تضمن بطاقة BEHEMOTH أو أعلى مع فرصة FORGED',
    cost: 360,
    cardCount: 3,
    minTier: 'behemoth',
    accentHex: '#F59E0B',
    showcaseSamples: [
      { templateId: 'bianca_belair', tier: 'forged', level: 8 },
      { templateId: 'bron_breakker', tier: 'behemoth', level: 10 },
      { templateId: 'jey_uso', tier: 'behemoth', level: 9 },
      { templateId: 'seth_rollins', tier: 'forged', level: 7 },
      { templateId: 'drew_mcintyre', tier: 'behemoth', level: 10 },
    ],
  },
  {
    id: 'titan_championship_pack',
    name: 'حزمة راسلمينيا الكبرى',
    subtitle: '٤ بطاقات نخبة · تضمن بطاقة TITAN أو أعلى مع فرصة HALL OF FAME',
    cost: 580,
    cardCount: 4,
    minTier: 'titan',
    accentHex: '#EF4444',
    showcaseSamples: [
      { templateId: 'cody_rhodes', tier: 'wrestlemania', level: 10 },
      { templateId: 'rhea_ripley', tier: 'halloffame', level: 10 },
      { templateId: 'undertaker', tier: 'halloffame', level: 12 },
      { templateId: 'john_cena', tier: 'wrestlemania', level: 10 },
      { templateId: 'randy_orton', tier: 'titan', level: 12 },
    ],
  },
  {
    id: 'royal_rumble_26_pack',
    name: "حزمة ROYAL RUMBLE '26",
    subtitle: "٣ بطاقات أسطورية · تضمن بطاقة ROYAL RUMBLE '26 من نجوم الحدث (رومان رينز، سي إم بانك، بينتا، تريبل إتش، ستيفاني، إيه جاي لي)",
    cost: 750,
    cardCount: 3,
    minTier: 'royalrumble26',
    accentHex: '#22C55E',
    showcaseSamples: [
      { templateId: 'roman_reigns', tier: 'royalrumble26', level: 5 },
      { templateId: 'cm_punk', tier: 'royalrumble26', level: 5 },
      { templateId: 'penta', tier: 'royalrumble26', level: 5 },
      { templateId: 'triple_h', tier: 'royalrumble26', level: 5 },
      { templateId: 'liv_morgan', tier: 'royalrumble26', level: 5 },
      { templateId: 'dominik_mysterio', tier: 'royalrumble26', level: 5 },
    ],
  },
  {
    id: 'hoard_ultimate_pack',
    name: 'حزمة أساطير HOARD (S13)',
    subtitle: '٤ بطاقات نخبة · تضمن بطاقة HOARD (S13) من النجوم الجدد (أوبا فيمي، برونسون ريد، كودي رودز، جون سينا) مع فرصة IMMORTAL',
    currency: 'credits',
    cost: 2500,
    cardCount: 4,
    minTier: 'hoard',
    accentHex: '#F59E0B',
    showcaseSamples: [
      { templateId: 'oba_femi', tier: 'hoard', level: 10 },
      { templateId: 'bronson_reed', tier: 'hoard', level: 10 },
      {
        templateId: 'cody_rhodes',
        tier: 'hoard',
        level: 10,
        customImageUrl: '/assets/wrestlers/cody_rhodes_hoard.jpg',
      },
      {
        templateId: 'john_cena',
        tier: 'hoard',
        level: 10,
        customImageUrl: '/assets/wrestlers/john_cena_hoard.jpg',
      },
      { templateId: 'alexa_bliss', tier: 'hoard', level: 10 },
    ],
  },
];

const PackCardShowcase: React.FC<{ pack: PackOption; staggerIndex: number }> = ({
  pack,
  staggerIndex,
}) => {
  const cards = useMemo(
    () =>
      pack.showcaseSamples.map((sample, idx) => ({
        ...createCard(sample.templateId, sample.tier, sample.level, false, false, sample.customImageUrl),
        instanceId: `preview_${pack.id}_${idx}`,
      })),
    [pack.id, pack.showcaseSamples]
  );

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    let intervalId: number | null = null;
    const startDelay = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % cards.length);
      }, 2200);
    }, staggerIndex * 450);

    return () => {
      window.clearTimeout(startDelay);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [cards.length, staggerIndex]);

  const activeCard = cards[activeIndex];
  const activeTpl = getTemplate(activeCard.templateId);

  return (
    <div
      className="relative rounded-xl border border-white/10 bg-[#0A0E17] p-3 flex flex-col items-center gap-2.5 overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 35%, ${pack.accentHex}26, rgba(10,14,23,0.96) 72%)`,
      }}
    >
      <div className="w-full flex items-center justify-between text-[10px] font-black">
        <span className="font-condensed tracking-wider" style={{ color: pack.accentHex }}>
          معاينة عشوائية متحركة
        </span>
        <span className="font-stats text-slate-400">
          {activeIndex + 1}/{cards.length}
        </span>
      </div>

      {/* Animated Rotating SuperCard */}
      <div className="relative h-[182px] w-full flex items-center justify-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCard.instanceId}
            initial={{ opacity: 0, x: 26, scale: 0.88, rotateY: -18 }}
            animate={{ opacity: 1, x: 0, scale: 1, rotateY: 0 }}
            exit={{ opacity: 0, x: -26, scale: 0.88, rotateY: 18 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="origin-center"
          >
            <div className="scale-[0.76] origin-center -my-7">
              <SuperCard card={activeCard} size="sm" />
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Mini Upcoming Wrestlers Thumbnail Strip */}
      <div className="flex items-center justify-center gap-1.5 w-full pt-1">
        {cards.map((c, idx) => {
          const tpl = getTemplate(c.templateId);
          const isCurrent = idx === activeIndex;
          return (
            <button
              key={c.instanceId}
              type="button"
              onClick={() => setActiveIndex(idx)}
              title={tpl.nameEn}
              className={`w-7 h-9 rounded-md overflow-hidden border transition-transform cursor-pointer ${
                isCurrent
                  ? 'border-amber-400 scale-110 shadow-[0_0_10px_rgba(250,204,21,0.55)]'
                  : 'border-white/15 opacity-55 hover:opacity-90'
              }`}
            >
              <img
                src={c.customImageUrl || tpl.imageUrl}
                alt={tpl.nameEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
              />
            </button>
          );
        })}
      </div>

      <div className="text-[11px] font-bold text-slate-200 truncate max-w-full">
        {activeTpl.nameAr} · {(TIER_CONFIG[activeCard.tier] || TIER_CONFIG.swarm).nameEn}
      </div>
    </div>
  );
};

interface ContractDef {
  id: string;
  title: string;
  desc: string;
  rewardCredits: number;
  rewardTitleTickets?: number;
  target: number;
  getProgress: (save: SaveState) => number;
}

const RING_CONTRACTS: ContractDef[] = [
  {
    id: 'play_2',
    title: 'إحماء الحلبة',
    desc: 'العب مباراتين في أي وضع لعب',
    rewardCredits: 180,
    target: 2,
    getProgress: (s) => s.matchesPlayed,
  },
  {
    id: 'win_3',
    title: 'صياد الانتصارات',
    desc: 'حقق ٣ انتصارات في الحلبة أو Road to Glory',
    rewardCredits: 250,
    rewardTitleTickets: 1,
    target: 3,
    getProgress: (s) => s.wins,
  },
  {
    id: 'rtg_15',
    title: 'نجم الطريق إلى المجد',
    desc: 'اجمع ١٥ نقطة في إيفنت Road to Glory',
    rewardCredits: 320,
    rewardTitleTickets: 1,
    target: 15,
    getProgress: (s) => s.rtg.totalPointsEarned,
  },
  {
    id: 'pro_1',
    title: 'مهندس الدمج',
    desc: 'ادمج بطاقة PRO واحدة في معمل التطوير',
    rewardCredits: 400,
    target: 1,
    getProgress: (s) => s.proCombinesCount,
  },
  {
    id: 'streak_3',
    title: 'سلسلة الهيمنة',
    desc: 'حقق ٣ انتصارات متتالية بدون خسارة',
    rewardCredits: 350,
    rewardTitleTickets: 1,
    target: 3,
    getProgress: (s) => s.bestStreak,
  },
  {
    id: 'roster_20',
    title: 'قائمة الأساطير',
    desc: 'امتلك ٢٠ بطاقة في قائمة المصارعين',
    rewardCredits: 450,
    target: 20,
    getProgress: (s) => s.roster.length,
  },
];

interface CardShopProps {
  save: SaveState;
  onBuyPack: (cost: number, newCards: PlayerCard[]) => void;
  onBuyGradedPack?: (costGraded: number, newCards: PlayerCard[]) => void;
  onClaimMitbCashIn: (creditsAmount: number, titleTickets: number) => void;
  onClaimContract: (contractId: string, creditsAmount: number, titleTickets: number) => void;
  onClaimRepeatableWins: () => void;
  onSellCardForCredits: (instanceId: string, sellValue: number) => void;
}

type ShopView = 'packs' | 'earn' | 'sell';

export const CardShop: React.FC<CardShopProps> = ({
  save,
  onBuyPack,
  onBuyGradedPack,
  onClaimMitbCashIn,
  onClaimContract,
  onClaimRepeatableWins,
  onSellCardForCredits,
}) => {
  const [view, setView] = useState<ShopView>('packs');
  const [openedCards, setOpenedCards] = useState<PlayerCard[] | null>(null);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [mitbNotice, setMitbNotice] = useState<{ credits: number; tickets: number } | null>(null);

  const matchesSinceMitb = save.matchesPlayed - save.mitbLastClaimMatch;
  const mitbReady = matchesSinceMitb >= 3;
  const matchesNeededForMitb = Math.max(0, 3 - matchesSinceMitb);

  const winsTowardRepeatable = save.wins - save.repeatableWinsClaimedAt;
  const repeatableReady = winsTowardRepeatable >= 3;

  const claimableContractsCount = useMemo(
    () =>
      RING_CONTRACTS.filter(
        (c) => !save.claimedContracts.includes(c.id) && c.getProgress(save) >= c.target
      ).length,
    [save]
  );

  const totalEarnBadge =
    (mitbReady ? 1 : 0) + (repeatableReady ? 1 : 0) + claimableContractsCount;

  const sellableCards = useMemo(
    () =>
      save.roster
        .filter((c) => !save.deckIds.includes(c.instanceId))
        .sort((a, b) => getCardSellValue(a) - getCardSellValue(b)),
    [save.roster, save.deckIds]
  );

  const handleOpenPack = (pack: PackOption) => {
    const isGraded = pack.currency === 'graded';
    const currentGraded = save.graded ?? 0;
    if (isGraded) {
      if (currentGraded < pack.cost) return;
    } else if (save.credits < pack.cost) {
      return;
    }
    soundEngine.playProCombine();

    const hoardFeaturePool = [
      'oba_femi',
      'bronson_reed',
      'cody_rhodes',
      'john_cena',
      'alexa_bliss',
      'roman_reigns',
    ];
    const cards: PlayerCard[] = [];
    for (let i = 0; i < pack.cardCount; i++) {
      let tpl = WRESTLER_TEMPLATES[Math.floor(Math.random() * WRESTLER_TEMPLATES.length)];
      if (pack.id === 'royal_rumble_26_pack' && i === 0) {
        const rrStars = WRESTLER_TEMPLATES.filter((w) =>
          ROYAL_RUMBLE_26_ROSTER_IDS.includes(w.id)
        );
        if (rrStars.length > 0) {
          tpl = rrStars[Math.floor(Math.random() * rrStars.length)];
        }
      } else if (pack.id === 'hoard_ultimate_pack' && i === 0) {
        const featuredId = hoardFeaturePool[Math.floor(Math.random() * hoardFeaturePool.length)];
        tpl = getTemplate(featuredId);
      }

      let tier: TierId;
      if (isGraded) {
        if (i === 0) {
          tier = Math.random() < 0.35 ? 'immortal' : 'hoard';
        } else {
          const r = Math.random();
          tier = r < 0.2 ? 'immortal' : r < 0.6 ? 'hoard' : 'royalrumble26';
        }
      } else if (pack.id === 'hoard_ultimate_pack') {
        if (i === 0) {
          tier = Math.random() < 0.2 ? 'immortal' : 'hoard';
        } else {
          const r = Math.random();
          tier = r < 0.08 ? 'immortal' : r < 0.35 ? 'hoard' : r < 0.68 ? 'royalrumble26' : 'halloffame';
        }
      } else {
        tier =
          i === 0
            ? pack.id === 'royal_rumble_26_pack'
              ? 'royalrumble26'
              : rollTierForBoardLevel(save.draftBoardLevel + 2, pack.minTier)
            : rollTierForBoardLevel(
                save.draftBoardLevel + 2,
                pack.id === 'royal_rumble_26_pack'
                  ? 'titan'
                  : pack.id === 'titan_championship_pack'
                    ? 'behemoth'
                    : 'swarm'
              );
      }

      let customImageUrl: string | undefined;
      if (tier === 'hoard' || tier === 'immortal') {
        if (tpl.id === 'cody_rhodes') {
          customImageUrl = '/assets/wrestlers/cody_rhodes_hoard.jpg';
        } else if (tpl.id === 'john_cena') {
          customImageUrl = '/assets/wrestlers/john_cena_hoard.jpg';
        }
      }

      cards.push(
        createCard(
          tpl.id,
          tier,
          pack.id === 'hoard_ultimate_pack' || isGraded
            ? 10
            : pack.id === 'royal_rumble_26_pack' && i === 0
              ? 5
              : 0,
          false,
          false,
          customImageUrl
        )
      );
    }

    if (isGraded && onBuyGradedPack) {
      onBuyGradedPack(pack.cost, cards);
    } else if (!isGraded) {
      onBuyPack(pack.cost, cards);
    }
    setOpenedCards(cards);
    setFlippedIndices([]);
  };

  const handleCashInMitb = () => {
    if (!mitbReady) return;
    soundEngine.playVictory();
    const rolledCredits = 160 + Math.floor(Math.random() * 165); // 160..324 credits
    const bonusTicket = save.mitbLastClaimMatch < 0 || Math.random() < 0.7 ? 2 : 1;
    onClaimMitbCashIn(rolledCredits, bonusTicket);
    setMitbNotice({ credits: rolledCredits, tickets: bonusTicket });
  };

  const revealIndex = (idx: number) => {
    if (flippedIndices.includes(idx)) return;
    soundEngine.playCardFlip();
    setFlippedIndices((prev) => [...prev, idx]);
  };

  const revealAll = () => {
    if (!openedCards) return;
    soundEngine.playVictory();
    setFlippedIndices(openedCards.map((_, i) => i));
  };

  return (
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h1 className="text-2xl font-black text-white">متجر الحزم وبنك الكريديت</h1>
          <p className="text-xs text-slate-400 mt-1">
            اجمع الكريديت من حقيبة Money in the Bank وعقود الحلبة أو بيع البطاقات الفائضة وافتح حزم الأساطير.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#141926] border border-amber-400/30">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-slate-300">الكريديت:</span>
            <span className="font-stats text-base font-black text-amber-300">{save.credits}</span>
          </div>
          <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111D29] border border-cyan-400/35">
            <Award className="w-4 h-4 text-cyan-300" />
            <span className="text-xs text-slate-300">الجريدد:</span>
            <span className="font-stats text-base font-black text-cyan-300">{save.graded ?? 0}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg bg-[#121723] border border-white/10 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setView('packs');
              }}
              className={`px-3.5 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                view === 'packs' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              فتح الحزم
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setView('earn');
              }}
              className={`px-3.5 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                view === 'earn' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              <span>كسب الكريديت</span>
              {totalEarnBadge > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white font-stats text-[10px]">
                  {totalEarnBadge}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setView('sell');
              }}
              className={`px-3.5 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                view === 'sell' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              بيع الفائض ({sellableCards.length})
            </button>
          </div>
        </div>
      </div>

      {/* Quick Credit Callout Banner when in Packs view */}
      {view === 'packs' && totalEarnBadge > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-950/35 border border-emerald-500/40 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-200 font-bold">
            <Gift className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              لديك <strong className="font-stats text-white">{totalEarnBadge}</strong> مكافأة كريديت جاهزة للاستلام الآن لفتح حزم جديدة!
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setView('earn');
            }}
            className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            استلام الكريديت
          </button>
        </div>
      )}

      {/* ==================== PACKS VIEW ==================== */}
      {view === 'packs' && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PACK_OPTIONS.map((pack, packIdx) => {
              const isGraded = pack.currency === 'graded';
              const balance = isGraded ? (save.graded ?? 0) : save.credits;
              const canAfford = balance >= pack.cost && (!isGraded || Boolean(onBuyGradedPack));
              return (
                <div
                  key={pack.id}
                  className={`rounded-2xl bg-[#121723] border p-4 flex flex-col justify-between gap-4 transition-colors ${
                    isGraded
                      ? 'border-cyan-400/40 hover:border-cyan-300/75 shadow-[0_10px_28px_rgba(6,182,212,0.14)]'
                      : 'border-white/10 hover:border-amber-400/40'
                  }`}
                >
                  <div className="space-y-3">
                    <PackCardShowcase pack={pack} staggerIndex={packIdx} />
                    <div>
                      <div
                        className="font-condensed text-xs font-extrabold tracking-wider"
                        style={{ color: pack.accentHex }}
                      >
                        GUARANTEED {TIER_CONFIG[pack.minTier].nameEn}+
                      </div>
                      <h2 className="text-xl font-black text-white mt-0.5">{pack.name}</h2>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{pack.subtitle}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => handleOpenPack(pack)}
                      className={`w-full py-3 rounded-lg font-black text-sm transition-colors flex items-center justify-center gap-2 ${
                        canAfford
                          ? isGraded
                            ? 'bg-gradient-to-r from-cyan-400 to-teal-300 hover:brightness-105 text-slate-950 cursor-pointer'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isGraded ? <Award className="w-4 h-4" /> : <Coins className="w-4 h-4" />}
                      <span>
                        فتح الحزمة · <span className="font-stats">{pack.cost}</span>{' '}
                        {isGraded ? 'جريدد' : 'كريديت'}
                      </span>
                    </button>
                    {!canAfford && (
                      isGraded ? (
                        <div className="w-full py-1.5 text-[11px] font-bold text-cyan-300/90 text-center">
                          تحتاج {pack.cost - balance} جريدد إضافي من تصنيف رويال رامبل الأسبوعي
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setView('earn');
                          }}
                          className="w-full py-1.5 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                        >
                          تحتاج {pack.cost - balance} رصيد إضافي · اضغط لكسب الكريديت
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {openedCards && (
            <div className="rounded-2xl bg-[#141A29] border border-amber-400/45 p-6 space-y-5 text-center shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-amber-300 font-black text-lg">
                  <Sparkles className="w-5 h-5" />
                  <span>
                    اضغط على كل بطاقة لكشف المصارع ({flippedIndices.length}/{openedCards.length})
                  </span>
                </div>
                {flippedIndices.length < openedCards.length && (
                  <button
                    type="button"
                    onClick={revealAll}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    كشف جميع البطاقات
                  </button>
                )}
              </div>

              <div className="flex flex-wrap justify-center gap-4">
                {openedCards.map((c, idx) => {
                  const isFlipped = flippedIndices.includes(idx);
                  const tier = TIER_CONFIG[c.tier] || TIER_CONFIG.swarm;
                  return (
                    <motion.div
                      key={c.instanceId}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: idx * 0.08 }}
                    >
                      {isFlipped ? (
                        <motion.div
                          initial={{ rotateY: 90, scale: 0.92 }}
                          animate={{ rotateY: 0, scale: 1 }}
                          transition={{ duration: 0.25 }}
                        >
                          <SuperCard card={c} size="md" />
                        </motion.div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => revealIndex(idx)}
                          className="w-48 h-[284px] rounded-2xl border-2 bg-gradient-to-br from-slate-800 via-slate-950 to-black flex flex-col items-center justify-center gap-2 cursor-pointer hover:-translate-y-1.5 transition-transform shadow-2xl"
                          style={{
                            borderColor: tier.borderHex,
                            boxShadow: `0 0 26px -4px ${tier.borderHex}88`,
                          }}
                        >
                          <Shield className="w-12 h-12" style={{ color: tier.borderHex }} />
                          <span
                            className="font-condensed text-sm font-black tracking-widest"
                            style={{ color: tier.textHex }}
                          >
                            {tier.nameEn}
                          </span>
                          <span className="text-xs text-slate-300 font-bold">اضغط للكشف</span>
                        </button>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================== EARN CREDITS VIEW ==================== */}
      {view === 'earn' && (
        <div className="space-y-6">
          {/* Top Row: Money in the Bank Cash-In + Repeatable Bounty */}
          <div className="grid md:grid-cols-2 gap-5">
            {/* Money in the Bank Briefcase */}
            <div className="rounded-2xl bg-gradient-to-br from-[#161E2E] to-[#101521] border border-emerald-500/35 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
                    <Briefcase className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-condensed text-xs font-extrabold text-emerald-400 tracking-wider">
                      MONEY IN THE BANK CASH-IN
                    </div>
                    <h2 className="text-lg font-black text-white">حقيبة الرصيد السريع</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      تمنحك ١٦٠ إلى ٣٢٥ رصيد + فرصة تذكرة تيتل ماتش مجانية كل ٣ مباريات.
                    </p>
                  </div>
                </div>
              </div>

              {mitbNotice && (
                <div className="rounded-lg bg-emerald-500/15 border border-emerald-400/40 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-between">
                  <span>تم صرف الحقيبة بنجاح!</span>
                  <span className="font-stats text-amber-300">
                    +{mitbNotice.credits} رصيد
                    {mitbNotice.tickets > 0 ? ` · +${mitbNotice.tickets} تذكرة تيتل ماتش` : ''}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-400 font-bold">
                  {mitbReady
                    ? 'الحقيبة مشحونة وجاهزة للصرف!'
                    : `متبقي ${matchesNeededForMitb} مباراة لإعادة الشحن`}
                </span>
                <button
                  type="button"
                  disabled={!mitbReady}
                  onClick={handleCashInMitb}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                    mitbReady
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <Coins className="w-4 h-4" />
                  <span>{mitbReady ? 'اصرف الحقيبة الآن' : 'قيد الشحن'}</span>
                </button>
              </div>
            </div>

            {/* Repeatable 3-Wins Bounty */}
            <div className="rounded-2xl bg-gradient-to-br from-[#1C1826] to-[#101521] border border-amber-500/35 p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400 shrink-0">
                  <Repeat className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-condensed text-xs font-extrabold text-amber-400 tracking-wider">
                    REPEATABLE BOUNTY
                  </div>
                  <h2 className="text-lg font-black text-white">مكافأة الانتصارات المستمرة</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    مع كل ٣ انتصارات في أي وضع، احصل على +٢٢٠ رصيد وتذكرتي تيتل ماتش مجانيتين بلا حدود.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">التقدم الحالي</span>
                  <span className="font-stats font-black text-amber-300">
                    {Math.min(3, winsTowardRepeatable)} / 3 انتصارات
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${Math.min(100, (winsTowardRepeatable / 3) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-amber-200 font-bold flex items-center gap-1.5">
                  <ChampionshipBeltIcon className="w-6 h-3.5" />
                  <span>+220 رصيد · +2 تذكرة حزام</span>
                </span>
                <button
                  type="button"
                  disabled={!repeatableReady}
                  onClick={() => {
                    soundEngine.playVictory();
                    onClaimRepeatableWins();
                  }}
                  className={`px-5 py-2.5 rounded-xl font-black text-xs transition-colors whitespace-nowrap shrink-0 ${
                    repeatableReady
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {repeatableReady ? 'استلام +220 رصيد' : 'أكمل ٣ انتصارات'}
                </button>
              </div>
            </div>
          </div>

          {/* Ring Contracts Grid */}
          <div className="space-y-3">
            <h2 className="text-lg font-black text-white">عقود الحلبة ومهام الكريديت</h2>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {RING_CONTRACTS.map((c) => {
                const claimed = save.claimedContracts.includes(c.id);
                const progress = Math.min(c.target, c.getProgress(save));
                const ready = !claimed && progress >= c.target;
                const pct = Math.round((progress / c.target) * 100);

                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      claimed
                        ? 'bg-[#0E131D] border-white/5 opacity-60'
                        : ready
                          ? 'bg-emerald-950/25 border-emerald-400/50'
                          : 'bg-[#121723] border-white/10'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-white">{c.title}</h3>
                        <span className="font-stats text-xs font-black text-amber-300">
                          +{c.rewardCredits} رصيد
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{c.desc}</p>
                      {c.rewardTitleTickets && (
                        <div className="text-[11px] text-amber-300 font-bold flex items-center gap-1">
                          <ChampionshipBeltIcon className="w-5 h-3" />
                          <span>+{c.rewardTitleTickets} تذكرة تيتل ماتش</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-stats">
                        <span>التقدم</span>
                        <span>
                          {progress} / {c.target}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            claimed || ready ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {claimed ? (
                        <div className="text-xs font-bold text-emerald-400 flex items-center gap-1 pt-1">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>تم الاستلام</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => {
                            soundEngine.playVictory();
                            onClaimContract(c.id, c.rewardCredits, c.rewardTitleTickets ?? 0);
                          }}
                          className={`w-full py-2 rounded-lg font-black text-xs transition-colors ${
                            ready
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {ready ? `استلام +${c.rewardCredits} رصيد` : 'قيد التنفيذ'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== QUICK SELL EXCESS CARDS VIEW ==================== */}
      {view === 'sell' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#121723] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white">بيع البطاقات الفائضة مقابل كريديت</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                حوّل البطاقات غير المستخدمة في تشكيلتك النشطة إلى رصيد فوري لفتح حزم أقوى. (بطاقات التشكيلة النشطة محمية ولا تظهر هنا)
              </p>
            </div>
            <span className="text-xs font-stats text-amber-300 font-bold">
              بطاقات متاحة للبيع: {sellableCards.length}
            </span>
          </div>

          {sellableCards.length === 0 ? (
            <div className="rounded-2xl bg-[#121723] border border-white/10 p-10 text-center text-sm text-slate-400">
              لا توجد بطاقات فائضة خارج تشكيلتك حالياً. العب في الحلبة أو لوحة السحب لكسب بطاقات إضافية.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {sellableCards.map((card) => {
                const tpl = getTemplate(card.templateId);
                const tier = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
                const sellVal = getCardSellValue(card);

                return (
                  <div
                    key={card.instanceId}
                    className="rounded-xl bg-[#121723] border border-white/10 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={card.customImageUrl || tpl.imageUrl}
                        alt={tpl.nameEn}
                        referrerPolicy="no-referrer"
                        className="w-11 h-14 rounded-lg object-cover object-top border border-white/15 shrink-0"
                      />
                      <div className="min-w-0">
                        <div
                          className="font-condensed text-[10px] font-extrabold truncate"
                          style={{ color: tier.textHex }}
                        >
                          {tier.nameEn}
                          {card.isPro ? ' PRO' : ''}
                        </div>
                        <div className="text-xs font-black text-white truncate">{tpl.nameEn}</div>
                        <div className="text-[10px] text-slate-400 font-stats">
                          LVL {card.level}/{tier.maxLevel}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSellCardForCredits(card.instanceId, sellVal);
                      }}
                      className="px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-400/40 font-black text-xs transition-colors cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span className="font-stats">+{sellVal}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
