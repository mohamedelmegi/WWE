import React from 'react';

interface ChampionshipBeltIconProps {
  className?: string;
}

export const ChampionshipBeltIcon: React.FC<ChampionshipBeltIconProps> = ({
  className = 'w-6 h-6',
}) => {
  return (
    <svg
      viewBox="0 0 64 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Leather Strap */}
      <path
        d="M3 13C3 11.3431 4.34315 10 6 10H58C59.6569 10 61 11.3431 61 13V23C61 24.6569 59.6569 26 58 26H6C4.34315 26 3 24.6569 3 23V13Z"
        fill="#1E293B"
        stroke="#F59E0B"
        strokeWidth="1.8"
      />
      {/* Side Plates */}
      <rect x="8" y="12.5" width="8" height="11" rx="2" fill="#FBBF24" stroke="#78350F" strokeWidth="1.2" />
      <rect x="48" y="12.5" width="8" height="11" rx="2" fill="#FBBF24" stroke="#78350F" strokeWidth="1.2" />
      <circle cx="12" cy="18" r="2" fill="#991B1B" />
      <circle cx="52" cy="18" r="2" fill="#991B1B" />

      {/* Center Championship Plate */}
      <path
        d="M21 9.5L26 5H38L43 9.5V26.5L38 31H26L21 26.5V9.5Z"
        fill="url(#beltGoldGrad)"
        stroke="#FEF08A"
        strokeWidth="1.8"
      />
      {/* Inner Crest */}
      <polygon points="32,9 38,18 32,27 26,18" fill="#78350F" stroke="#FDE047" strokeWidth="1.2" />
      <circle cx="32" cy="18" r="3" fill="#EF4444" stroke="#FEF08A" strokeWidth="1" />

      {/* Top Crown Accent */}
      <path d="M27.5 6.5L30 3.5L32 5.5L34 3.5L36.5 6.5" stroke="#FEF08A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />

      <defs>
        <linearGradient id="beltGoldGrad" x1="21" y1="5" x2="43" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="45%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
      </defs>
    </svg>
  );
};
