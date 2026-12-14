import {
  Award,
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  LogIn,
  MessageCircle,
  Pencil,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { UCL_REWARD_COST, UCL_STADIUM_BACKDROP_URL } from '../data/uclEvent';
import { ARENA_BACKDROP_URL, TIER_CONFIG } from '../data/wrestlers';
import { MITB_REWARD_COST } from '../data/mitbEvent';
import { PlayerCard, SaveState, TierId } from '../types/game';
import { formatStat, getCardOverall, getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { BriefcaseIcon } from './BriefcaseIcon';
import { FloatingMitbCash, SteelLadderGraphic } from './MitbArenaStage';

export type MenuTargetTab =
  | 'home'
  | 'arena'
  | 'rumble'
  | 'ucl'
  | 'mitb'
  | 'rtg'
  | 'tbg'
  | 'teams'
  | 'friends'
  | 'draft'
  | 'roster'
  | 'shop';

interface SuperCardMainMenuProps {
  save: SaveState;
  playerDeck: PlayerCard[];
  deckTier: TierId;
  authUserEmail?: string | null;
  authLoading?: boolean;
  onGoogleSignIn?: () => void;
  onOpenGlobalChat?: () => void;
  globalChatCount?: number;
  onNavigate: (tab: MenuTargetTab) => void;
  onOpenProfileModal: () => void;
  onToggleSound: () => void;
}

export const SuperCardMainMenu: React.FC<SuperCardMainMenuProps> = ({
  save,
  playerDeck,
  deckTier,
  authUserEmail,
  authLoading = false,
  onGoogleSignIn,
  onOpenGlobalChat,
  globalChatCount = 0,
  onNavigate,
  onOpenProfileModal,
  onToggleSound,
}) => {
  const tierCfg = TIER_CONFIG[deckTier] || TIER_CONFIG.swarm;
  const avatarTpl = save.avatarTemplateId ? getTemplate(save.avatarTemplateId) : null;

  const deckAvgOvr =
    playerDeck.length > 0
      ? Math.round(playerDeck.reduce((sum, c) => sum + getCardOverall(c), 0) / playerDeck.length)
      : 0;

  // Verified local portraits from our wrestler roster
  const romanTpl = getTemplate('roman_reigns');
  const punkTpl = getTemplate('cm_punk');
  const codyTpl = getTemplate('cody_rhodes');
  const sethTpl = getTemplate('seth_rollins');
  const hhhTpl = getTemplate('triple_h');
  const rheaTpl = getTemplate('rhea_ripley');
  const brockTpl = getTemplate('brock_lesnar');
  const domTpl = getTemplate('dominik_mysterio');
  const livTpl = getTemplate('liv_morgan');

  const customTeam = save.customTeam;
  const customTeamEmblem = customTeam?.emblemTemplateId
    ? getTemplate(customTeam.emblemTemplateId)
    : romanTpl;
  const customTeamLevel = customTeam?.level || 1;
  const customTeamName = customTeam?.teamName || 'تيم الأبطال';

  const go = (tab: MenuTargetTab) => {
    soundEngine.playClick();
    onNavigate(tab);
  };

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-400/25 bg-[#06090F] shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
      {/* Arena Stadium Ambient Backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={ARENA_BACKDROP_URL}
          alt="خلفية الحلبة"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_0%,rgba(245,158,11,0.16),transparent_65%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070B12]/90 via-[#070B14]/88 to-[#05070B]/98" />
      </div>

      <div className="relative z-10 p-3 sm:p-5 space-y-4">
        {/* ==================== 1. WWE SUPERCARD TOP PROFILE STRIP ==================== */}
        <div className="rounded-xl border border-slate-400/30 bg-gradient-to-r from-[#171E2B] via-[#0F141F] to-[#171E2B] p-3 sm:px-4 flex flex-wrap items-center justify-between gap-3 shadow-inner">
          {/* Player Banner Identity */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenProfileModal();
            }}
            className="flex items-center gap-3 text-right group cursor-pointer"
            title="تعديل الاسم وصورة الملف الشخصي"
          >
            <div className="relative w-20 sm:w-24 h-12 rounded-lg overflow-hidden border-2 border-amber-400/75 bg-slate-900 shrink-0 shadow-[0_0_16px_rgba(245,158,11,0.28)]">
              {avatarTpl ? (
                <img
                  src={avatarTpl.imageUrl}
                  alt={avatarTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-150"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-800">
                  <User className="w-6 h-6 text-amber-400" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-1 bg-amber-400" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-black text-white group-hover:text-amber-300 transition-colors truncate">
                  {save.playerName}
                </span>
                <Pencil className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-300 shrink-0" />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-300 mt-0.5">
                <span
                  className="font-condensed tracking-wider font-black"
                  style={{ color: tierCfg.textHex }}
                >
                  ★ {tierCfg.nameEn}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-stats text-slate-200">
                  الانتصارات: {formatStat(save.wins)}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-stats text-amber-300">
                  OVR {formatStat(deckAvgOvr)}
                </span>
              </div>
            </div>
          </button>

          {/* Compact Resource Telemetry Strip (Zero-Pill Unboxed Text) */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            <div className="text-right">
              <div className="text-[10px] text-slate-400">الكريديت</div>
              <div className="font-stats font-black text-amber-300">{formatStat(save.credits)}</div>
            </div>
            <span aria-hidden="true" className="text-slate-700">|</span>
            <div className="text-right">
              <div className="text-[10px] text-slate-400">الجريدد</div>
              <div className="font-stats font-black text-cyan-300">{formatStat(save.graded ?? 0)}</div>
            </div>
            <span aria-hidden="true" className="text-slate-700">|</span>
            <div className="text-right">
              <div className="text-[10px] text-slate-400">السحبات</div>
              <div className="font-stats font-black text-sky-300">{save.draftPicks}</div>
            </div>
            <span aria-hidden="true" className="text-slate-700">|</span>
            <div className="text-right">
              <div className="text-[10px] text-slate-400">عقود الحقيبة</div>
              <div className="font-stats font-black text-emerald-300">
                {save.mitb.coins}/{MITB_REWARD_COST}
              </div>
            </div>
            <span aria-hidden="true" className="text-slate-700">|</span>
            <div className="text-right">
              <div className="text-[10px] text-slate-400">التشامبيونز</div>
              <div className="font-stats font-black text-indigo-300">
                {save.ucl.points}/{UCL_REWARD_COST}
              </div>
            </div>

            {onGoogleSignIn && (
              authUserEmail ? (
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold"
                  title={authUserEmail}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="max-w-[140px] truncate">{authUserEmail}</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    soundEngine.playClick();
                    onGoogleSignIn();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{authLoading ? 'جاري الربط...' : 'ربط Gmail لحفظ البيانات'}</span>
                </button>
              )
            )}

            {onOpenGlobalChat && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOpenGlobalChat();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 text-indigo-200 text-[11px] font-black cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5 text-cyan-300" />
                <span>الشات العام</span>
                <span className="font-stats px-1.5 py-0.2 rounded bg-black/50 text-cyan-300">
                  {globalChatCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onToggleSound();
              }}
              className="p-2 rounded-lg border border-white/15 bg-black/50 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              title={save.soundEnabled ? 'كتم الصوت' : 'تفعيل الصوت'}
            >
              {save.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-amber-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>
          </div>
        </div>

        {/* ==================== 2. ROW 1: CUSTOM TEAMS (6 COLS) + TEAM BATTLEGROUND (6 COLS) ==================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Custom Team Hub Tile */}
          <button
            type="button"
            onClick={() => go('teams')}
            className="lg:col-span-6 relative h-44 rounded-xl overflow-hidden border-2 border-emerald-400/65 bg-gradient-to-r from-[#12241D] via-[#0E1622] to-[#070A11] text-right p-4 sm:p-5 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_12px_30px_rgba(16,185,129,0.2)]"
          >
            {/* Wrestler Emblem Thumbnail Ambient */}
            <div className="absolute inset-y-0 left-0 w-1/2 pointer-events-none overflow-hidden flex items-end justify-start opacity-85">
              <img
                src={customTeamEmblem.imageUrl}
                alt={customTeamEmblem.nameAr}
                referrerPolicy="no-referrer"
                className="h-full w-2/3 object-cover object-top group-hover:scale-105 transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#0E1622]/80 to-[#0E1622]" />
            </div>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-400 font-condensed text-xs font-black tracking-widest">
                <Shield className="w-4 h-4" />
                <span>CUSTOM CREW · قسم التيمات</span>
              </div>
              <div className="flex items-center gap-1.5 bg-black/80 border border-emerald-400/50 px-2.5 py-1 rounded text-[11px] font-black text-amber-300">
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span>المستوى {customTeamLevel}</span>
              </div>
            </div>

            <div className="relative z-10 max-w-sm space-y-1">
              <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-emerald-300 transition-colors">
                {customTeamName}
              </h2>
              <p className="text-xs text-slate-300">
                صورة المصارع المصغرة · مستويات التيم تتطور بإضافة الكروت · تشكيلة ٢ أولاد + ١ بنت
              </p>
            </div>
          </button>

          {/* Team Battleground Hero Banner (Matches Team Ring Domination tile in video) */}
          <button
            type="button"
            onClick={() => go('tbg')}
            className="lg:col-span-6 relative h-44 rounded-xl overflow-hidden border-2 border-red-500/65 bg-gradient-to-r from-[#280A10] via-[#131520] to-[#0A0D14] text-right p-4 sm:p-5 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_12px_30px_rgba(239,68,68,0.18)]"
          >
            {/* Wrestler Dual Showcase Background */}
            <div className="absolute inset-y-0 left-0 w-1/2 pointer-events-none overflow-hidden flex items-end justify-start opacity-90">
              <img
                src={romanTpl.imageUrl}
                alt={romanTpl.nameAr}
                referrerPolicy="no-referrer"
                className="h-full w-1/2 object-cover object-top group-hover:scale-105 transition-transform duration-200"
              />
              <img
                src={punkTpl.imageUrl}
                alt={punkTpl.nameAr}
                referrerPolicy="no-referrer"
                className="h-full w-1/2 object-cover object-top -ml-4 group-hover:scale-105 transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#131520]/70 to-[#131520]" />
            </div>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-400 font-condensed text-xs font-black tracking-widest">
                <Users className="w-4 h-4" />
                <span>ONLINE TEAM EVENT · 10 VS 10</span>
              </div>
              <div className="flex items-center gap-1.5 bg-black/80 border border-red-500/45 px-2.5 py-1 rounded text-[11px] font-black text-red-300">
                <Zap className="w-3.5 h-3.5 text-red-400" />
                <span className="font-stats">{save.tbgCharges} جارج حمراء</span>
              </div>
            </div>

            <div className="relative z-10 max-w-sm space-y-1">
              <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-red-300 transition-colors">
                تيم باتل جراوند أونلاين
              </h2>
              <p className="text-xs text-slate-300">
                سيرفر التيمات المباشر، شات الفريق، وشحن الكروت العشوائية بالجارج الحمراء قبل الهجوم في الحلبة!
              </p>
            </div>
          </button>
        </div>

        {/* ==================== 3. ROW 2: SIDE-BY-SIDE ARENA MODES (LIKE VIDEO 0:16) ==================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
          {/* Left Stack (5 cols): WILD / EXHIBITION + CHAMPIONS LEAGUE */}
          <div className="lg:col-span-5 flex flex-col gap-3.5">
            {/* WILD / Exhibition Arena */}
            <button
              type="button"
              onClick={() => go('arena')}
              className="relative flex-1 min-h-[144px] rounded-xl overflow-hidden border-2 border-amber-400/65 bg-gradient-to-br from-[#1B2234] via-[#111726] to-[#0A0E17] text-right p-4 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
            >
              <div className="absolute inset-y-0 left-0 w-40 pointer-events-none overflow-hidden">
                <img
                  src={codyTpl.imageUrl}
                  alt={codyTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top opacity-85 group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#111726]" />
              </div>

              <div className="relative z-10 flex items-center justify-between">
                <span className="font-condensed text-xs font-black tracking-widest text-amber-400">
                  WILD · EXHIBITION ARENA
                </span>
                <span className="font-stats text-xs font-black text-emerald-300">
                  سلسلة {save.streak}
                </span>
              </div>

              <div className="relative z-10 max-w-[70%] space-y-1">
                <h3 className="text-2xl font-black text-white group-hover:text-amber-300 transition-colors">
                  حلبة العرض السريعة
                </h3>
                <p className="text-[11px] text-slate-300">
                  ٤ جولات مثيرة · بونص ١٠ سحبات كل ٣ انتصارات ({save.winMilestoneStreak}/3)
                </p>
              </div>
            </button>

            {/* Champions League Penalty Shootout */}
            <button
              type="button"
              onClick={() => go('ucl')}
              className="relative flex-1 min-h-[144px] rounded-xl overflow-hidden border-2 border-sky-400/65 bg-[#081224] text-right p-4 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_10px_28px_rgba(56,189,248,0.16)]"
            >
              <img
                src={UCL_STADIUM_BACKDROP_URL}
                alt="ملعب التشامبيونز ليج"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:scale-105 transition-transform duration-200 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#050C1B] via-[#050C1B]/60 to-transparent pointer-events-none" />

              <div className="relative z-10 flex items-center justify-between">
                <span className="font-condensed text-xs font-black tracking-widest text-sky-300">
                  CHAMPIONS LEAGUE · PENALTIES
                </span>
                <span className="font-stats text-xs font-black text-amber-300 bg-black/75 border border-sky-400/40 px-2 py-0.5 rounded">
                  {save.ucl.points} / {UCL_REWARD_COST} نقطة
                </span>
              </div>

              <div className="relative z-10 space-y-1">
                <h3 className="text-xl sm:text-2xl font-black text-white group-hover:text-sky-300 transition-colors">
                  التشامبيونز ليج · ضربات الجزاء
                </h3>
                <p className="text-[11px] text-slate-200">
                  شوت وتصدى مع مصارعي تشكيلتك ضد الكمبيوتر أو أونلاين (+100 نقطة للفوز)
                </p>
              </div>
            </button>
          </div>

          {/* Right Showcase (7 cols): ROAD TO GLORY + FRIENDS ARENA SIDE BY SIDE */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Road to Glory Poster Tile */}
            <button
              type="button"
              onClick={() => go('rtg')}
              className="relative min-h-[296px] rounded-xl overflow-hidden border-2 border-yellow-500/60 bg-gradient-to-b from-[#231908] via-[#121622] to-[#080B12] text-right p-4 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
            >
              <div className="absolute inset-0 pointer-events-none overflow-hidden flex">
                <img
                  src={sethTpl.imageUrl}
                  alt={sethTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-1/2 h-full object-cover object-top opacity-70 group-hover:scale-105 transition-transform duration-200"
                />
                <img
                  src={hhhTpl.imageUrl}
                  alt={hhhTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-1/2 h-full object-cover object-top opacity-70 group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070A10] via-[#070A10]/45 to-black/60" />
              </div>

              <div className="relative z-10 flex items-center justify-between">
                <span className="font-condensed text-xs font-black tracking-widest text-yellow-300">
                  ROAD TO GLORY
                </span>
                <span className="font-stats text-xs font-black text-white bg-black/75 border border-yellow-400/40 px-2 py-0.5 rounded">
                  مرحلة {save.rtg.claimedStages.length}/8
                </span>
              </div>

              <div className="relative z-10 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-yellow-300 text-xs font-black">
                  <Trophy className="w-4 h-4" />
                  <span>بطاقات متدرجة حتى التير الأسطوري</span>
                </div>
                <h3 className="text-2xl font-black text-white group-hover:text-yellow-300 transition-colors">
                  Road to Glory
                </h3>
                <p className="text-[11px] text-slate-300">
                  اختر مستوى التحدي واجمع النقاط داخل الحلبة لفتح أبطال البطولة.
                </p>
              </div>
            </button>

            {/* Friends Arena 1v1 PvP Poster Tile */}
            <button
              type="button"
              onClick={() => go('friends')}
              className="relative min-h-[296px] rounded-xl overflow-hidden border-2 border-purple-400/60 bg-gradient-to-b from-[#1E1030] via-[#121624] to-[#080B12] text-right p-4 flex flex-col justify-between group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
            >
              <div className="absolute inset-0 pointer-events-none overflow-hidden flex">
                <img
                  src={rheaTpl.imageUrl}
                  alt={rheaTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-1/2 h-full object-cover object-top opacity-70 group-hover:scale-105 transition-transform duration-200"
                />
                <img
                  src={brockTpl.imageUrl}
                  alt={brockTpl.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-1/2 h-full object-cover object-top opacity-70 group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070A10] via-[#070A10]/45 to-black/60" />
              </div>

              <div className="relative z-10 flex items-center justify-between">
                <span className="font-condensed text-xs font-black tracking-widest text-purple-300">
                  PVP · 1 VS 1 ONLINE
                </span>
                <span className="text-[11px] font-black text-white bg-black/75 border border-purple-400/40 px-2 py-0.5 rounded">
                  غرفة مباشرة
                </span>
              </div>

              <div className="relative z-10 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-purple-300 text-xs font-black">
                  <Swords className="w-4 h-4" />
                  <span>مواجهة مباشرة بالكروت مع صديقك</span>
                </div>
                <h3 className="text-2xl font-black text-white group-hover:text-purple-300 transition-colors">
                  تحدي الأصدقاء أونلاين
                </h3>
                <p className="text-[11px] text-slate-300">
                  أنشئ غرفة أو ادخل بكود الدعوة لتحدي أصدقائك على الهواء.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* ==================== 4. ROW 3: WIDE MONEY IN THE BANK BANNER (LIKE 0:18 IN VIDEO) ==================== */}
        <button
          type="button"
          onClick={() => go('mitb')}
          className="w-full relative rounded-xl overflow-hidden border-2 border-emerald-400/75 bg-[radial-gradient(ellipse_65%_75%_at_50%_20%,rgba(16,185,129,0.4),rgba(5,10,14,0.96)_74%)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_14px_34px_rgba(16,185,129,0.22)]"
        >
          <FloatingMitbCash density="normal" />
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-20">
            <SteelLadderGraphic className="w-12 h-48 -rotate-12 mr-4" glow />
            <SteelLadderGraphic className="w-12 h-48 rotate-12 ml-4" glow />
          </div>

          {/* Left/Start Brand + Dominik & Liv Portraits */}
          <div className="relative z-10 flex items-center gap-4">
            <div dir="ltr" className="hidden sm:flex items-end -space-x-3 shrink-0">
              <img
                src={domTpl.imageUrl}
                alt={domTpl.nameAr}
                referrerPolicy="no-referrer"
                className="w-14 h-20 rounded-lg object-cover object-top border-2 border-emerald-300 shadow-lg -rotate-3"
              />
              <img
                src={livTpl.imageUrl}
                alt={livTpl.nameAr}
                referrerPolicy="no-referrer"
                className="w-14 h-20 rounded-lg object-cover object-top border-2 border-amber-300 shadow-lg rotate-3"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BriefcaseIcon className="w-7 h-5" />
                <span className="font-condensed text-sm sm:text-base font-black tracking-wider text-emerald-300">
                  MONEY IN THE BANK · 6-ROUND PYRAMID
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-emerald-300 transition-colors">
                بطولة Money in the Bank
              </h2>
              <p className="text-xs text-slate-300">
                دخول من المسرح لحلبة السلالم · اجمع العقود لفتح دومينيك ميستيريو، ليف مورغان وجون سينا HOARD!
              </p>
            </div>
          </div>

          {/* Right/End Chrome PLAY + Contracts Meter */}
          <div className="relative z-10 flex items-center gap-4 mr-auto sm:mr-0">
            <div className="text-left">
              <div className="text-[11px] text-emerald-300 font-bold">عقود الحقيبة</div>
              <div className="font-stats text-xl font-black text-white">
                {save.mitb.coins} <span className="text-xs text-slate-400">/ {MITB_REWARD_COST}</span>
              </div>
            </div>

            <div className="px-4 py-2.5 rounded-lg border-2 border-emerald-200 bg-gradient-to-b from-slate-100 to-slate-300 text-slate-950 font-condensed font-black text-sm tracking-wider flex items-center gap-1.5 shadow-lg">
              <Play className="w-4 h-4 fill-emerald-600 text-emerald-600" />
              <span>PLAY</span>
            </div>
          </div>
        </button>

        {/* ==================== 4.5 ROYAL RUMBLE WEEKLY LAST MAN STANDING ==================== */}
        <button
          type="button"
          onClick={() => go('rumble')}
          className="w-full relative rounded-xl overflow-hidden border-2 border-rose-400/75 bg-[radial-gradient(ellipse_68%_80%_at_50%_20%,rgba(244,63,94,0.34),rgba(7,9,16,0.97)_74%)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_14px_34px_rgba(244,63,94,0.2)]"
        >
          <div className="relative z-10 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300 shrink-0 shadow-[0_0_20px_rgba(244,63,94,0.35)]">
              <Flame className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-condensed text-xs sm:text-sm font-black tracking-wider text-rose-300">
                <span>ROYAL RUMBLE · 12-WRESTLER SURVIVAL RING</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white group-hover:text-rose-300 transition-colors">
                الرويال رامبل · البقاء للأقوى الأسبوعي
              </h2>
              <p className="text-xs text-slate-300">
                نافس بتشكيلة ١٢ مصارعاً داخل الحلبة المتحركة · بونص +٣ نقاط للسلسلة · أعلى ٣ لاعبين يحصدون الجريدد وبطاقات HOARD / IMMORTAL!
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-4 mr-auto sm:mr-0">
            <div className="text-left">
              <div className="text-[11px] text-rose-300 font-bold">نقاط الأسبوع</div>
              <div className="font-stats text-xl font-black text-white">
                {save.rumble?.weeklyPoints ?? 0}{' '}
                <span className="text-xs text-cyan-300">· {save.graded ?? 0} جريدد</span>
              </div>
            </div>
            <div className="px-4 py-2.5 rounded-lg border-2 border-rose-200 bg-gradient-to-b from-rose-400 to-rose-600 text-white font-condensed font-black text-sm tracking-wider flex items-center gap-1.5 shadow-lg">
              <Award className="w-4 h-4" />
              <span>RUMBLE</span>
            </div>
          </div>
        </button>

        {/* ==================== 5. ROW 4: MY CARDS & DECK + DRAFT BOARD + PRO LAB (LIKE 0:35) ==================== */}
        {/* ==================== 5. ROW 4: MY CARDS & DECK + CARD SHOP + DRAFT BOARD + PRO LAB ==================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* MY CARDS & DECK EDITOR (4 cols) */}
          <button
            type="button"
            onClick={() => go('roster')}
            className="lg:col-span-4 rounded-xl border border-slate-400/35 bg-gradient-to-br from-[#161D2C] via-[#0F1420] to-[#080B11] p-4 flex flex-col justify-between gap-3 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <div className="font-condensed text-xs font-black tracking-widest text-cyan-300">
                MY CARDS · DECK EDITOR
              </div>
              <div dir="ltr" className="flex items-center -space-x-2">
                {playerDeck.slice(0, 3).map((card) => {
                  const tpl = getTemplate(card.templateId);
                  const t = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
                  return (
                    <div
                      key={card.instanceId}
                      className="w-8 h-12 rounded overflow-hidden border bg-slate-900 shadow"
                      style={{ borderColor: t.borderHex }}
                    >
                      <img
                        src={tpl.imageUrl}
                        alt={tpl.nameEn}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <h3 className="text-lg font-black text-white group-hover:text-cyan-300 transition-colors">
                تشكيلتي وتطوير البطاقات
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                إجمالي: <strong className="font-stats text-white">{save.roster.length}</strong> كارد · التدريب:{' '}
                <strong className="font-stats text-emerald-300">{save.xpBank} XP</strong>
              </p>
            </div>
          </button>

          {/* CARD SHOP & PACKS (3 cols) */}
          <button
            type="button"
            onClick={() => go('shop')}
            className="lg:col-span-3 rounded-xl border-2 border-amber-400/50 bg-gradient-to-br from-[#271A06] via-[#10141F] to-[#080B11] p-4 flex flex-col justify-between gap-3 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer shadow-[0_8px_20px_rgba(245,158,11,0.12)]"
          >
            <div className="flex items-center justify-between">
              <span className="font-condensed text-xs font-black tracking-widest text-amber-300">
                CARD SHOP & STORE
              </span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white group-hover:text-amber-300 transition-colors">
                متجر الباقات والكريديت
              </h3>
              <div className="font-stats text-xs font-black text-amber-300 mt-0.5">
                {formatStat(save.credits)} كريديت ·{' '}
                <span className="text-cyan-300">{save.graded ?? 0} جريدد</span>
              </div>
            </div>
          </button>

          {/* DRAFT BOARD (3 cols) */}
          <button
            type="button"
            onClick={() => go('draft')}
            className="lg:col-span-3 rounded-xl border border-cyan-400/40 bg-gradient-to-br from-[#0F2032] via-[#0E1522] to-[#080B11] p-4 flex flex-col justify-between gap-3 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="font-condensed text-xs font-black tracking-widest text-cyan-300">
                DRAFT BOARD
              </span>
              <Layers className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white group-hover:text-cyan-300 transition-colors">
                لوحة السحب
              </h3>
              <div className="font-stats text-sm font-black text-amber-300 mt-0.5">
                {save.draftPicks} سحبة متاحة
              </div>
            </div>
          </button>

          {/* FUSION / PRO LAB SHORTCUT (2 cols) */}
          <button
            type="button"
            onClick={() => go('roster')}
            className="lg:col-span-2 rounded-xl border border-orange-400/45 bg-gradient-to-br from-[#2C1408] via-[#13141E] to-[#080B11] p-4 flex flex-col justify-between gap-3 text-right group hover:-translate-y-0.5 transition-transform duration-150 cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="font-condensed text-xs font-black tracking-widest text-orange-300">
                PRO LAB
              </span>
              <Flame className="w-4 h-4 text-orange-400" />
            </div>
            <div>
              <h3 className="text-base font-black text-white group-hover:text-orange-300 transition-colors">
                معمل الدمج
              </h3>
              <div className="font-stats text-[11px] font-bold text-slate-300 mt-0.5">
                برو: <strong className="text-orange-300">{save.proCombinesCount}</strong>
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
