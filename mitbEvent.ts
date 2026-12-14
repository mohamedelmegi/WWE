import { MitbRewardSlot } from '../types/game';

export const MITB_REWARD_COST = 100;
export const MITB_MAX_PURCHASES_PER_CARD = 3;
export const MITB_DURATION_DAYS = 20;

// Rotation live from 2026-12-13T03:00:00Z for 20 days
export const MITB_ROTATION_START_MS = Date.UTC(2026, 11, 13, 3, 0, 0);
export const MITB_ROTATION_ENDS_AT =
  MITB_ROTATION_START_MS + MITB_DURATION_DAYS * 24 * 60 * 60 * 1000;

export const MITB_REWARD_SLOTS: MitbRewardSlot[] = [
  {
    id: 'mitb_dominik_mysterio',
    slotNumber: 1,
    costCoins: MITB_REWARD_COST,
    maxPurchases: MITB_MAX_PURCHASES_PER_CARD,
    expiresAt: MITB_ROTATION_ENDS_AT,
    isConfigured: true,
    templateId: 'dominik_mysterio',
    tier: 'royalrumble26',
    level: 10,
    isPro: false,
    titleAr: 'دومينيك ميستيريو',
    subtitleAr:
      'بطاقة حصرية في Money in the Bank · الحد الأقصى ٣ مرات · متاح لمدة ٢٠ يوماً قبل الإزالة.',
  },
  {
    id: 'mitb_liv_morgan',
    slotNumber: 2,
    costCoins: MITB_REWARD_COST,
    maxPurchases: MITB_MAX_PURCHASES_PER_CARD,
    expiresAt: MITB_ROTATION_ENDS_AT,
    isConfigured: true,
    templateId: 'liv_morgan',
    tier: 'royalrumble26',
    level: 10,
    isPro: false,
    titleAr: 'ليف مورغان',
    subtitleAr:
      'بطاقة حصرية في Money in the Bank · الحد الأقصى ٣ مرات · متاح لمدة ٢٠ يوماً قبل الإزالة.',
  },
  {
    id: 'mitb_john_cena',
    slotNumber: 3,
    costCoins: 150,
    maxPurchases: MITB_MAX_PURCHASES_PER_CARD,
    expiresAt: MITB_ROTATION_ENDS_AT,
    isConfigured: true,
    templateId: 'john_cena',
    tier: 'hoard',
    level: 10,
    isPro: false,
    customImageUrl: '/assets/wrestlers/john_cena_hoard.jpg',
    titleAr: 'جون سينا (HOARD)',
    subtitleAr:
      'بطاقة جون سينا الأسطورية مع الحزام من تير HOARD (S13) · الحد الأقصى ٣ مرات · متاح لمدة ٢٠ يوماً قبل الإزالة.',
  },
];
