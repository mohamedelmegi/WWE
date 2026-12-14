import React from 'react';

interface BriefcaseIconProps {
  className?: string;
}

export const BriefcaseIcon: React.FC<BriefcaseIconProps> = ({ className = 'w-8 h-7' }) => {
  return (
    <svg
      viewBox="0 0 64 52"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mitbBodyGrad" x1="8" y1="14" x2="56" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="50%" stopColor="#047857" />
          <stop offset="100%" stopColor="#064E3B" />
        </linearGradient>
        <linearGradient id="mitbGoldGrad" x1="16" y1="4" x2="48" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="48%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
      </defs>

      {/* Handle */}
      <path
        d="M22 14V9C22 6.79086 23.7909 5 26 5H38C40.2091 5 42 6.79086 42 9V14"
        stroke="url(#mitbGoldGrad)"
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* Briefcase Shell */}
      <rect
        x="6"
        y="13"
        width="52"
        height="34"
        rx="6"
        fill="url(#mitbBodyGrad)"
        stroke="url(#mitbGoldGrad)"
        strokeWidth="2.5"
      />

      {/* Corner Guards */}
      <path d="M6 19C6 15.6863 8.68629 13 12 13H15V19H6Z" fill="url(#mitbGoldGrad)" />
      <path d="M49 13H52C55.3137 13 58 15.6863 58 19H49V13Z" fill="url(#mitbGoldGrad)" />
      <path d="M6 41H15V47H12C8.68629 47 6 44.3137 6 41Z" fill="url(#mitbGoldGrad)" />
      <path d="M49 41H58C58 44.3137 55.3137 47 52 47H49V41Z" fill="url(#mitbGoldGrad)" />

      {/* Center Latch Strip */}
      <line x1="6" y1="25" x2="58" y2="25" stroke="#022C22" strokeWidth="2.2" />
      <rect x="20" y="21" width="6" height="8" rx="1.5" fill="url(#mitbGoldGrad)" stroke="#022C22" strokeWidth="1" />
      <rect x="38" y="21" width="6" height="8" rx="1.5" fill="url(#mitbGoldGrad)" stroke="#022C22" strokeWidth="1" />

      {/* Dollar / Bank Crest */}
      <circle cx="32" cy="36" r="7.5" fill="#022C22" stroke="url(#mitbGoldGrad)" strokeWidth="1.8" />
      <path
        d="M32 31.5V40.5M34.3 33.4C34.3 32.5 33.3 32 32 32C30.7 32 29.8 32.6 29.8 33.5C29.8 34.4 30.8 34.9 32 35.2C33.3 35.5 34.4 36 34.4 37.1C34.4 38.1 33.3 38.7 32 38.7C30.6 38.7 29.7 38.1 29.6 37.2"
        stroke="#FEF08A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
};
