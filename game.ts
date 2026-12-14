export type TierId =
  | 'brawler'
  | 'swarm'
  | 'biomech'
  | 'behemoth'
  | 'forged'
  | 'titan'
  | 'wrestlemania'
  | 'halloffame'
  | 'royalrumble26'
  | 'hoard'
  | 'immortal';

export type AlignmentArrow = 'up' | 'down' | 'left' | 'right';

export type StatKey = 'pow' | 'tgh' | 'spd' | 'cha';

export type Division = 'men' | 'women';

export interface BaseStats {
  pow: number;
  tgh: number;
  spd: number;
  cha: number;
}

export interface WrestlerTemplate {
  id: string;
  nameEn: string;
  nameAr: string;
  nickname: string;
  finisher: string;
  finisherStats: StatKey[];
  division: Division;
  arrow: AlignmentArrow;
  imageUrl: string;
  accentColor: string;
  baseStats: BaseStats;
}

export interface PlayerCard {
  instanceId: string;
  templateId: string;
  tier: TierId;
  level: number;
  xp: number;
  isPro: boolean;
  isPerfectPro: boolean;
  locked?: boolean;
  customImageUrl?: string;
  createdAt: number;
}

export interface SupportCard {
  id: string;
  name: string;
  description: string;
  tier: TierId;
  bonuses: Partial<BaseStats>;
  iconKey: 'chair' | 'belt' | 'ladder' | 'briefcase' | 'table' | 'bell';
}

export type DraftRewardType = 'card' | 'support' | 'credits' | 'xp_pack' | 'reset_shard';

export interface DraftTile {
  id: number;
  revealed: boolean;
  rewardType: DraftRewardType;
  card?: PlayerCard;
  supportId?: string;
  creditsAmount?: number;
  xpAmount?: number;
}

export interface MatchStipulation {
  roundNumber: number;
  isTagTeam: boolean;
  stats: StatKey[];
  title: string;
}

export interface RoundOutcome {
  roundNumber: number;
  stipulation: MatchStipulation;
  playerCards: PlayerCard[];
  opponentCards: PlayerCard[];
  playerSupportUsed?: SupportCard;
  opponentSupportUsed?: SupportCard;
  playerFinisherProc?: { cardName: string; finisher: string; bonus: number };
  opponentFinisherProc?: { cardName: string; finisher: string; bonus: number };
  playerSynergyBonus: number;
  opponentSynergyBonus: number;
  playerTotal: number;
  opponentTotal: number;
  winner: 'player' | 'opponent' | 'draw';
}

export interface RtgStageConfig {
  stageNumber: number;
  templateId: string;
  tier: TierId;
  level: number;
  isPro?: boolean;
  isPerfectPro?: boolean;
  pointsRequired: number;
  titleAr: string;
}

export interface RtgState {
  currentStageIndex: number;
  currentPoints: number;
  claimedStages: number[];
  completedRuns: number;
  titleMatches: number;
  totalPointsEarned: number;
  titleTicketsV2Granted?: boolean;
}

export interface MitbRewardSlot {
  id: string;
  slotNumber: number;
  costCoins: number;
  maxPurchases: number;
  expiresAt: number;
  isConfigured: boolean;
  templateId?: string;
  tier: TierId;
  level: number;
  isPro?: boolean;
  isPerfectPro?: boolean;
  customImageUrl?: string;
  titleAr: string;
  subtitleAr: string;
}

export interface MitbState {
  coins: number;
  briefcasesWon: number;
  runsPlayed: number;
  claimedRewardIds: string[];
  purchaseCounts: Record<string, number>;
  squadIds: string[];
}

export interface UclRewardSlot {
  id: string;
  slotNumber: 1 | 2;
  costPoints: number;
  maxPurchases: number;
  isConfigured: boolean;
  templateId?: string;
  tier: TierId;
  level: number;
  isPro?: boolean;
  isPerfectPro?: boolean;
  titleAr: string;
  subtitleAr: string;
}

export interface UclState {
  points: number;
  matchesWon: number;
  matchesPlayed: number;
  goalsScored: number;
  savesMade: number;
  claimedRewardIds: string[];
  purchaseCounts: Record<string, number>;
}

export interface RumbleState {
  squadIds: string[];
  runsPlayed: number;
  wins: number;
  bestStreak: number;
  weeklyPoints: number;
  weeklyWins: number;
  weeklyBestStreak: number;
  lastWeekId?: string;
  claimedRewardWeekIds: string[];
}

export interface CustomTeamMemberSlot {
  role: 'man_1' | 'man_2' | 'woman';
  titleAr: string;
  cardInstanceId?: string;
}

export interface CustomTeamData {
  teamId?: string;
  teamName: string;
  emblemTemplateId?: string;
  motto?: string;
  level?: number;
  xp?: number;
  slots: CustomTeamMemberSlot[];
  createdAt?: number;
}

export interface SaveState {
  roster: PlayerCard[];
  deckIds: string[];
  supportIds: string[];
  ownedSupports: string[];
  credits: number;
  graded: number;
  xpBank: number;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  draftPicks: number;
  draftBoard: DraftTile[];
  draftBoardLevel: number;
  soundEnabled: boolean;
  rtg: RtgState;
  mitb: MitbState;
  ucl: UclState;
  rumble?: RumbleState;
  matchesPlayed: number;
  proCombinesCount: number;
  claimedContracts: string[];
  mitbLastClaimMatch: number;
  repeatableWinsClaimedAt: number;
  tbgCharges: number;
  winMilestoneStreak: number;
  playerName: string;
  avatarTemplateId?: string;
  gameTitle: string;
  hasEnteredSetup?: boolean;
  customTeam?: CustomTeamData;
}

export type TeamActivityStatus = 'HIGH' | 'MEDIUM' | 'LOW';

export interface GlobalChatMessage {
  id: string;
  senderClientId: string;
  senderName: string;
  senderAvatar?: string;
  teamName?: string;
  teamRank?: number;
  text: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  timestamp: number;
}


