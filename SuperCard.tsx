import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Hexagon,
  Shield,
  Star,
} from 'lucide-react';
import { ARROW_LABELS, STAT_LABELS, TIER_CONFIG } from '../data/wrestlers';
import { AlignmentArrow, PlayerCard, StatKey, TierId } from '../types/game';
import {
  formatStat,
  getCardFinisherBonus,
  getCardStats,
  getTbgChargeMultiplier,
  getTemplate,
} from '../utils/gameLogic';

interface SuperCardProps {
  card: PlayerCard;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  facedown?: boolean;
  highlightStats?: StatKey[];
  inDeck?: boolean;
  redCharges?: number;
  onClick?: () => void;
}

function ArrowGlyph({ arrow, className = 'w-3 h-3' }: { arrow: AlignmentArrow; className?: string }) {
  switch (arrow) {
    case 'up':
      return <ArrowUp className={className} />;
    case 'down':
      return <ArrowDown className={className} />;
    case 'left':
      return <ArrowLeft className={className} />;
    case 'right':
      return <ArrowRight className={className} />;
  }
}

function TierSculptedBackdrop({
  tierId,
  borderHex,
  glowHex,
}: {
  tierId: TierId;
  borderHex: string;
  glowHex: string;
}) {
  if (tierId === 'swarm') {
    return (
      <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-75">
        <defs>
          <pattern id="hexGridSwarm" width="22" height="19" patternUnits="userSpaceOnUse">
            <polygon
              points="11,1 21,5.5 21,13.5 11,18 1,13.5 1,5.5"
              fill="none"
              stroke={borderHex}
              strokeWidth="0.95"
              strokeOpacity="0.5"
            />
          </pattern>
        </defs>
        <path d="M22,215 L44,44 L126,16 L196,80 L190,225 Z" fill="url(#hexGridSwarm)" />
        <path d="M16,245 C4,168 10,92 38,34" fill="none" stroke={glowHex} strokeWidth="4" strokeOpacity="0.75" />
        <path d="M204,242 C216,172 212,102 182,48" fill="none" stroke={borderHex} strokeWidth="3.5" strokeOpacity="0.7" />
      </svg>
    );
  }

  if (tierId === 'biomech') {
    return (
      <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-85">
        <circle cx="128" cy="126" r="88" fill="none" stroke="#94A3B8" strokeWidth="11" strokeDasharray="38 9" strokeOpacity="0.5" />
        <circle cx="128" cy="126" r="72" fill="none" stroke={borderHex} strokeWidth="2.8" strokeOpacity="0.8" />
        <circle cx="128" cy="126" r="56" fill="none" stroke={glowHex} strokeWidth="1.2" strokeDasharray="6 6" strokeOpacity="0.55" />
        <path d="M16,222 L50,192 L176,192 L206,225" fill="none" stroke="#E2E8F0" strokeWidth="4" strokeOpacity="0.58" />
      </svg>
    );
  }

  if (tierId === 'behemoth') {
    return (
      <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-85">
        <polygon points="14,225 22,42 58,28 52,225" fill="#1E293B" fillOpacity="0.85" stroke={borderHex} strokeWidth="1.4" strokeOpacity="0.6" />
        <polygon points="168,225 174,36 206,54 198,225" fill="#1E293B" fillOpacity="0.85" stroke={glowHex} strokeWidth="1.4" strokeOpacity="0.5" />
        <path d="M12,218 Q110,170 208,218" fill="none" stroke={borderHex} strokeWidth="4.5" strokeOpacity="0.78" />
        <circle cx="155" cy="48" r="2.5" fill={borderHex} fillOpacity="0.8" />
        <circle cx="178" cy="82" r="2" fill="#FACC15" fillOpacity="0.7" />
        <circle cx="90" cy="36" r="2" fill={borderHex} fillOpacity="0.75" />
      </svg>
    );
  }

  if (tierId === 'hoard') {
    return (
      <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-95">
        {/* Jagged fiery dragon-hoard outer frame */}
        <polygon points="110,8 202,56 196,184 110,232 24,184 18,56" fill="none" stroke={borderHex} strokeWidth="3.2" strokeOpacity="0.88" />
        <polygon points="110,22 186,66 182,172 110,214 38,172 34,66" fill="none" stroke={glowHex} strokeWidth="1.8" strokeDasharray="10 5" strokeOpacity="0.78" />
        {/* Fiery wing shards */}
        <path d="M12,216 L58,184 L162,184 L208,216" fill="none" stroke="#FACC15" strokeWidth="4.5" strokeOpacity="0.9" />
        <path d="M14,225 L48,200 M206,225 L172,200" stroke="#EF4444" strokeWidth="3" strokeOpacity="0.85" />
        {/* Scattered gold treasure coins */}
        <circle cx="48" cy="202" r="4" fill="#FACC15" fillOpacity="0.85" />
        <circle cx="62" cy="208" r="3" fill="#F59E0B" fillOpacity="0.9" />
        <circle cx="172" cy="202" r="4" fill="#FACC15" fillOpacity="0.85" />
        <circle cx="158" cy="208" r="3" fill="#F59E0B" fillOpacity="0.9" />
        <circle cx="52" cy="54" r="3" fill={glowHex} />
        <circle cx="168" cy="54" r="3" fill={glowHex} />
      </svg>
    );
  }

  if (tierId === 'immortal') {
    return (
      <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-95">
        <path d="M16,184 Q110,10 204,184" fill="none" stroke={borderHex} strokeWidth="3.2" strokeOpacity="0.85" />
        <path d="M32,196 Q110,36 188,196" fill="none" stroke={glowHex} strokeWidth="2" strokeDasharray="8 5" strokeOpacity="0.8" />
        <polygon points="110,14 128,44 162,48 136,72 142,106 110,90 78,106 84,72 58,48 92,44" fill="none" stroke={glowHex} strokeWidth="1.8" strokeOpacity="0.68" />
        <path d="M12,218 L110,180 L208,218" fill="none" stroke={borderHex} strokeWidth="4.5" strokeOpacity="0.85" />
        <circle cx="44" cy="48" r="2.8" fill={glowHex} />
        <circle cx="176" cy="48" r="2.8" fill={glowHex} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 220 310" className="absolute inset-0 w-full h-full pointer-events-none opacity-85">
      <polygon points="110,10 202,64 190,224 30,224 18,64" fill="none" stroke={borderHex} strokeWidth="2.8" strokeOpacity="0.62" />
      <polygon points="110,22 190,70 180,214 40,214 30,70" fill="none" stroke={glowHex} strokeWidth="1.2" strokeOpacity="0.48" />
      <path d="M12,216 L110,186 L208,216" fill="none" stroke={glowHex} strokeWidth="3.5" strokeOpacity="0.75" />
      <circle cx="164" cy="44" r="2.2" fill={borderHex} />
      <circle cx="192" cy="112" r="1.8" fill="#FEF08A" />
      <circle cx="62" cy="32" r="1.8" fill={glowHex} />
    </svg>
  );
}

export const SuperCard: React.FC<SuperCardProps> = ({
  card,
  size = 'md',
  selected = false,
  disabled = false,
  facedown = false,
  highlightStats = [],
  inDeck = false,
  redCharges,
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  const template = getTemplate(card.templateId);
  const imgSrc = card.customImageUrl || template.imageUrl;
  useEffect(() => {
    setImgError(false);
  }, [imgSrc]);
  const tier = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
  const rawStats = getCardStats(card);
  const chargeMult = typeof redCharges === 'number' ? getTbgChargeMultiplier(redCharges) : 1;
  const stats = {
    pow: Math.round(rawStats.pow * chargeMult),
    tgh: Math.round(rawStats.tgh * chargeMult),
    spd: Math.round(rawStats.spd * chargeMult),
    cha: Math.round(rawStats.cha * chargeMult),
  };
  const finisherBonus = getCardFinisherBonus(card);
  const arrowMeta = ARROW_LABELS[template.arrow];

  const sizeClasses =
    size === 'sm'
      ? 'w-40 h-56'
      : size === 'lg'
        ? 'w-64 h-[370px]'
        : 'w-48 h-[284px]';

  if (facedown) {
    return (
      <div
        className={`${sizeClasses} rounded-2xl border-2 border-slate-700 bg-gradient-to-br from-slate-800 via-slate-950 to-black flex flex-col items-center justify-center relative overflow-hidden select-none shadow-2xl`}
      >
        <div className="absolute inset-2 rounded-xl border border-amber-500/30 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.14),transparent_70%)]">
          <Shield className="w-10 h-10 text-amber-400/75 mb-2" />
          <span className="font-condensed text-base tracking-widest text-amber-300 font-extrabold">
            SUPERCARD
          </span>
          <span className="text-[11px] text-slate-400 mt-1">بطاقة منافس</span>
        </div>
      </div>
    );
  }

  const statOrder: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
  const InteractiveTag = onClick ? 'button' : 'div';
  const isCompact = size === 'sm';

  return (
    <InteractiveTag
      type={onClick ? 'button' : undefined}
      onClick={disabled ? undefined : onClick}
      disabled={onClick ? disabled : undefined}
      dir="ltr"
      className={`${sizeClasses} group relative rounded-2xl border-2 bg-[#06080E] ${
        card.isPro ? 'pro-foil' : ''
      } ${
        selected
          ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-[#0B0E14] -translate-y-2 scale-[1.03]'
          : onClick && !disabled
            ? 'hover:-translate-y-1.5 hover:scale-[1.02] cursor-pointer'
            : ''
      } ${
        disabled ? 'opacity-45 cursor-not-allowed' : ''
      } transition-transform duration-150 ease-out overflow-hidden flex flex-col justify-between text-left select-none focus-visible:outline-2 focus-visible:outline-amber-400`}
      style={{
        borderColor: selected ? '#FACC15' : tier.borderHex,
        boxShadow: selected
          ? `0 18px 36px -8px ${tier.borderHex}AA, inset 0 0 26px ${tier.glowHex}44`
          : `0 16px 30px -12px rgba(0,0,0,0.95), 0 0 22px -6px ${tier.borderHex}66`,
      }}
    >
      {/* Dynamic Tier Elemental Aura */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: tier.auraGradient }}
      />

      {/* Sculpted 3D SVG Frame Geometry */}
      <TierSculptedBackdrop
        tierId={tier.id}
        borderHex={tier.borderHex}
        glowHex={tier.glowHex}
      />

      {/* Seamlessly Blended Photorealistic Wrestler Portrait */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {!imgError ? (
          <img
            key={imgSrc}
            src={imgSrc}
            alt={template.nameEn}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-[88%] object-cover object-top translate-x-3 scale-[1.04] transition-transform duration-300 group-hover:scale-[1.09]"
            style={{
              WebkitMaskImage:
                'radial-gradient(ellipse 84% 86% at 62% 38%, rgba(0,0,0,1) 46%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 96%)',
              maskImage:
                'radial-gradient(ellipse 84% 86% at 62% 38%, rgba(0,0,0,1) 46%, rgba(0,0,0,0.65) 72%, rgba(0,0,0,0) 96%)',
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400 font-condensed text-lg font-bold">
            {template.nameEn}
          </div>
        )}

        {/* Tier Atmospheric Lighting Wash across portrait edges */}
        <div
          className="absolute inset-0 pointer-events-none opacity-30 mix-blend-color"
          style={{
            background: `linear-gradient(135deg, ${tier.borderHex} 0%, transparent 55%, ${tier.glowHex} 100%)`,
          }}
        />

        {/* Left-Side Scrim for crisp stat numbers */}
        <div className="absolute inset-y-0 left-0 w-[58%] bg-gradient-to-r from-[#05070C]/95 via-[#05070C]/65 to-transparent" />

        {/* Bottom Scrim merging torso into 3D Nameplate */}
        <div className="absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-[#05070C] via-[#05070C]/88 to-transparent" />
      </div>

      {/* Metallic Corner Rivets / Foreground Frame Trim */}
      <div
        className="absolute inset-x-0 top-0 h-1 pointer-events-none opacity-80"
        style={{ background: `linear-gradient(90deg, ${tier.borderHex}, ${tier.glowHex}, ${tier.borderHex})` }}
      />
      <div
        className="absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 rounded-tr pointer-events-none opacity-75"
        style={{ borderColor: tier.textHex }}
      />
      <div
        className="absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 rounded-tl pointer-events-none opacity-75"
        style={{ borderColor: tier.textHex }}
      />

      {/* Top Overlay: Season Tag & Deck / PRO Badges */}
      <div className="relative z-10 flex items-start justify-between px-2.5 pt-2">
        <div className="flex items-center gap-1 leading-none">
          <span className="font-condensed font-black text-white text-xs drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            {tier.seasonTag}
          </span>
          {tier.id === 'hoard' && (
            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gradient-to-br from-amber-400 via-red-600 to-amber-500 border border-yellow-200/80 text-[8px] font-black text-white shadow-[0_0_8px_rgba(245,158,11,0.85)]">
              🐉
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {typeof redCharges === 'number' && redCharges > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-red-600/90 border border-red-300/60 text-white font-condensed text-[9px] font-black shadow">
              {redCharges >= 3 ? 'MAX 3/3' : `+${redCharges} CHG`}
            </span>
          )}
          {inDeck && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black shadow">
              تشكيلة
            </span>
          )}
          {card.isPro && (
            <span
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/80 border border-amber-400 text-amber-300 font-condensed text-[10px] font-extrabold shadow"
              title={card.isPerfectPro ? 'Perfect PRO' : 'PRO'}
            >
              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
              {card.isPerfectPro ? 'PRO+' : 'PRO'}
            </span>
          )}
        </div>
      </div>

      {/* Left-Side Vertical Stat Stack */}
      <div className={`relative z-10 px-2.5 ${isCompact ? 'space-y-0.5' : 'space-y-1'} my-auto`}>
        {statOrder.map((key) => {
          const isHighlighted = highlightStats.includes(key);
          const isCharged = typeof redCharges === 'number' && redCharges > 0;
          return (
            <div
              key={key}
              className={`leading-none rounded px-1 py-0.5 w-fit transition-colors ${
                isHighlighted
                  ? 'bg-amber-500/30 border border-amber-400/80 shadow-sm'
                  : isCharged
                    ? 'bg-red-950/45 border border-red-500/35'
                    : ''
              }`}
            >
              <div
                className={`font-condensed font-extrabold tracking-wider ${
                  isCompact ? 'text-[9px]' : 'text-[10px]'
                }`}
                style={{
                  color: isHighlighted ? '#FDE047' : isCharged ? '#FCA5A5' : tier.textHex,
                }}
              >
                {STAT_LABELS[key].code}
              </div>
              <div
                className={`font-condensed font-black tracking-tight tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.98)] ${
                  isCompact ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base'
                } ${
                  isHighlighted
                    ? 'text-amber-100'
                    : isCharged
                      ? 'text-red-100'
                      : 'text-white'
                }`}
              >
                {formatStat(stats[key])}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom 3D Carved Nameplate & Finisher Proc */}
      <div
        className={`relative z-10 mx-1.5 mb-1.5 rounded-xl border bg-gradient-to-b ${tier.plateGradient} px-2 py-1.5 shadow-[0_-6px_16px_rgba(0,0,0,0.85)]`}
        style={{ borderColor: `${tier.borderHex}AA` }}
      >
        <div className="flex items-center justify-between gap-1.5">
          {/* Left: Beveled Alignment Arrow Diamond + LVL */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="w-5 h-5 rotate-45 rounded-[3px] border border-white/50 flex items-center justify-center shadow"
              style={{ backgroundColor: arrowMeta.color }}
              title={`اتجاه السهم: ${arrowMeta.ar}`}
            >
              <div className="-rotate-45 text-slate-950">
                <ArrowGlyph arrow={template.arrow} className="w-3 h-3 stroke-[3]" />
              </div>
            </div>
            <div className="leading-none text-center">
              <div className="font-condensed text-[8px] font-bold text-slate-400">LVL</div>
              <div className="font-condensed text-xs font-black text-white tabular-nums">
                {card.level}
              </div>
            </div>
          </div>

          {/* Center: Tier Name + Superstar Name */}
          <div className="min-w-0 flex-1 text-center">
            <div
              className="font-condensed text-[9px] font-extrabold tracking-widest truncate leading-none"
              style={{ color: tier.textHex }}
            >
              {tier.nameEn}
            </div>
            <div
              className={`font-condensed font-black tracking-wide text-white truncate leading-tight ${
                isCompact ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-base'
              }`}
            >
              {template.nameEn}
            </div>
          </div>

          {/* Right: Hex Tier Gem */}
          <div className="shrink-0 flex items-center justify-center">
            <Hexagon
              className="w-5 h-5"
              style={{ color: tier.borderHex, fill: `${tier.borderHex}44` }}
            />
          </div>
        </div>

        {/* Finisher Proc Ability Strip */}
        <div className="mt-1 pt-1 border-t border-white/10 text-center leading-tight">
          <div className="font-condensed text-[10px] font-bold text-slate-100 tracking-wide truncate">
            {template.finisher} · +{formatStat(finisherBonus)}{' '}
            {template.finisherStats.map((s) => STAT_LABELS[s].code).join(' & ')}
          </div>
          {!isCompact && (
            <div className="text-[10px] text-slate-400 truncate" dir="rtl">
              {template.nameAr} · {template.nickname}
            </div>
          )}
        </div>
      </div>
    </InteractiveTag>
  );
};
