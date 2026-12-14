import { UclRewardSlot } from '../types/game';

export const UCL_WIN_POINTS = 100;
export const UCL_REWARD_COST = 1000;
export const UCL_STADIUM_BACKDROP_URL =
  '/src/assets/images/ucl_stadium_backdrop_1797168070517.jpg';

export const UCL_REWARD_SLOTS: UclRewardSlot[] = [
  {
    id: 'ucl_slot_1',
    slotNumber: 1,
    costPoints: UCL_REWARD_COST,
    maxPurchases: 1,
    isConfigured: true,
    templateId: 'alexa_bliss',
    tier: 'hoard',
    level: 10,
    isPro: false,
    titleAr: 'أليكسا بليس (HOARD)',
    subtitleAr:
      'بطاقة أليكسا بليس الحصرية في دوري الأبطال (HOARD S13 · ABIGAIL DDT) مقابل ١٠٠٠ نقطة.',
  },
  {
    id: 'ucl_slot_2',
    slotNumber: 2,
    costPoints: UCL_REWARD_COST,
    maxPurchases: 1,
    isConfigured: false,
    tier: 'royalrumble26',
    level: 10,
    isPro: false,
    titleAr: 'مصارع التشامبيونز ليج الحصري #٢',
    subtitleAr:
      'خانة محجوزة لمصارع التشامبيونز ليج الثاني مقابل ١٠٠٠ نقطة — سيتم إضافته فور تحديده.',
  },
];
