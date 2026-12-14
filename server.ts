import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type TierId =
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

type StatKey = 'pow' | 'tgh' | 'spd' | 'cha';
type AlignmentArrow = 'up' | 'down' | 'left' | 'right';

interface PlayerCard {
  instanceId: string;
  templateId: string;
  tier: TierId;
  level: number;
  xp: number;
  isPro: boolean;
  isPerfectPro: boolean;
  customImageUrl?: string;
}

interface SupportCard {
  id: string;
  name: string;
  bonuses: Partial<Record<StatKey, number>>;
}

interface MatchStipulation {
  roundNumber: number;
  isTagTeam: boolean;
  stats: StatKey[];
  title: string;
}

interface RoundOutcome {
  roundNumber: number;
  stipulation: MatchStipulation;
  hostCards: PlayerCard[];
  guestCards: PlayerCard[];
  hostSupportUsed?: SupportCard;
  guestSupportUsed?: SupportCard;
  hostFinisherProc?: { cardName: string; finisher: string; bonus: number };
  guestFinisherProc?: { cardName: string; finisher: string; bonus: number };
  hostSynergyBonus: number;
  guestSynergyBonus: number;
  hostTotal: number;
  guestTotal: number;
  winner: 'host' | 'guest' | 'draw';
}

interface PlayerSlot {
  clientId: string;
  name: string;
  deck: PlayerCard[];
  supports: SupportCard[];
  ws: WebSocket | null;
  connected: boolean;
  lockedSelection: { cardIds: string[]; supportId: string | null } | null;
  usedCardIds: string[];
  usedSupportIds: string[];
  score: number;
  rematchReady: boolean;
}

interface RoomState {
  code: string;
  phase: 'WAITING' | 'SELECTING' | 'ROUND_RESULT' | 'MATCH_OVER';
  currentRoundIdx: number;
  stipulations: MatchStipulation[];
  host: PlayerSlot | null;
  guest: PlayerSlot | null;
  roundOutcomes: RoundOutcome[];
  createdAt: number;
}

const TIER_MULTIPLIERS: Record<TierId, number> = {
  brawler: 185,
  swarm: 520,
  biomech: 1320,
  behemoth: 3250,
  forged: 6100,
  titan: 9800,
  wrestlemania: 14500,
  halloffame: 21500,
  royalrumble26: 48000,
  hoard: 96000,
  immortal: 185000,
};

const STAT_AR: Record<StatKey, string> = {
  pow: 'قوة',
  tgh: 'صلابة',
  spd: 'سرعة',
  cha: 'كاريزما',
};

const ARROW_PAIRS: Record<AlignmentArrow, AlignmentArrow> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const WRESTLER_META: Record<
  string,
  {
    nameEn: string;
    finisher: string;
    finisherStats: StatKey[];
    arrow: AlignmentArrow;
    baseStats: Record<StatKey, number>;
  }
> = {
  roman_reigns: { nameEn: 'ROMAN REIGNS', finisher: 'SPEAR', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 126, tgh: 125, spd: 120, cha: 124 } },
  cm_punk: { nameEn: 'CM PUNK', finisher: 'G.T.S.', finisherStats: ['spd', 'cha'], arrow: 'down', baseStats: { pow: 146, tgh: 144, spd: 149, cha: 154 } },
  penta: { nameEn: 'PENTA', finisher: 'PENTA DRIVER', finisherStats: ['spd', 'cha'], arrow: 'up', baseStats: { pow: 147, tgh: 142, spd: 152, cha: 150 } },
  dominik_mysterio: { nameEn: 'DOMINIK MYSTERIO', finisher: 'FROG SPLASH', finisherStats: ['pow', 'spd'], arrow: 'left', baseStats: { pow: 142, tgh: 138, spd: 148, cha: 141 } },
  liv_morgan: { nameEn: 'LIV MORGAN', finisher: 'OBLIVION', finisherStats: ['spd', 'cha'], arrow: 'down', baseStats: { pow: 135, tgh: 137, spd: 145, cha: 150 } },
  triple_h: { nameEn: 'TRIPLE H', finisher: 'PEDIGREE', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 145, tgh: 144, spd: 134, cha: 143 } },
  stephanie_vaquer: { nameEn: 'STEPHANIE VAQUER', finisher: 'PACKAGE BACKBREAKER', finisherStats: ['pow', 'tgh'], arrow: 'down', baseStats: { pow: 141, tgh: 140, spd: 142, cha: 139 } },
  aj_lee: { nameEn: 'AJ LEE', finisher: 'BLACK WIDOW', finisherStats: ['spd', 'cha'], arrow: 'left', baseStats: { pow: 135, tgh: 136, spd: 144, cha: 147 } },
  joe_hendry: { nameEn: 'JOE HENDRY', finisher: 'STANDING OVATION', finisherStats: ['pow', 'cha'], arrow: 'up', baseStats: { pow: 141, tgh: 138, spd: 136, cha: 146 } },
  santos_escobar: { nameEn: 'SANTOS ESCOBAR', finisher: 'PHANTOM DRIVER', finisherStats: ['spd', 'cha'], arrow: 'right', baseStats: { pow: 137, tgh: 136, spd: 143, cha: 141 } },
  chelsea_green: { nameEn: 'CHELSEA GREEN', finisher: 'UNPRETTIHER', finisherStats: ['spd', 'cha'], arrow: 'up', baseStats: { pow: 134, tgh: 135, spd: 141, cha: 145 } },
  kofi_kingston: { nameEn: 'KOFI KINGSTON', finisher: 'TROUBLE IN PARADISE', finisherStats: ['spd', 'cha'], arrow: 'left', baseStats: { pow: 136, tgh: 137, spd: 146, cha: 142 } },
  xavier_woods: { nameEn: 'XAVIER WOODS', finisher: 'LOST IN THE WOODS', finisherStats: ['spd', 'cha'], arrow: 'right', baseStats: { pow: 135, tgh: 136, spd: 143, cha: 144 } },
  the_miz: { nameEn: 'THE MIZ', finisher: 'SKULL-CRUSHING FINALE', finisherStats: ['pow', 'cha'], arrow: 'right', baseStats: { pow: 139, tgh: 138, spd: 137, cha: 146 } },
  jey_uso: { nameEn: 'JEY USO', finisher: 'USO SPLASH', finisherStats: ['spd', 'cha'], arrow: 'left', baseStats: { pow: 118, tgh: 119, spd: 126, cha: 127 } },
  jimmy_uso: { nameEn: 'JIMMY USO', finisher: 'SAMOAN DROP', finisherStats: ['spd', 'cha'], arrow: 'right', baseStats: { pow: 119, tgh: 120, spd: 124, cha: 124 } },
  bron_breakker: { nameEn: 'BRON BREAKKER', finisher: 'MILITARY PRESS SLAM', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 127, tgh: 124, spd: 123, cha: 117 } },
  eddie_guerrero: { nameEn: 'EDDIE GUERRERO', finisher: 'FROG SPLASH', finisherStats: ['spd', 'cha'], arrow: 'down', baseStats: { pow: 118, tgh: 119, spd: 126, cha: 128 } },
  ethan_page: { nameEn: 'ETHAN PAGE', finisher: "EGO'S EDGE", finisherStats: ['spd', 'cha'], arrow: 'right', baseStats: { pow: 120, tgh: 119, spd: 121, cha: 123 } },
  tiffany_stratton: { nameEn: 'TIFFANY STRATTON', finisher: 'PRETTIEST MOONSAULT', finisherStats: ['spd', 'cha'], arrow: 'down', baseStats: { pow: 117, tgh: 118, spd: 125, cha: 125 } },
  randy_orton: { nameEn: 'RANDY ORTON', finisher: 'RKO', finisherStats: ['pow', 'spd'], arrow: 'right', baseStats: { pow: 123, tgh: 120, spd: 123, cha: 122 } },
  bianca_belair: { nameEn: 'BIANCA BELAIR', finisher: 'K.O.D.', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 125, tgh: 124, spd: 122, cha: 123 } },
  carmelo_hayes: { nameEn: 'CARMELO HAYES', finisher: 'NOTHING BUT NET', finisherStats: ['tgh', 'spd'], arrow: 'left', baseStats: { pow: 116, tgh: 121, spd: 126, cha: 124 } },
  logan_paul: { nameEn: 'LOGAN PAUL', finisher: 'FROG SPLASH', finisherStats: ['spd', 'cha'], arrow: 'down', baseStats: { pow: 119, tgh: 117, spd: 125, cha: 126 } },
  asuka: { nameEn: 'ASUKA', finisher: 'ASUKA LOCK', finisherStats: ['pow', 'spd'], arrow: 'down', baseStats: { pow: 119, tgh: 118, spd: 124, cha: 121 } },
  cody_rhodes: { nameEn: 'CODY RHODES', finisher: 'CROSS RHODES', finisherStats: ['cha', 'spd'], arrow: 'left', baseStats: { pow: 120, tgh: 121, spd: 122, cha: 126 } },
  rhea_ripley: { nameEn: 'RHEA RIPLEY', finisher: 'RIPTIDE', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 124, tgh: 122, spd: 118, cha: 121 } },
  brock_lesnar: { nameEn: 'BROCK LESNAR', finisher: 'F-5', finisherStats: ['pow', 'tgh'], arrow: 'down', baseStats: { pow: 127, tgh: 125, spd: 115, cha: 116 } },
  seth_rollins: { nameEn: 'SETH ROLLINS', finisher: 'CURB STOMP', finisherStats: ['spd', 'cha'], arrow: 'right', baseStats: { pow: 120, tgh: 119, spd: 125, cha: 124 } },
  john_cena: { nameEn: 'JOHN CENA', finisher: 'ATTITUDE ADJUSTMENT', finisherStats: ['pow', 'cha'], arrow: 'left', baseStats: { pow: 123, tgh: 124, spd: 117, cha: 127 } },
  undertaker: { nameEn: 'THE UNDERTAKER', finisher: 'TOMBSTONE', finisherStats: ['tgh', 'pow'], arrow: 'down', baseStats: { pow: 125, tgh: 127, spd: 114, cha: 123 } },
  rey_mysterio: { nameEn: 'REY MYSTERIO', finisher: '619 SPLASH', finisherStats: ['spd', 'cha'], arrow: 'left', baseStats: { pow: 114, tgh: 116, spd: 128, cha: 125 } },
  becky_lynch: { nameEn: 'BECKY LYNCH', finisher: 'MANHANDLE SLAM', finisherStats: ['cha', 'tgh'], arrow: 'right', baseStats: { pow: 119, tgh: 121, spd: 120, cha: 125 } },
  drew_mcintyre: { nameEn: 'DREW MCINTYRE', finisher: 'CLAYMORE', finisherStats: ['pow', 'spd'], arrow: 'up', baseStats: { pow: 125, tgh: 123, spd: 120, cha: 119 } },
  alexa_bliss: { nameEn: 'ALEXA BLISS', finisher: 'ABIGAIL DDT', finisherStats: ['pow', 'spd'], arrow: 'down', baseStats: { pow: 152, tgh: 148, spd: 162, cha: 165 } },
  oba_femi: { nameEn: 'OBA FEMI', finisher: 'FALL FROM GRACE', finisherStats: ['pow', 'tgh'], arrow: 'right', baseStats: { pow: 156, tgh: 152, spd: 138, cha: 149 } },
  bronson_reed: { nameEn: 'BRONSON REED', finisher: 'TSUNAMI', finisherStats: ['pow', 'tgh'], arrow: 'up', baseStats: { pow: 158, tgh: 154, spd: 136, cha: 145 } },
};

function computeCardStats(card: PlayerCard): Record<StatKey, number> {
  const meta = WRESTLER_META[card.templateId] ?? WRESTLER_META.roman_reigns;
  const mult = TIER_MULTIPLIERS[card.tier] ?? 520;
  const lvlMult = 1 + (card.level || 0) * 0.032;
  const proMult = card.isPro ? (card.isPerfectPro ? 1.55 : 1.38) : 1.0;

  return {
    pow: Math.round((meta.baseStats.pow / 100) * mult * 120 * lvlMult * proMult),
    tgh: Math.round((meta.baseStats.tgh / 100) * mult * 120 * lvlMult * proMult),
    spd: Math.round((meta.baseStats.spd / 100) * mult * 120 * lvlMult * proMult),
    cha: Math.round((meta.baseStats.cha / 100) * mult * 120 * lvlMult * proMult),
  };
}

function computeSideScore(
  cards: PlayerCard[],
  stats: StatKey[],
  support?: SupportCard,
  isTagTeam = false
): {
  total: number;
  synergyBonus: number;
  finisherProc?: { cardName: string; finisher: string; bonus: number };
} {
  let raw = 0;
  for (const card of cards) {
    const s = computeCardStats(card);
    for (const k of stats) {
      raw += s[k] + (support?.bonuses?.[k] ?? 0);
    }
  }

  let synergyBonus = 0;
  if (isTagTeam && cards.length === 2) {
    const a = (WRESTLER_META[cards[0].templateId] ?? WRESTLER_META.roman_reigns).arrow;
    const b = (WRESTLER_META[cards[1].templateId] ?? WRESTLER_META.roman_reigns).arrow;
    if (ARROW_PAIRS[a] === b) {
      synergyBonus = Math.round(raw * 0.12);
    } else if (a === b) {
      synergyBonus = Math.round(raw * 0.04);
    }
  }

  let finisherProc: { cardName: string; finisher: string; bonus: number } | undefined;
  for (const card of cards) {
    const meta = WRESTLER_META[card.templateId] ?? WRESTLER_META.roman_reigns;
    if (meta.finisherStats.some((st) => stats.includes(st)) && Math.random() < 0.45) {
      const s = computeCardStats(card);
      const avg = (s.pow + s.tgh + s.spd + s.cha) / 4;
      finisherProc = {
        cardName: meta.nameEn,
        finisher: meta.finisher,
        bonus: Math.round(avg * 0.14),
      };
      break;
    }
  }

  return {
    total: raw + synergyBonus + (finisherProc?.bonus ?? 0),
    synergyBonus,
    finisherProc,
  };
}

function buildStipulations(): MatchStipulation[] {
  const pool: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
  const pick = (n: number): StatKey[] => [...pool].sort(() => Math.random() - 0.5).slice(0, n);
  const r1 = pick(Math.random() < 0.5 ? 2 : 1);
  const r2 = pick(2);
  const r3 = pick(2);
  return [
    { roundNumber: 1, isTagTeam: false, stats: r1, title: `الجولة ١ · نزال فردي: ${r1.map((s) => STAT_AR[s]).join(' و ')}` },
    { roundNumber: 2, isTagTeam: true, stats: r2, title: `الجولة ٢ · مباراة زوجي: ${r2.map((s) => STAT_AR[s]).join(' و ')}` },
    { roundNumber: 3, isTagTeam: false, stats: r3, title: `جولة الحسم · نزال فاصل: ${r3.map((s) => STAT_AR[s]).join(' و ')}` },
  ];
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

const rooms = new Map<string, RoomState>();

function buildClientView(room: RoomState, role: 'host' | 'guest') {
  const me = role === 'host' ? room.host : room.guest;
  const opp = role === 'host' ? room.guest : room.host;
  const lastRaw = room.roundOutcomes[room.roundOutcomes.length - 1];

  const mappedLast = lastRaw
    ? {
        roundNumber: lastRaw.roundNumber,
        stipulation: lastRaw.stipulation,
        yourCards: role === 'host' ? lastRaw.hostCards : lastRaw.guestCards,
        opponentCards: role === 'host' ? lastRaw.guestCards : lastRaw.hostCards,
        yourSupportUsed: role === 'host' ? lastRaw.hostSupportUsed : lastRaw.guestSupportUsed,
        opponentSupportUsed: role === 'host' ? lastRaw.guestSupportUsed : lastRaw.hostSupportUsed,
        yourFinisherProc: role === 'host' ? lastRaw.hostFinisherProc : lastRaw.guestFinisherProc,
        opponentFinisherProc: role === 'host' ? lastRaw.guestFinisherProc : lastRaw.hostFinisherProc,
        yourSynergyBonus: role === 'host' ? lastRaw.hostSynergyBonus : lastRaw.guestSynergyBonus,
        opponentSynergyBonus: role === 'host' ? lastRaw.guestSynergyBonus : lastRaw.hostSynergyBonus,
        yourTotal: role === 'host' ? lastRaw.hostTotal : lastRaw.guestTotal,
        opponentTotal: role === 'host' ? lastRaw.guestTotal : lastRaw.hostTotal,
        winner:
          lastRaw.winner === 'draw'
            ? 'draw'
            : lastRaw.winner === role
              ? 'you'
              : 'opponent',
      }
    : null;

  return {
    code: room.code,
    role,
    phase: room.phase,
    currentRoundIdx: room.currentRoundIdx,
    stipulation: room.stipulations[room.currentRoundIdx],
    you: me
      ? {
          name: me.name,
          deck: me.deck,
          supports: me.supports,
          usedCardIds: me.usedCardIds,
          usedSupportIds: me.usedSupportIds,
          lockedIn: Boolean(me.lockedSelection),
          lockedCardIds: me.lockedSelection?.cardIds ?? [],
          lockedSupportId: me.lockedSelection?.supportId ?? null,
          score: me.score,
          rematchReady: me.rematchReady,
        }
      : null,
    opponent: opp
      ? {
          name: opp.name,
          connected: opp.connected,
          deckCount: opp.deck.length,
          usedCount: opp.usedCardIds.length,
          lockedIn: Boolean(opp.lockedSelection),
          score: opp.score,
          rematchReady: opp.rematchReady,
        }
      : null,
    latestOutcome: mappedLast,
  };
}

function broadcastRoom(room: RoomState) {
  if (room.host?.ws && room.host.ws.readyState === WebSocket.OPEN) {
    room.host.ws.send(JSON.stringify({ type: 'room:state', state: buildClientView(room, 'host') }));
  }
  if (room.guest?.ws && room.guest.ws.readyState === WebSocket.OPEN) {
    room.guest.ws.send(JSON.stringify({ type: 'room:state', state: buildClientView(room, 'guest') }));
  }
}

// =========================================================================
// PERSISTENT GLOBAL CHAT (TEXT + VOICE) & UNIVERSAL PLAYER REGISTRY
// =========================================================================

const PERSISTENT_DIR = path.join(__dirname, '.persistent-data');
const VOICE_DIR = path.join(PERSISTENT_DIR, 'voice');
const GLOBAL_CHAT_PATH = path.join(PERSISTENT_DIR, 'global-chat.json');
const PLAYERS_STORE_PATH = path.join(PERSISTENT_DIR, 'players-store.json');

try {
  fs.mkdirSync(VOICE_DIR, { recursive: true });
} catch {
  // Ignore directory creation failure
}

interface GlobalChatMessageServer {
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

interface RegisteredPlayerRecord {
  clientId: string;
  uid?: string | null;
  playerName: string;
  avatarTemplateId: string;
  isGuest: boolean;
  weekId: string;
  weeklyPoints: number;
  weeklyWins: number;
  weeklyBestStreak: number;
  rewardClaimedWeekIds: string[];
  lastSeenAt: number;
}

function getCurrentRumbleWeekIdServer(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getNextMondayResetTimestampServer(now: Date = new Date()): number {
  const day = now.getUTCDay();
  const daysUntilNextMonday = ((8 - day) % 7) || 7;
  return Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0,
    0
  );
}

const globalChatMessages: GlobalChatMessageServer[] = [];
const registeredPlayers = new Map<string, RegisteredPlayerRecord>();
const allConnectedSockets = new Set<WebSocket>();

function saveGlobalChatStore() {
  try {
    fs.mkdirSync(PERSISTENT_DIR, { recursive: true });
    fs.writeFileSync(GLOBAL_CHAT_PATH, JSON.stringify(globalChatMessages), 'utf-8');
  } catch {
    // Ignore write failure
  }
}

function savePlayersStore() {
  try {
    fs.mkdirSync(PERSISTENT_DIR, { recursive: true });
    fs.writeFileSync(
      PLAYERS_STORE_PATH,
      JSON.stringify(Array.from(registeredPlayers.values())),
      'utf-8'
    );
  } catch {
    // Ignore write failure
  }
}

function loadGlobalAndPlayersStores() {
  try {
    if (fs.existsSync(GLOBAL_CHAT_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GLOBAL_CHAT_PATH, 'utf-8'));
      if (Array.isArray(parsed)) {
        for (const m of parsed) {
          if (m && typeof m.id === 'string') globalChatMessages.push(m);
        }
      }
    }
  } catch {
    // Ignore corrupt chat file
  }

  try {
    if (fs.existsSync(PLAYERS_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(PLAYERS_STORE_PATH, 'utf-8'));
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (p && typeof p.clientId === 'string') {
            registeredPlayers.set(p.clientId, {
              ...p,
              rewardClaimedWeekIds: Array.isArray(p.rewardClaimedWeekIds)
                ? p.rewardClaimedWeekIds
                : [],
            });
          }
        }
      }
    }
  } catch {
    // Ignore corrupt players file
  }
}

loadGlobalAndPlayersStores();

function upsertRegisteredPlayer(params: {
  clientId: string;
  uid?: string | null;
  playerName?: string;
  avatarTemplateId?: string;
  isGuest?: boolean;
}) {
  const cid = String(params.clientId || '').trim();
  if (!cid) return null;
  const currentWeek = getCurrentRumbleWeekIdServer();
  const existing = registeredPlayers.get(cid);
  const cleanName = String(params.playerName || existing?.playerName || 'بطل الحلبة')
    .trim()
    .slice(0, 24) || 'بطل الحلبة';
  const cleanAvatar =
    typeof params.avatarTemplateId === 'string' && params.avatarTemplateId
      ? params.avatarTemplateId
      : existing?.avatarTemplateId || 'roman_reigns';

  const sameWeek = existing?.weekId === currentWeek;
  const updated: RegisteredPlayerRecord = {
    clientId: cid,
    uid: params.uid !== undefined ? params.uid : existing?.uid ?? null,
    playerName: cleanName,
    avatarTemplateId: cleanAvatar,
    isGuest: params.isGuest !== undefined ? params.isGuest : !params.uid && (existing?.isGuest ?? true),
    weekId: currentWeek,
    weeklyPoints: sameWeek ? existing?.weeklyPoints ?? 0 : 0,
    weeklyWins: sameWeek ? existing?.weeklyWins ?? 0 : 0,
    weeklyBestStreak: sameWeek ? existing?.weeklyBestStreak ?? 0 : 0,
    rewardClaimedWeekIds: existing?.rewardClaimedWeekIds ?? [],
    lastSeenAt: Date.now(),
  };
  registeredPlayers.set(cid, updated);
  savePlayersStore();
  return updated;
}

// =========================================================================
// TEAM BATTLEGROUND (TBG) SERVER-AUTHORITATIVE STATE (MAX 10 vs 10 + CHAT)
// =========================================================================

type TeamActivityStatus = 'HIGH' | 'MEDIUM' | 'LOW';

interface TbgBattleCard extends PlayerCard {
  charges: number; // 0..3 Red Charges
}

interface TbgBattleMember {
  clientId: string;
  name: string;
  avatarTemplateId?: string;
  isBot: boolean;
  attacksRemaining: number; // 5 attacks per battle
  pointsScored: number;
  cards: TbgBattleCard[]; // 5 random cards
  usedCardIds: string[]; // Attackers cannot reuse the same card in a battle
}

interface TbgBattleLog {
  id: string;
  attackerName: string;
  defenderName: string;
  side: 'A' | 'B';
  winner: 'attacker' | 'defender' | 'draw';
  points: number;
  timestamp: number;
}

interface TbgBattle {
  id: string;
  phase: 'PREP' | 'ATTACK' | 'FINISHED';
  prepEndsAt: number; // 5 hours prep window
  teamA: {
    teamId: string;
    name: string;
    isBot: boolean;
    points: number;
    members: TbgBattleMember[];
  };
  teamB: {
    teamId: string;
    name: string;
    isBot: boolean;
    points: number;
    members: TbgBattleMember[];
  };
  attackedTargetKeys: string[]; // `${targetMember.clientId}:${defenderCard.instanceId}`
  logs: TbgBattleLog[];
  rewardClaimedBy: string[];
  pointsSettled?: boolean;
}

interface TbgChatMsg {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  text: string;
  voiceUrl?: string;
  voiceDurationSec?: number;
  timestamp: number;
}

interface TbgTeamMember {
  clientId: string;
  name: string;
  avatarTemplateId?: string;
  joinedAt: number;
  teamSlotCards?: PlayerCard[];
  rosterPreview?: PlayerCard[];
}

interface TbgTeam {
  id: string;
  name: string;
  leaderId: string;
  coLeaderIds?: string[];
  maxSize: number; // up to 10
  status: 'LOBBY' | 'QUEUED' | 'IN_BATTLE';
  battleId: string | null;
  members: TbgTeamMember[];
  chat: TbgChatMsg[];
  createdAt: number;
  emblemTemplateId?: string;
  motto?: string;
  level?: number;
  tier?: TierId;
  powerOvr?: number;
  teamPoints?: number;
  battlesPlayed?: number;
  battlesWon?: number;
  lastActivityAt?: number;
}

const TBG_PREP_DURATION_MS = 5 * 60 * 60 * 1000; // 5 hours
const TBG_STORE_PATH = path.join(__dirname, '.tbg-store.json');
const tbgTeams = new Map<string, TbgTeam>();
const tbgBattles = new Map<string, TbgBattle>();
const tbgClientSockets = new Map<
  string,
  {
    ws: WebSocket;
    name: string;
    avatarTemplateId?: string;
    teamId: string | null;
    teamSlotCards?: PlayerCard[];
    rosterPreview?: PlayerCard[];
  }
>();

function sanitizeMemberCards(raw: unknown, maxLen: number): PlayerCard[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: PlayerCard[] = [];
  for (const item of raw.slice(0, maxLen)) {
    if (!item || typeof item !== 'object') continue;
    const rawCard = item as Partial<PlayerCard>;
    const tier = typeof rawCard.tier === 'string' && rawCard.tier in TIER_MULTIPLIERS ? rawCard.tier : 'brawler';
    const instanceId = typeof rawCard.instanceId === 'string' ? rawCard.instanceId.slice(0, 64) : '';
    const templateId = typeof rawCard.templateId === 'string' ? rawCard.templateId.slice(0, 48) : 'roman_reigns';
    if (!instanceId) continue;
    const customImg =
      typeof rawCard.customImageUrl === 'string' &&
      (rawCard.customImageUrl.startsWith('/assets/') || rawCard.customImageUrl.startsWith('/src/assets/'))
        ? rawCard.customImageUrl.slice(0, 220)
        : undefined;
    cleaned.push({
      instanceId,
      templateId,
      tier,
      level: Math.max(0, Math.min(200, Math.floor(Number(rawCard.level) || 0))),
      xp: Math.max(0, Math.floor(Number(rawCard.xp) || 0)),
      isPro: Boolean(rawCard.isPro),
      isPerfectPro: Boolean(rawCard.isPerfectPro),
      ...(customImg ? { customImageUrl: customImg } : {}),
    });
  }
  return cleaned;
}

function saveTbgStore() {
  try {
    const data = {
      teams: Array.from(tbgTeams.values()),
      battles: Array.from(tbgBattles.values()),
    };
    fs.writeFileSync(TBG_STORE_PATH, JSON.stringify(data), 'utf-8');
  } catch {
    // Ignore disk write failure
  }
}

function loadTbgStore() {
  try {
    if (fs.existsSync(TBG_STORE_PATH)) {
      const raw = fs.readFileSync(TBG_STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as { teams?: TbgTeam[]; battles?: TbgBattle[] };
      for (const team of parsed.teams ?? []) {
        if (team?.id) {
          tbgTeams.set(team.id, {
            ...team,
            teamPoints: team.teamPoints ?? 0,
            battlesPlayed: team.battlesPlayed ?? 0,
            battlesWon: team.battlesWon ?? 0,
            lastActivityAt: team.lastActivityAt ?? team.createdAt ?? Date.now(),
          });
        }
      }
      for (const battle of parsed.battles ?? []) {
        if (battle?.id) {
          battle.attackedTargetKeys = Array.isArray(battle.attackedTargetKeys)
            ? battle.attackedTargetKeys
            : [];
          for (const side of [battle.teamA, battle.teamB]) {
            for (const m of side.members ?? []) {
              m.usedCardIds = Array.isArray(m.usedCardIds) ? m.usedCardIds : [];
            }
          }
          tbgBattles.set(battle.id, battle);
        }
      }
    }
  } catch {
    // Ignore corrupt store
  }

  if (!tbgTeams.has('TM-ARAB1')) {
    const arabActive: TbgTeam = {
      id: 'TM-ARAB1',
      name: 'تيم عرب اكتيف',
      leaderId: 'arab_active_host',
      coLeaderIds: [],
      maxSize: 10,
      status: 'LOBBY',
      battleId: null,
      emblemTemplateId: 'aj_lee',
      motto: 'تحالف أبطال العرب نحو قمة السوبركارد',
      level: 5,
      tier: 'biomech',
      powerOvr: 295000,
      teamPoints: 0,
      battlesPlayed: 0,
      battlesWon: 0,
      lastActivityAt: Date.now(),
      members: [],
      chat: [
        {
          id: `sys_${Date.now()}`,
          senderId: 'system',
          senderName: 'النظام',
          text: 'أهلاً بكم في تيم عرب اكتيف! التيم مفتوح الآن لانضمام اللاعبين.',
          timestamp: Date.now(),
        },
      ],
      createdAt: Date.now(),
    };
    tbgTeams.set(arabActive.id, arabActive);
  } else {
    const arab = tbgTeams.get('TM-ARAB1')!;
    if (!Array.isArray(arab.coLeaderIds)) {
      arab.coLeaderIds = [];
    }
  }
  saveTbgStore();
}

loadTbgStore();

function getTeamActivityStatus(team: TbgTeam): TeamActivityStatus {
  const played = team.battlesPlayed ?? 0;
  const pts = team.teamPoints ?? 0;
  const recent = Date.now() - (team.lastActivityAt ?? team.createdAt) < 2 * 60 * 60 * 1000;
  if (played >= 3 || (recent && (played >= 1 || pts >= 300))) {
    return 'HIGH';
  }
  if (played >= 1 || pts > 0 || team.members.length >= 2) {
    return 'MEDIUM';
  }
  return 'LOW';
}

function getSortedRankedTeams(): Array<TbgTeam & { teamRank: number; activityStatus: TeamActivityStatus }> {
  const all = Array.from(tbgTeams.values()).sort((a, b) => {
    const ptsDiff = (b.teamPoints ?? 0) - (a.teamPoints ?? 0);
    if (ptsDiff !== 0) return ptsDiff;
    const winsDiff = (b.battlesWon ?? 0) - (a.battlesWon ?? 0);
    if (winsDiff !== 0) return winsDiff;
    return b.members.length - a.members.length;
  });
  return all.map((t, idx) => ({
    ...t,
    teamRank: idx + 1,
    activityStatus: getTeamActivityStatus(t),
  }));
}

function settleTbgBattlePointsOnce(battle: TbgBattle) {
  if (battle.pointsSettled) return;
  battle.pointsSettled = true;
  const teamADoc = tbgTeams.get(battle.teamA.teamId);
  const teamBDoc = tbgTeams.get(battle.teamB.teamId);
  const aWon = battle.teamA.points >= battle.teamB.points;
  const now = Date.now();
  if (teamADoc) {
    teamADoc.battlesPlayed = (teamADoc.battlesPlayed ?? 0) + 1;
    if (aWon) teamADoc.battlesWon = (teamADoc.battlesWon ?? 0) + 1;
    teamADoc.teamPoints = (teamADoc.teamPoints ?? 0) + (aWon ? 500 : 150);
    teamADoc.lastActivityAt = now;
  }
  if (teamBDoc) {
    teamBDoc.battlesPlayed = (teamBDoc.battlesPlayed ?? 0) + 1;
    if (!aWon) teamBDoc.battlesWon = (teamBDoc.battlesWon ?? 0) + 1;
    teamBDoc.teamPoints = (teamBDoc.teamPoints ?? 0) + (!aWon ? 500 : 150);
    teamBDoc.lastActivityAt = now;
  }
}

const TBG_TIER_POOL: TierId[] = [
  'brawler',
  'swarm',
  'biomech',
  'behemoth',
  'forged',
  'titan',
  'wrestlemania',
];

function dealRandomFiveTbgCards(initialCharges = 0): TbgBattleCard[] {
  const tplIds = Object.keys(WRESTLER_META);
  const picked = [...tplIds].sort(() => Math.random() - 0.5).slice(0, 5);
  // Mix weak and strong cards ("منهم واحد قوي وواحد ضعيف")
  const mixTiers: TierId[] = ['brawler', 'swarm', 'biomech', 'behemoth', 'titan'];
  const shuffledTiers = [...mixTiers].sort(() => Math.random() - 0.5);

  return picked.map((tplId, idx) => {
    const tier =
      Math.random() < 0.22
        ? TBG_TIER_POOL[Math.floor(Math.random() * TBG_TIER_POOL.length)]
        : shuffledTiers[idx % shuffledTiers.length];
    const charges =
      initialCharges > 0 ? Math.min(3, Math.max(0, initialCharges + (Math.random() < 0.35 ? 1 : 0))) : 0;
    return {
      instanceId: `tbg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}_${idx}`,
      templateId: tplId,
      tier,
      level: Math.floor(Math.random() * 6),
      xp: 0,
      isPro: false,
      isPerfectPro: false,
      charges,
    };
  });
}

function getChargeMultiplier(charges: number): number {
  if (charges <= 0) return 0.52; // Weak until charged with Red Charges!
  if (charges === 1) return 0.78;
  if (charges === 2) return 1.04;
  return 1.32; // Full 3/3 Red Charge max boost!
}

function computeTbgCardScore(card: TbgBattleCard, stats: StatKey[]): number {
  const base = computeCardStats(card);
  const chargeMult = getChargeMultiplier(card.charges);
  return Math.round(stats.reduce((sum, k) => sum + base[k] * chargeMult, 0));
}

function buildBotTeamMembers(count: number): TbgBattleMember[] {
  const botNames = [
    'قائد الحديد',
    'الصقر الذهبي',
    'أسطورة الحلبة',
    'نمر السماكداون',
    'المدمر الصامت',
    'عاصفة الراو',
    'بطل الإقصاء',
    'فارس الحزام',
    'بطل الظل',
    'ساحق الحبال',
  ];
  return Array.from({ length: count }, (_, idx) => ({
    clientId: `bot_${idx + 1}_${Date.now().toString(36)}`,
    name: `${botNames[idx % botNames.length]} (كمبيوتر)`,
    isBot: true,
    attacksRemaining: 5,
    pointsScored: 0,
    cards: dealRandomFiveTbgCards(Math.random() < 0.5 ? 1 : 2),
    usedCardIds: [],
  }));
}

function createTbgBattle(teamA: TbgTeam, teamB: TbgTeam | null): TbgBattle {
  const id = `TB_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const botCount = Math.max(2, Math.min(10, teamA.members.length + (teamA.members.length < 3 ? 1 : 0)));

  const battle: TbgBattle = {
    id,
    phase: 'ATTACK',
    prepEndsAt: Date.now() + TBG_PREP_DURATION_MS,
    teamA: {
      teamId: teamA.id,
      name: teamA.name,
      isBot: false,
      points: 0,
      members: teamA.members.map((m) => ({
        clientId: m.clientId,
        name: m.name,
        avatarTemplateId: m.avatarTemplateId,
        isBot: false,
        attacksRemaining: 5,
        pointsScored: 0,
        cards: dealRandomFiveTbgCards(0),
        usedCardIds: [],
      })),
    },
    teamB: teamB
      ? {
          teamId: teamB.id,
          name: teamB.name,
          isBot: false,
          points: 0,
          members: teamB.members.map((m) => ({
            clientId: m.clientId,
            name: m.name,
            avatarTemplateId: m.avatarTemplateId,
            isBot: false,
            attacksRemaining: 5,
            pointsScored: 0,
            cards: dealRandomFiveTbgCards(0),
            usedCardIds: [],
          })),
        }
      : {
          teamId: `BOT_${id}`,
          name: 'تحالف الحلبة الآلي (كمبيوتر مؤقت)',
          isBot: true,
          points: 0,
          members: buildBotTeamMembers(botCount),
        },
    attackedTargetKeys: [],
    logs: [],
    rewardClaimedBy: [],
    pointsSettled: false,
  };

  tbgBattles.set(id, battle);
  teamA.status = 'IN_BATTLE';
  teamA.battleId = id;
  teamA.lastActivityAt = Date.now();
  if (teamB) {
    teamB.status = 'IN_BATTLE';
    teamB.battleId = id;
    teamB.lastActivityAt = Date.now();
  }
  return battle;
}

function buildTbgLobbySnapshot() {
  return getSortedRankedTeams().map((t) => ({
    id: t.id,
    name: t.name,
    leaderId: t.leaderId,
    coLeaderIds: t.coLeaderIds ?? [],
    maxSize: t.maxSize,
    memberCount: t.members.length,
    status: t.status,
    emblemTemplateId: t.emblemTemplateId || 'roman_reigns',
    motto: t.motto || 'قوة وسيطرة على حلبة السوبركارد',
    level: t.level || 1,
    tier: t.tier || 'brawler',
    powerOvr: t.powerOvr || 0,
    teamPoints: t.teamPoints ?? 0,
    teamRank: t.teamRank,
    battlesPlayed: t.battlesPlayed ?? 0,
    battlesWon: t.battlesWon ?? 0,
    activityStatus: t.activityStatus,
    members: t.members.map((m) => ({
      clientId: m.clientId,
      name: m.name,
      avatarTemplateId: m.avatarTemplateId,
      teamSlotCards: m.teamSlotCards ?? [],
      rosterPreview: m.rosterPreview ?? [],
    })),
  }));
}

function buildGlobalLeaderboardPayload() {
  const weekId = getCurrentRumbleWeekIdServer();
  const weekEndsAt = getNextMondayResetTimestampServer();
  const rankedTeams = getSortedRankedTeams();
  const teamMetaMap = new Map<
    string,
    { teamId: string; teamName: string; teamRank: number; teamPoints: number; activityStatus: TeamActivityStatus }
  >();
  for (const rt of rankedTeams) {
    for (const m of rt.members) {
      teamMetaMap.set(m.clientId, {
        teamId: rt.id,
        teamName: rt.name,
        teamRank: rt.teamRank,
        teamPoints: rt.teamPoints ?? 0,
        activityStatus: rt.activityStatus,
      });
    }
  }

  const players = Array.from(registeredPlayers.values())
    .map((p) => {
      const sameWeek = p.weekId === weekId;
      const tMeta = teamMetaMap.get(p.clientId);
      const pts = sameWeek ? p.weeklyPoints : 0;
      return {
        weekId,
        uid: p.uid || p.clientId,
        clientId: p.clientId,
        playerName: p.playerName,
        avatarTemplateId: p.avatarTemplateId || 'roman_reigns',
        points: pts,
        wins: sameWeek ? p.weeklyWins : 0,
        bestStreak: sameWeek ? p.weeklyBestStreak : 0,
        rewardClaimed: p.rewardClaimedWeekIds.includes(weekId),
        isGuest: p.isGuest,
        teamId: tMeta?.teamId ?? null,
        teamName: tMeta?.teamName ?? null,
        teamRank: tMeta?.teamRank ?? null,
        isRanked: pts > 0,
      };
    })
    .sort((a, b) => {
      const aAct = a.points > 0 ? 1 : 0;
      const bAct = b.points > 0 ? 1 : 0;
      if (aAct !== bAct) return bAct - aAct;
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.bestStreak - a.bestStreak;
    });

  const teams = rankedTeams.map((t) => ({
    id: t.id,
    name: t.name,
    teamRank: t.teamRank,
    teamPoints: t.teamPoints ?? 0,
    activityStatus: t.activityStatus,
    battlesPlayed: t.battlesPlayed ?? 0,
    battlesWon: t.battlesWon ?? 0,
    emblemTemplateId: t.emblemTemplateId || 'roman_reigns',
    members: t.members.map((m) => ({
      clientId: m.clientId,
      name: m.name,
      avatarTemplateId: m.avatarTemplateId || 'roman_reigns',
    })),
  }));

  return { weekId, weekEndsAt, players, teams };
}

function broadcastAllSockets(payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const sock of allConnectedSockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

function buildTbgStateForClient(clientId: string) {
  const client = tbgClientSockets.get(clientId);
  const team = client?.teamId ? tbgTeams.get(client.teamId) ?? null : null;
  let battle = team?.battleId ? tbgBattles.get(team.battleId) ?? null : null;

  if (battle && battle.phase === 'PREP' && Date.now() >= battle.prepEndsAt) {
    battle.phase = 'ATTACK';
  }

  let viewBattle = null;
  if (battle && team) {
    const mySide: 'A' | 'B' = battle.teamA.teamId === team.id ? 'A' : 'B';
    const yourTeam = mySide === 'A' ? battle.teamA : battle.teamB;
    const oppTeam = mySide === 'A' ? battle.teamB : battle.teamA;
    viewBattle = {
      id: battle.id,
      phase: battle.phase,
      prepEndsAt: battle.prepEndsAt,
      mySide,
      yourTeam,
      opponentTeam: oppTeam,
      attackedTargetKeys: battle.attackedTargetKeys ?? [],
      logs: battle.logs.slice(-20),
      rewardClaimed: battle.rewardClaimedBy.includes(clientId),
    };
  }

  const rankedTeams = getSortedRankedTeams();
  const rankedMyTeam = team ? rankedTeams.find((r) => r.id === team.id) : null;

  return {
    teams: buildTbgLobbySnapshot(),
    myTeam: team
      ? {
          id: team.id,
          name: team.name,
          leaderId: team.leaderId,
          coLeaderIds: team.coLeaderIds ?? [],
          maxSize: team.maxSize,
          status: team.status,
          battleId: team.battleId,
          emblemTemplateId: team.emblemTemplateId || 'roman_reigns',
          motto: team.motto || 'قوة وسيطرة على حلبة السوبركارد',
          level: team.level || 1,
          tier: team.tier || 'brawler',
          powerOvr: team.powerOvr || 0,
          teamPoints: team.teamPoints ?? 0,
          teamRank: rankedMyTeam?.teamRank ?? 1,
          battlesPlayed: team.battlesPlayed ?? 0,
          battlesWon: team.battlesWon ?? 0,
          activityStatus: rankedMyTeam?.activityStatus ?? getTeamActivityStatus(team),
          members: team.members,
          chat: team.chat.slice(-40),
        }
      : null,
    battle: viewBattle,
  };
}

function broadcastTbgAll() {
  saveTbgStore();
  for (const [cid, entry] of tbgClientSockets.entries()) {
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(JSON.stringify({ type: 'tbg:state', state: buildTbgStateForClient(cid) }));
    }
  }
}

// =========================================================================
// CHAMPIONS LEAGUE PENALTY SHOOTOUT (ONLINE 1v1)
// =========================================================================

interface UclLockedAction {
  zone: number; // 0..5
  cardTemplateId: string;
  cardTier: TierId;
  role: 'shooter' | 'keeper';
}

interface UclPlayerSlot {
  clientId: string;
  name: string;
  avatarTemplateId?: string;
  ws: WebSocket | null;
  connected: boolean;
  goals: number;
  kicks: boolean[];
  usedShooterIds: string[];
  lockedAction: UclLockedAction | null;
  rematchReady: boolean;
}

interface UclKickOutcome {
  kickNumber: number;
  shooterRole: 'host' | 'guest';
  shooterName: string;
  shooterCardTemplateId: string;
  shooterCardTier: TierId;
  shooterZone: number;
  keeperName: string;
  keeperCardTemplateId: string;
  keeperCardTier: TierId;
  keeperZone: number;
  isGoal: boolean;
  isSuddenDeath: boolean;
}

interface UclRoomState {
  code: string;
  phase: 'WAITING' | 'KICKING' | 'KICK_RESULT' | 'MATCH_OVER';
  kickNumber: number;
  currentShooter: 'host' | 'guest';
  host: UclPlayerSlot | null;
  guest: UclPlayerSlot | null;
  lastKick: UclKickOutcome | null;
  winnerRole: 'host' | 'guest' | null;
  createdAt: number;
}

const uclRooms = new Map<string, UclRoomState>();

function evaluateUclWinner(room: UclRoomState): 'host' | 'guest' | null {
  if (!room.host || !room.guest) return null;
  const hLen = room.host.kicks.length;
  const gLen = room.guest.kicks.length;

  // Standard 5-kick phase (with mathematical early clinch check)
  if (hLen <= 5 && gLen <= 5) {
    const hRem = 5 - hLen;
    const gRem = 5 - gLen;
    if (room.host.goals > room.guest.goals + gRem) return 'host';
    if (room.guest.goals > room.host.goals + hRem) return 'guest';
    if (hLen === 5 && gLen === 5) {
      if (room.host.goals > room.guest.goals) return 'host';
      if (room.guest.goals > room.host.goals) return 'guest';
      return null; // Tied 5-5 -> enters Sudden Death
    }
    return null;
  }

  // Sudden Death: both sides take equal kicks per pair; first lead after a completed pair wins
  if (hLen === gLen) {
    if (room.host.goals > room.guest.goals) return 'host';
    if (room.guest.goals > room.host.goals) return 'guest';
  }
  return null;
}

function buildUclClientView(room: UclRoomState, role: 'host' | 'guest') {
  const me = role === 'host' ? room.host : room.guest;
  const opp = role === 'host' ? room.guest : room.host;
  const isMyTurnToShoot = room.currentShooter === role;

  return {
    code: room.code,
    role,
    phase: room.phase,
    kickNumber: room.kickNumber,
    currentShooter: room.currentShooter,
    isMyTurnToShoot,
    isSuddenDeath: room.kickNumber > 10,
    you: me
      ? {
          name: me.name,
          avatarTemplateId: me.avatarTemplateId,
          goals: me.goals,
          kicks: me.kicks,
          usedShooterIds: me.usedShooterIds,
          lockedIn: Boolean(me.lockedAction),
          rematchReady: me.rematchReady,
        }
      : null,
    opponent: opp
      ? {
          name: opp.name,
          avatarTemplateId: opp.avatarTemplateId,
          connected: opp.connected,
          goals: opp.goals,
          kicks: opp.kicks,
          lockedIn: Boolean(opp.lockedAction),
          rematchReady: opp.rematchReady,
        }
      : null,
    lastKick: room.lastKick,
    winner:
      room.winnerRole === null
        ? null
        : room.winnerRole === role
          ? 'you'
          : 'opponent',
  };
}

function broadcastUclRoom(room: UclRoomState) {
  if (room.host?.ws && room.host.ws.readyState === WebSocket.OPEN) {
    room.host.ws.send(JSON.stringify({ type: 'ucl:state', state: buildUclClientView(room, 'host') }));
  }
  if (room.guest?.ws && room.guest.ws.readyState === WebSocket.OPEN) {
    room.guest.ws.send(JSON.stringify({ type: 'ucl:state', state: buildUclClientView(room, 'guest') }));
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size, activeUclRooms: uclRooms.size });
  });

  app.get('/api/global-chat', (_req, res) => {
    res.json({ messages: globalChatMessages });
  });

  app.post('/api/global-chat/voice', (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Missing audioBase64' });
        return;
      }
      const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Audio payload out of bounds' });
        return;
      }
      const lowerMime = String(mimeType || 'audio/webm').toLowerCase();
      const ext = lowerMime.includes('ogg')
        ? 'ogg'
        : lowerMime.includes('mp4') || lowerMime.includes('m4a')
          ? 'm4a'
          : lowerMime.includes('wav')
            ? 'wav'
            : 'webm';
      const fileName = `voice_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      fs.mkdirSync(VOICE_DIR, { recursive: true });
      fs.writeFileSync(path.join(VOICE_DIR, fileName), buf);
      res.json({ voiceUrl: `/api/voice/${fileName}` });
    } catch {
      res.status(500).json({ error: 'Failed to save voice recording' });
    }
  });

  app.get('/api/voice/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).end();
      return;
    }
    const filePath = path.join(VOICE_DIR, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    const contentType =
      ext === '.ogg'
        ? 'audio/ogg'
        : ext === '.m4a' || ext === '.mp4'
          ? 'audio/mp4'
          : ext === '.wav'
            ? 'audio/wav'
            : 'audio/webm';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(filePath).pipe(res);
  });

  app.get('/api/rumble-leaderboard', (_req, res) => {
    res.json(buildGlobalLeaderboardPayload());
  });

  wss.on('connection', (ws) => {
    allConnectedSockets.add(ws);
    let boundRoomCode: string | null = null;
    let boundUclCode: string | null = null;
    let boundClientId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'room:create') {
          let code = generateRoomCode();
          while (rooms.has(code)) code = generateRoomCode();

          const room: RoomState = {
            code,
            phase: 'WAITING',
            currentRoundIdx: 0,
            stipulations: buildStipulations(),
            host: {
              clientId: String(msg.clientId),
              name: String(msg.playerName || 'اللاعب ١').slice(0, 24),
              deck: Array.isArray(msg.deck) ? msg.deck.slice(0, 4) : [],
              supports: Array.isArray(msg.supports) ? msg.supports.slice(0, 2) : [],
              ws,
              connected: true,
              lockedSelection: null,
              usedCardIds: [],
              usedSupportIds: [],
              score: 0,
              rematchReady: false,
            },
            guest: null,
            roundOutcomes: [],
            createdAt: Date.now(),
          };
          rooms.set(code, room);
          boundRoomCode = code;
          boundClientId = String(msg.clientId);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'room:join') {
          const code = String(msg.code || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'كود الغرفة غير صحيح أو انتهت الجلسة.' }));
            return;
          }

          const cid = String(msg.clientId);
          // Reconnect check
          if (room.host?.clientId === cid) {
            room.host.ws = ws;
            room.host.connected = true;
            boundRoomCode = code;
            boundClientId = cid;
            broadcastRoom(room);
            return;
          }
          if (room.guest?.clientId === cid) {
            room.guest.ws = ws;
            room.guest.connected = true;
            boundRoomCode = code;
            boundClientId = cid;
            broadcastRoom(room);
            return;
          }

          if (room.guest) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'الغرفة مكتملة بالفعل (لاعبان).' }));
            return;
          }

          room.guest = {
            clientId: cid,
            name: String(msg.playerName || 'اللاعب ٢').slice(0, 24),
            deck: Array.isArray(msg.deck) ? msg.deck.slice(0, 4) : [],
            supports: Array.isArray(msg.supports) ? msg.supports.slice(0, 2) : [],
            ws,
            connected: true,
            lockedSelection: null,
            usedCardIds: [],
            usedSupportIds: [],
            score: 0,
            rematchReady: false,
          };
          room.phase = 'SELECTING';
          boundRoomCode = code;
          boundClientId = cid;
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'round:pick') {
          const room = rooms.get(String(msg.code || '').toUpperCase());
          if (!room || room.phase !== 'SELECTING' || !room.host || !room.guest) return;

          const cid = String(msg.clientId);
          const slot = room.host.clientId === cid ? room.host : room.guest.clientId === cid ? room.guest : null;
          if (!slot || slot.lockedSelection) return;

          const stip = room.stipulations[room.currentRoundIdx];
          const required = stip.isTagTeam ? 2 : 1;
          const cardIds: string[] = Array.isArray(msg.cardIds) ? msg.cardIds : [];
          const validCards = cardIds.filter(
            (id) => slot.deck.some((c) => c.instanceId === id) && !slot.usedCardIds.includes(id)
          );
          if (new Set(validCards).size !== required) return;

          const supId: string | null =
            typeof msg.supportId === 'string' &&
            slot.supports.some((s) => s.id === msg.supportId) &&
            !slot.usedSupportIds.includes(msg.supportId)
              ? msg.supportId
              : null;

          slot.lockedSelection = { cardIds: validCards, supportId: supId };

          // Resolve round when BOTH players have locked in
          if (room.host.lockedSelection && room.guest.lockedSelection) {
            const hSel = room.host.lockedSelection;
            const gSel = room.guest.lockedSelection;

            const hCards = hSel.cardIds
              .map((id) => room.host!.deck.find((c) => c.instanceId === id))
              .filter((c): c is PlayerCard => Boolean(c));
            const gCards = gSel.cardIds
              .map((id) => room.guest!.deck.find((c) => c.instanceId === id))
              .filter((c): c is PlayerCard => Boolean(c));

            const hSup = hSel.supportId
              ? room.host.supports.find((s) => s.id === hSel.supportId)
              : undefined;
            const gSup = gSel.supportId
              ? room.guest.supports.find((s) => s.id === gSel.supportId)
              : undefined;

            const hRes = computeSideScore(hCards, stip.stats, hSup, stip.isTagTeam);
            const gRes = computeSideScore(gCards, stip.stats, gSup, stip.isTagTeam);

            const winner: RoundOutcome['winner'] =
              hRes.total > gRes.total ? 'host' : gRes.total > hRes.total ? 'guest' : 'draw';

            if (winner === 'host') room.host.score += 1;
            if (winner === 'guest') room.guest.score += 1;

            room.host.usedCardIds.push(...hSel.cardIds);
            room.guest.usedCardIds.push(...gSel.cardIds);
            if (hSel.supportId) room.host.usedSupportIds.push(hSel.supportId);
            if (gSel.supportId) room.guest.usedSupportIds.push(gSel.supportId);

            room.host.lockedSelection = null;
            room.guest.lockedSelection = null;

            room.roundOutcomes.push({
              roundNumber: stip.roundNumber,
              stipulation: stip,
              hostCards: hCards,
              guestCards: gCards,
              hostSupportUsed: hSup,
              guestSupportUsed: gSup,
              hostFinisherProc: hRes.finisherProc,
              guestFinisherProc: gRes.finisherProc,
              hostSynergyBonus: hRes.synergyBonus,
              guestSynergyBonus: gRes.synergyBonus,
              hostTotal: hRes.total,
              guestTotal: gRes.total,
              winner,
            });

            room.phase = 'ROUND_RESULT';
          }

          broadcastRoom(room);
          return;
        }

        if (msg.type === 'round:next') {
          const room = rooms.get(String(msg.code || '').toUpperCase());
          if (!room || room.phase !== 'ROUND_RESULT' || !room.host || !room.guest) return;

          const matchDone =
            room.host.score >= 2 || room.guest.score >= 2 || room.currentRoundIdx >= 2;
          if (matchDone) {
            room.phase = 'MATCH_OVER';
          } else {
            room.currentRoundIdx += 1;
            room.phase = 'SELECTING';
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'room:rematch') {
          const room = rooms.get(String(msg.code || '').toUpperCase());
          if (!room || !room.host || !room.guest) return;
          const cid = String(msg.clientId);
          const slot = room.host.clientId === cid ? room.host : room.guest.clientId === cid ? room.guest : null;
          if (!slot) return;

          if (Array.isArray(msg.deck)) slot.deck = msg.deck.slice(0, 4);
          if (Array.isArray(msg.supports)) slot.supports = msg.supports.slice(0, 2);
          slot.rematchReady = true;

          if (room.host.rematchReady && room.guest.rematchReady) {
            room.phase = 'SELECTING';
            room.currentRoundIdx = 0;
            room.stipulations = buildStipulations();
            room.roundOutcomes = [];
            for (const p of [room.host, room.guest]) {
              p.score = 0;
              p.usedCardIds = [];
              p.usedSupportIds = [];
              p.lockedSelection = null;
              p.rematchReady = false;
            }
          }
          broadcastRoom(room);
          return;
        }

        // =================================================================
        // UNIVERSAL PLAYER SYNC, RUMBLE LEADERBOARD & PERSISTENT GLOBAL CHAT
        // =================================================================
        if (msg.type === 'player:sync') {
          const cid = String(msg.clientId || '').trim();
          if (!cid) return;
          boundClientId = cid;
          const rec = upsertRegisteredPlayer({
            clientId: cid,
            uid: typeof msg.uid === 'string' && msg.uid ? msg.uid : null,
            playerName: typeof msg.playerName === 'string' ? msg.playerName : undefined,
            avatarTemplateId:
              typeof msg.avatarTemplateId === 'string' ? msg.avatarTemplateId : undefined,
            isGuest: !msg.uid,
          });
          if (rec && typeof msg.weeklyPoints === 'number' && msg.weeklyPoints > rec.weeklyPoints) {
            rec.weeklyPoints = msg.weeklyPoints;
            rec.weeklyWins = Math.max(rec.weeklyWins, Number(msg.weeklyWins) || 0);
            rec.weeklyBestStreak = Math.max(rec.weeklyBestStreak, Number(msg.weeklyBestStreak) || 0);
            savePlayersStore();
          }
          ws.send(JSON.stringify({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() }));
          ws.send(JSON.stringify({ type: 'global:chat_history', messages: globalChatMessages }));
          return;
        }

        if (msg.type === 'rumble:submit_score') {
          const cid = String(msg.clientId || '').trim();
          if (!cid) return;
          const rec = upsertRegisteredPlayer({
            clientId: cid,
            uid: typeof msg.uid === 'string' && msg.uid ? msg.uid : null,
            playerName: typeof msg.playerName === 'string' ? msg.playerName : undefined,
            avatarTemplateId:
              typeof msg.avatarTemplateId === 'string' ? msg.avatarTemplateId : undefined,
            isGuest: !msg.uid,
          });
          if (rec) {
            const pts = Math.max(0, Number(msg.points) || 0);
            const wins = Math.max(0, Number(msg.wins) || 0);
            const streak = Math.max(0, Number(msg.bestStreak) || 0);
            if (pts >= rec.weeklyPoints) rec.weeklyPoints = pts;
            if (wins >= rec.weeklyWins) rec.weeklyWins = wins;
            if (streak >= rec.weeklyBestStreak) rec.weeklyBestStreak = streak;
            savePlayersStore();
            broadcastAllSockets({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() });
          }
          return;
        }

        if (msg.type === 'rumble:claim_reward') {
          const cid = String(msg.clientId || '').trim();
          const weekId = String(msg.weekId || getCurrentRumbleWeekIdServer());
          const rec = cid ? registeredPlayers.get(cid) : null;
          if (rec && !rec.rewardClaimedWeekIds.includes(weekId)) {
            rec.rewardClaimedWeekIds.push(weekId);
            savePlayersStore();
            broadcastAllSockets({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() });
          }
          return;
        }

        if (msg.type === 'global:chat_send') {
          const cid = String(msg.clientId || '').trim();
          if (!cid) return;
          const text = String(msg.text || '').trim().slice(0, 500);
          const voiceUrl =
            typeof msg.voiceUrl === 'string' && msg.voiceUrl.startsWith('/api/voice/')
              ? msg.voiceUrl
              : undefined;
          const voiceDurationSec =
            typeof msg.voiceDurationSec === 'number' && msg.voiceDurationSec > 0
              ? Math.round(msg.voiceDurationSec)
              : undefined;
          if (!text && !voiceUrl) return;

          const pName = String(msg.playerName || 'بطل الحلبة').trim().slice(0, 24) || 'بطل الحلبة';
          const pAvatar =
            typeof msg.playerAvatar === 'string' && msg.playerAvatar ? msg.playerAvatar : 'roman_reigns';

          upsertRegisteredPlayer({
            clientId: cid,
            uid: typeof msg.uid === 'string' && msg.uid ? msg.uid : null,
            playerName: pName,
            avatarTemplateId: pAvatar,
            isGuest: !msg.uid,
          });

          const rankedTeams = getSortedRankedTeams();
          const memberTeam = rankedTeams.find((t) => t.members.some((m) => m.clientId === cid));

          const chatMsg: GlobalChatMessageServer = {
            id: `gc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            senderClientId: cid,
            senderName: pName,
            senderAvatar: pAvatar,
            teamName: memberTeam?.name,
            teamRank: memberTeam?.teamRank,
            text,
            voiceUrl,
            voiceDurationSec,
            timestamp: Date.now(),
          };
          // NEVER trim or erase persistent global chat history!
          globalChatMessages.push(chatMsg);
          saveGlobalChatStore();
          broadcastAllSockets({ type: 'global:chat_new', message: chatMsg });
          return;
        }

        // =================================================================
        // TEAM BATTLEGROUND (TBG) MESSAGE HANDLERS
        // =================================================================
        if (typeof msg.type === 'string' && msg.type.startsWith('tbg:')) {
          const cid = String(msg.clientId || '');
          const pName = String(msg.playerName || 'بطل الحلبة').slice(0, 24);
          const pAvatar =
            typeof msg.playerAvatar === 'string' && msg.playerAvatar ? msg.playerAvatar : undefined;
          if (!cid) return;
          upsertRegisteredPlayer({
            clientId: cid,
            playerName: pName,
            avatarTemplateId: pAvatar,
          });

          const incomingSlotCards = sanitizeMemberCards(msg.teamSlotCards, 3);
          const incomingRosterPreview = sanitizeMemberCards(msg.rosterPreview, 40);

          if (!tbgClientSockets.has(cid)) {
            let existingTeamId: string | null = null;
            for (const team of tbgTeams.values()) {
              const member = team.members.find((m) => m.clientId === cid);
              if (member) {
                existingTeamId = team.id;
                member.name = pName;
                if (pAvatar) member.avatarTemplateId = pAvatar;
                if (incomingSlotCards) member.teamSlotCards = incomingSlotCards;
                if (incomingRosterPreview) member.rosterPreview = incomingRosterPreview;
                break;
              }
            }
            tbgClientSockets.set(cid, {
              ws,
              name: pName,
              avatarTemplateId: pAvatar,
              teamId: existingTeamId,
              teamSlotCards: incomingSlotCards,
              rosterPreview: incomingRosterPreview,
            });
          } else {
            const cEntry = tbgClientSockets.get(cid)!;
            cEntry.ws = ws;
            if (msg.playerName) cEntry.name = pName;
            if (pAvatar) cEntry.avatarTemplateId = pAvatar;
            if (incomingSlotCards) cEntry.teamSlotCards = incomingSlotCards;
            if (incomingRosterPreview) cEntry.rosterPreview = incomingRosterPreview;
            if (cEntry.teamId && tbgTeams.has(cEntry.teamId)) {
              const member = tbgTeams.get(cEntry.teamId)!.members.find((m) => m.clientId === cid);
              if (member) {
                member.name = cEntry.name;
                if (pAvatar) member.avatarTemplateId = pAvatar;
                if (incomingSlotCards) member.teamSlotCards = incomingSlotCards;
                if (incomingRosterPreview) member.rosterPreview = incomingRosterPreview;
              }
            }
          }

          if (msg.type === 'tbg:hello') {
            if (incomingSlotCards || incomingRosterPreview) {
              saveTbgStore();
            }
            ws.send(JSON.stringify({ type: 'tbg:state', state: buildTbgStateForClient(cid) }));
            return;
          }

          if (msg.type === 'tbg:create_team') {
            const prevTid = tbgClientSockets.get(cid)?.teamId;
            if (prevTid && tbgTeams.has(prevTid)) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'أنت منضم بالفعل لفريق! غادر فريقك الحالي أولاً قبل إنشاء فريق جديد.',
                })
              );
              return;
            }

            const customId = typeof msg.teamId === 'string' && msg.teamId.startsWith('TM-') ? msg.teamId : null;
            const teamId = customId && !tbgTeams.has(customId) ? customId : `TM-${generateRoomCode()}`;
            const rawMax = Number(msg.maxSize) || 10;
            const maxSize = Math.max(2, Math.min(10, rawMax));
            const teamName = String(msg.teamName || `فريق ${pName}`).trim().slice(0, 28) || `فريق ${pName}`;
            const emblemTemplateId = typeof msg.emblemTemplateId === 'string' ? msg.emblemTemplateId : 'roman_reigns';
            const motto = typeof msg.motto === 'string' ? msg.motto.slice(0, 60) : 'قوة وسيطرة على حلبة السوبركارد';
            const level = Number(msg.level) || 1;
            const tier = typeof msg.tier === 'string' ? (msg.tier as TierId) : 'brawler';
            const powerOvr = Number(msg.powerOvr) || 0;
            const cEntry = tbgClientSockets.get(cid);

            const team: TbgTeam = {
              id: teamId,
              name: teamName,
              leaderId: cid,
              coLeaderIds: [],
              maxSize,
              status: 'LOBBY',
              battleId: null,
              emblemTemplateId,
              motto,
              level,
              tier,
              powerOvr,
              members: [
                {
                  clientId: cid,
                  name: pName,
                  avatarTemplateId: cEntry?.avatarTemplateId,
                  joinedAt: Date.now(),
                  teamSlotCards: incomingSlotCards ?? cEntry?.teamSlotCards ?? [],
                  rosterPreview: incomingRosterPreview ?? cEntry?.rosterPreview ?? [],
                },
              ],
              chat: [
                {
                  id: `sys_${Date.now()}`,
                  senderId: 'system',
                  senderName: 'النظام',
                  text: `تم إنشاء فريق "${teamName}" (الحد الأقصى ${maxSize} لاعبين).`,
                  timestamp: Date.now(),
                },
              ],
              createdAt: Date.now(),
            };
            tbgTeams.set(teamId, team);
            tbgClientSockets.get(cid)!.teamId = teamId;
            broadcastTbgAll();
            ws.send(JSON.stringify({ type: 'tbg:created_team_ack', teamId }));
            return;
          }

          if (msg.type === 'tbg:toggle_co_leader') {
            const teamId = String(msg.teamId || '');
            const targetClientId = String(msg.targetClientId || '');
            const targetTeam = tbgTeams.get(teamId);
            if (targetTeam && targetTeam.leaderId === cid && targetClientId !== cid) {
              const targetMember = targetTeam.members.find((m) => m.clientId === targetClientId);
              if (targetMember) {
                const list = Array.isArray(targetTeam.coLeaderIds) ? [...targetTeam.coLeaderIds] : [];
                const already = list.includes(targetClientId);
                targetTeam.coLeaderIds = already
                  ? list.filter((id) => id !== targetClientId)
                  : [...list, targetClientId];
                targetTeam.chat.push({
                  id: `colead_${Date.now()}`,
                  senderId: 'system',
                  senderName: 'النظام',
                  text: already
                    ? `تم إلغاء صلاحية المساعد عن ${targetMember.name}.`
                    : `قام قائد الفريق بتعيين ${targetMember.name} مساعداً للقائد!`,
                  timestamp: Date.now(),
                });
                broadcastTbgAll();
              }
            }
            return;
          }

          if (msg.type === 'tbg:transfer_leadership') {
            const teamId = String(msg.teamId || '');
            const targetClientId = String(msg.targetClientId || '');
            const targetTeam = tbgTeams.get(teamId);
            if (targetTeam) {
              if (targetTeam.leaderId === cid) {
                const isMember = targetTeam.members.some((m) => m.clientId === targetClientId);
                if (isMember) {
                  targetTeam.leaderId = targetClientId;
                  targetTeam.coLeaderIds = (targetTeam.coLeaderIds ?? []).filter(
                    (id) => id !== targetClientId
                  );
                  const newLeaderName = targetTeam.members.find((m) => m.clientId === targetClientId)?.name || 'عضو';
                  targetTeam.chat.push({
                    id: `lead_${Date.now()}`,
                    senderId: 'system',
                    senderName: 'النظام',
                    text: `قام قائد الفريق بتسليم قيادة التيم إلى ${newLeaderName}.`,
                    timestamp: Date.now(),
                  });
                  broadcastTbgAll();
                }
              }
            }
            return;
          }

          if (msg.type === 'tbg:sync_custom_team') {
            const teamId = String(msg.teamId || '');
            const target = tbgTeams.get(teamId);
            if (target) {
              if (
                target.leaderId === cid ||
                (target.coLeaderIds ?? []).includes(cid) ||
                target.members.some((m) => m.clientId === cid)
              ) {
                if (typeof msg.teamName === 'string') target.name = msg.teamName.trim().slice(0, 28) || target.name;
                if (typeof msg.emblemTemplateId === 'string') target.emblemTemplateId = msg.emblemTemplateId;
                if (typeof msg.motto === 'string') target.motto = msg.motto.slice(0, 60);
                if (typeof msg.level === 'number') target.level = msg.level;
                if (typeof msg.tier === 'string') target.tier = msg.tier as TierId;
                if (typeof msg.powerOvr === 'number') target.powerOvr = msg.powerOvr;
                const member = target.members.find((m) => m.clientId === cid);
                if (member) {
                  if (incomingSlotCards) member.teamSlotCards = incomingSlotCards;
                  if (incomingRosterPreview) member.rosterPreview = incomingRosterPreview;
                }
                broadcastTbgAll();
              }
            }
            return;
          }

          if (msg.type === 'tbg:join_team') {
            const teamId = String(msg.teamId || '');
            const target = tbgTeams.get(teamId);
            if (!target) {
              ws.send(JSON.stringify({ type: 'tbg:error', message: 'الفريق غير موجود أو تم إغلاقه.' }));
              return;
            }
            const cEntry = tbgClientSockets.get(cid);
            const existingMember = target.members.find((m) => m.clientId === cid);
            if (existingMember) {
              existingMember.name = pName;
              if (pAvatar) existingMember.avatarTemplateId = pAvatar;
              if (incomingSlotCards) existingMember.teamSlotCards = incomingSlotCards;
              if (incomingRosterPreview) existingMember.rosterPreview = incomingRosterPreview;
              tbgClientSockets.get(cid)!.teamId = teamId;
              broadcastTbgAll();
              return;
            }
            if (target.status !== 'LOBBY' && target.status !== 'QUEUED') {
              ws.send(JSON.stringify({ type: 'tbg:error', message: 'هذا الفريق بدأ المعركة بالفعل.' }));
              return;
            }
            if (target.members.length >= target.maxSize) {
              ws.send(JSON.stringify({ type: 'tbg:error', message: 'الفريق مكتمل العدد.' }));
              return;
            }

            const prevTid = tbgClientSockets.get(cid)?.teamId;
            if (prevTid && prevTid !== teamId && tbgTeams.has(prevTid)) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'أنت منضم بالفعل لفريق آخر! غادر فريقك الحالي أولاً قبل الانضمام لتيم جديد.',
                })
              );
              return;
            }

            target.members.push({
              clientId: cid,
              name: pName,
              avatarTemplateId: cEntry?.avatarTemplateId,
              joinedAt: Date.now(),
              teamSlotCards: incomingSlotCards ?? cEntry?.teamSlotCards ?? [],
              rosterPreview: incomingRosterPreview ?? cEntry?.rosterPreview ?? [],
            });
            target.chat.push({
              id: `join_${Date.now()}_${Math.random()}`,
              senderId: 'system',
              senderName: 'النظام',
              text: `انضم ${pName} إلى الفريق!`,
              timestamp: Date.now(),
            });
            tbgClientSockets.get(cid)!.teamId = teamId;
            broadcastTbgAll();
            return;
          }

          if (msg.type === 'tbg:leave_team') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            if (tid && tbgTeams.has(tid)) {
              const team = tbgTeams.get(tid)!;
              team.members = team.members.filter((m) => m.clientId !== cid);
              team.coLeaderIds = (team.coLeaderIds ?? []).filter((id) => id !== cid);
              if (team.members.length === 0) {
                if (tid !== 'TM-ARAB1') {
                  tbgTeams.delete(tid);
                } else {
                  team.leaderId = 'arab_active_host';
                  team.status = 'LOBBY';
                  team.battleId = null;
                }
              } else {
                if (team.leaderId === cid) team.leaderId = team.members[0].clientId;
                team.chat.push({
                  id: `leave_${Date.now()}`,
                  senderId: 'system',
                  senderName: 'النظام',
                  text: `غادر ${pName} الفريق.`,
                  timestamp: Date.now(),
                });
              }
            }
            tbgClientSockets.get(cid)!.teamId = null;
            broadcastTbgAll();
            return;
          }

          if (msg.type === 'tbg:chat') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const text = String(msg.text || '').trim().slice(0, 220);
            const voiceUrl =
              typeof msg.voiceUrl === 'string' && msg.voiceUrl.startsWith('/api/voice/')
                ? msg.voiceUrl.slice(0, 220)
                : undefined;
            const voiceDurationSec =
              typeof msg.voiceDurationSec === 'number' && msg.voiceDurationSec > 0
                ? Math.min(180, Math.round(msg.voiceDurationSec))
                : undefined;
            if (!tid || !tbgTeams.has(tid) || (!text && !voiceUrl)) return;
            const team = tbgTeams.get(tid)!;
            team.chat.push({
              id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: cid,
              senderName: pName,
              senderAvatar: tbgClientSockets.get(cid)?.avatarTemplateId,
              text,
              voiceUrl,
              voiceDurationSec,
              timestamp: Date.now(),
            });
            if (team.chat.length > 60) team.chat = team.chat.slice(-60);
            broadcastTbgAll();
            return;
          }

          if (msg.type === 'tbg:start_battle') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            if (!team || !team.members.some((m) => m.clientId === cid)) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'يجب أن تكون منضماً لفريق أولاً لتتمكن من دخول الباتل جراوند.',
                })
              );
              return;
            }
            if (team.status === 'IN_BATTLE') return;

            const mode = msg.mode === 'queue' ? 'queue' : msg.mode === 'bot_now' ? 'bot_now' : 'auto';
            // Look for another real team waiting in QUEUED state
            const queuedOpponent = Array.from(tbgTeams.values()).find(
              (other) => other.id !== team.id && other.status === 'QUEUED' && other.members.length > 0
            );

            if (queuedOpponent && mode !== 'bot_now') {
              createTbgBattle(team, queuedOpponent);
              broadcastTbgAll();
              return;
            }

            if (mode === 'queue') {
              team.status = 'QUEUED';
              team.chat.push({
                id: `q_${Date.now()}`,
                senderId: 'system',
                senderName: 'النظام',
                text: 'الفريق في انتظار خصم حقيقي... أو يمكن البدء ضد فريق كمبيوتر مؤقت.',
                timestamp: Date.now(),
              });
              broadcastTbgAll();
              return;
            }

            // No real queued opponent right now -> spawn Temporary AI Team
            createTbgBattle(team, null);
            broadcastTbgAll();
            return;
          }

          if (msg.type === 'tbg:charge_card') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            const battle = team?.battleId ? tbgBattles.get(team.battleId) : null;
            if (!battle || !team) return;

            const side = battle.teamA.teamId === team.id ? battle.teamA : battle.teamB;
            const member = side.members.find((m) => m.clientId === cid);
            if (!member) return;

            const card = member.cards.find((c) => c.instanceId === msg.cardId);
            if (!card || card.charges >= 3) return;

            card.charges += 1;
            ws.send(JSON.stringify({ type: 'tbg:charge_ack', cardId: card.instanceId, charges: card.charges }));
            broadcastTbgAll();
            return;
          }

          if (msg.type === 'tbg:begin_attack_phase') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            const battle = team?.battleId ? tbgBattles.get(team.battleId) : null;
            if (!battle || !team) return;
            if (battle.phase === 'PREP') {
              battle.phase = 'ATTACK';
              broadcastTbgAll();
            }
            return;
          }

          if (msg.type === 'tbg:attack') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            const battle = team?.battleId ? tbgBattles.get(team.battleId) : null;
            if (!battle || !team) return;
            if (battle.phase === 'PREP') battle.phase = 'ATTACK';
            if (battle.phase !== 'ATTACK') return;

            const mySideKey: 'A' | 'B' = battle.teamA.teamId === team.id ? 'A' : 'B';
            const myTeam = mySideKey === 'A' ? battle.teamA : battle.teamB;
            const oppTeam = mySideKey === 'A' ? battle.teamB : battle.teamA;

            const attacker = myTeam.members.find((m) => m.clientId === cid);
            if (!attacker || attacker.attacksRemaining <= 0) return;

            if (!Array.isArray(attacker.usedCardIds)) attacker.usedCardIds = [];
            if (!Array.isArray(battle.attackedTargetKeys)) battle.attackedTargetKeys = [];

            const attackerCard = attacker.cards.find((c) => c.instanceId === msg.attackerCardId);
            const targetMember = oppTeam.members.find((m) => m.clientId === msg.targetMemberId);
            if (!attackerCard || !targetMember || targetMember.cards.length === 0) return;

            if (attacker.usedCardIds.includes(attackerCard.instanceId)) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'تم استخدام هذا الكارت في الهجوم بالفعل! اختر كارتاً آخر من كروتك الخمسة.',
                })
              );
              return;
            }

            const unattackedOppCards = targetMember.cards.filter(
              (c) => !battle.attackedTargetKeys.includes(`${targetMember.clientId}:${c.instanceId}`)
            );
            const requestedDefCard = targetMember.cards.find((c) => c.instanceId === msg.targetCardId);
            const defenderCard = requestedDefCard ?? unattackedOppCards[0];
            if (!defenderCard) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'تمت مهاجمة جميع كروت هذا المنافس بالفعل! اختر خصماً آخر.',
                })
              );
              return;
            }

            const targetKey = `${targetMember.clientId}:${defenderCard.instanceId}`;
            if (battle.attackedTargetKeys.includes(targetKey)) {
              ws.send(
                JSON.stringify({
                  type: 'tbg:error',
                  message: 'تم الهجوم على كارت الخصم هذا بالفعل! اختر كارتاً آخر لم يُهاجَم بعد.',
                })
              );
              return;
            }

            const statPool: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
            const battleStats = [...statPool].sort(() => Math.random() - 0.5).slice(0, 2);

            const atkScore = computeTbgCardScore(attackerCard, battleStats);
            const defScore = computeTbgCardScore(defenderCard, battleStats);
            const winner: 'attacker' | 'defender' | 'draw' =
              atkScore > defScore ? 'attacker' : defScore > atkScore ? 'defender' : 'draw';

            const pointsAwarded =
              winner === 'attacker'
                ? 140 + attackerCard.charges * 20 + defenderCard.charges * 15
                : winner === 'draw'
                  ? 65
                  : 25;

            attacker.usedCardIds.push(attackerCard.instanceId);
            battle.attackedTargetKeys.push(targetKey);
            attacker.attacksRemaining -= 1;
            attacker.pointsScored += pointsAwarded;
            myTeam.points += pointsAwarded;

            team.teamPoints = (team.teamPoints ?? 0) + pointsAwarded;
            team.lastActivityAt = Date.now();

            battle.logs.push({
              id: `atk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              attackerName: attacker.name,
              defenderName: targetMember.name,
              side: mySideKey,
              winner,
              points: pointsAwarded,
              timestamp: Date.now(),
            });

            // If facing a Temporary AI Team, simulate 1 AI counter-attack so the race feels alive
            if (oppTeam.isBot) {
              const readyBot = oppTeam.members.find((b) => b.attacksRemaining > 0);
              const myTarget = myTeam.members[Math.floor(Math.random() * myTeam.members.length)];
              if (readyBot && myTarget && readyBot.cards.length > 0 && myTarget.cards.length > 0) {
                if (!Array.isArray(readyBot.usedCardIds)) readyBot.usedCardIds = [];
                const botPool = readyBot.cards.filter((c) => !readyBot.usedCardIds.includes(c.instanceId));
                const botCard =
                  botPool.length > 0
                    ? botPool[Math.floor(Math.random() * botPool.length)]
                    : readyBot.cards[Math.floor(Math.random() * readyBot.cards.length)];
                const myDef = myTarget.cards[Math.floor(Math.random() * myTarget.cards.length)];
                readyBot.usedCardIds.push(botCard.instanceId);
                const bAtk = computeTbgCardScore(botCard, battleStats);
                const mDef = computeTbgCardScore(myDef, battleStats);
                const botWon = bAtk > mDef;
                const botPts = botWon ? 125 + botCard.charges * 15 : 25;
                readyBot.attacksRemaining -= 1;
                readyBot.pointsScored += botPts;
                oppTeam.points += botPts;
                battle.logs.push({
                  id: `batk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  attackerName: readyBot.name,
                  defenderName: myTarget.name,
                  side: mySideKey === 'A' ? 'B' : 'A',
                  winner: botWon ? 'attacker' : bAtk === mDef ? 'draw' : 'defender',
                  points: botPts,
                  timestamp: Date.now(),
                });
              }
            }

            // Send immediate attack outcome back to attacker for RingBattleStage animation
            ws.send(
              JSON.stringify({
                type: 'tbg:attack_outcome',
                outcome: {
                  attackerCard,
                  defenderCard,
                  defenderMemberName: targetMember.name,
                  stats: battleStats,
                  atkScore,
                  defScore,
                  winner: winner === 'attacker' ? 'player' : winner === 'defender' ? 'opponent' : 'draw',
                  pointsAwarded,
                },
              })
            );

            // Check if all real players finished their 5 attacks
            const allHumanAttacksDone =
              battle.teamA.members.every((m) => m.isBot || m.attacksRemaining <= 0) &&
              battle.teamB.members.every((m) => m.isBot || m.attacksRemaining <= 0);
            if (allHumanAttacksDone) {
              battle.phase = 'FINISHED';
              settleTbgBattlePointsOnce(battle);
            }

            broadcastTbgAll();
            broadcastAllSockets({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() });
            return;
          }

          if (msg.type === 'tbg:finish_battle') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            const battle = team?.battleId ? tbgBattles.get(team.battleId) : null;
            if (!battle) return;
            battle.phase = 'FINISHED';
            settleTbgBattlePointsOnce(battle);
            broadcastTbgAll();
            broadcastAllSockets({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() });
            return;
          }

          if (msg.type === 'tbg:claim_reward') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            const battle = team?.battleId ? tbgBattles.get(team.battleId) : null;
            if (!battle || !team || battle.phase !== 'FINISHED') return;
            if (battle.rewardClaimedBy.includes(cid)) return;
            battle.rewardClaimedBy.push(cid);
            settleTbgBattlePointsOnce(battle);
            const mySide: 'A' | 'B' = battle.teamA.teamId === team.id ? 'A' : 'B';
            const myTeam = mySide === 'A' ? battle.teamA : battle.teamB;
            const oppTeam = mySide === 'A' ? battle.teamB : battle.teamA;
            const wonBattle = myTeam.points >= oppTeam.points;
            ws.send(
              JSON.stringify({
                type: 'tbg:reward_granted',
                wonBattle,
                teamTier: team.tier || 'brawler',
              })
            );
            broadcastTbgAll();
            broadcastAllSockets({ type: 'global:leaderboard', ...buildGlobalLeaderboardPayload() });
            return;
          }

          if (msg.type === 'tbg:exit_battle') {
            const tid = tbgClientSockets.get(cid)?.teamId;
            const team = tid ? tbgTeams.get(tid) : null;
            if (!team) return;
            team.status = 'LOBBY';
            team.battleId = null;
            broadcastTbgAll();
            return;
          }
        }

        // =================================================================
        // CHAMPIONS LEAGUE PENALTY SHOOTOUT HANDLERS
        // =================================================================
        if (typeof msg.type === 'string' && msg.type.startsWith('ucl:')) {
          const cid = String(msg.clientId || '');
          if (!cid) return;

          if (msg.type === 'ucl:create') {
            let code = generateRoomCode();
            while (uclRooms.has(code) || rooms.has(code)) code = generateRoomCode();

            const room: UclRoomState = {
              code,
              phase: 'WAITING',
              kickNumber: 1,
              currentShooter: 'host',
              host: {
                clientId: cid,
                name: String(msg.playerName || 'المضيف').slice(0, 24),
                avatarTemplateId:
                  typeof msg.playerAvatar === 'string' ? msg.playerAvatar : undefined,
                ws,
                connected: true,
                goals: 0,
                kicks: [],
                usedShooterIds: [],
                lockedAction: null,
                rematchReady: false,
              },
              guest: null,
              lastKick: null,
              winnerRole: null,
              createdAt: Date.now(),
            };
            uclRooms.set(code, room);
            boundUclCode = code;
            boundClientId = cid;
            broadcastUclRoom(room);
            return;
          }

          if (msg.type === 'ucl:join') {
            const code = String(msg.code || '').trim().toUpperCase();
            const room = uclRooms.get(code);
            if (!room) {
              ws.send(
                JSON.stringify({
                  type: 'ucl:error',
                  message: 'كود مباراة التشامبيونز ليج غير صحيح أو انتهت.',
                })
              );
              return;
            }

            if (room.host?.clientId === cid) {
              room.host.ws = ws;
              room.host.connected = true;
              boundUclCode = code;
              boundClientId = cid;
              broadcastUclRoom(room);
              return;
            }
            if (room.guest?.clientId === cid) {
              room.guest.ws = ws;
              room.guest.connected = true;
              boundUclCode = code;
              boundClientId = cid;
              broadcastUclRoom(room);
              return;
            }
            if (room.guest) {
              ws.send(JSON.stringify({ type: 'ucl:error', message: 'المباراة مكتملة بالفعل (لاعبان).' }));
              return;
            }

            room.guest = {
              clientId: cid,
              name: String(msg.playerName || 'المنافس').slice(0, 24),
              avatarTemplateId:
                typeof msg.playerAvatar === 'string' ? msg.playerAvatar : undefined,
              ws,
              connected: true,
              goals: 0,
              kicks: [],
              usedShooterIds: [],
              lockedAction: null,
              rematchReady: false,
            };
            room.phase = 'KICKING';
            boundUclCode = code;
            boundClientId = cid;
            broadcastUclRoom(room);
            return;
          }

          if (msg.type === 'ucl:action') {
            const code = String(msg.code || '').trim().toUpperCase();
            const room = uclRooms.get(code);
            if (!room || room.phase !== 'KICKING' || !room.host || !room.guest) return;

            const playerRole: 'host' | 'guest' | null =
              room.host.clientId === cid ? 'host' : room.guest.clientId === cid ? 'guest' : null;
            if (!playerRole) return;

            const slot = playerRole === 'host' ? room.host : room.guest;
            if (slot.lockedAction) return;

            const expectedRole: 'shooter' | 'keeper' =
              room.currentShooter === playerRole ? 'shooter' : 'keeper';
            const zone = Math.max(0, Math.min(5, Math.floor(Number(msg.zone) || 0)));
            const cardTemplateId = String(msg.cardTemplateId || 'roman_reigns');
            const cardTier = (TIER_MULTIPLIERS[msg.cardTier as TierId]
              ? msg.cardTier
              : 'swarm') as TierId;

            slot.lockedAction = {
              zone,
              cardTemplateId,
              cardTier,
              role: expectedRole,
            };

            if (room.host.lockedAction && room.guest.lockedAction) {
              const shooterSlot = room.currentShooter === 'host' ? room.host : room.guest;
              const keeperSlot = room.currentShooter === 'host' ? room.guest : room.host;
              const shooterAct = shooterSlot.lockedAction!;
              const keeperAct = keeperSlot.lockedAction!;

              const isGoal = shooterAct.zone !== keeperAct.zone;
              shooterSlot.kicks.push(isGoal);
              if (isGoal) shooterSlot.goals += 1;
              if (!shooterSlot.usedShooterIds.includes(shooterAct.cardTemplateId)) {
                shooterSlot.usedShooterIds.push(shooterAct.cardTemplateId);
              }

              room.lastKick = {
                kickNumber: room.kickNumber,
                shooterRole: room.currentShooter,
                shooterName: shooterSlot.name,
                shooterCardTemplateId: shooterAct.cardTemplateId,
                shooterCardTier: shooterAct.cardTier,
                shooterZone: shooterAct.zone,
                keeperName: keeperSlot.name,
                keeperCardTemplateId: keeperAct.cardTemplateId,
                keeperCardTier: keeperAct.cardTier,
                keeperZone: keeperAct.zone,
                isGoal,
                isSuddenDeath: room.kickNumber > 10,
              };

              room.host.lockedAction = null;
              room.guest.lockedAction = null;
              room.winnerRole = evaluateUclWinner(room);
              room.phase = 'KICK_RESULT';
            }

            broadcastUclRoom(room);
            return;
          }

          if (msg.type === 'ucl:next_kick') {
            const code = String(msg.code || '').trim().toUpperCase();
            const room = uclRooms.get(code);
            if (!room || room.phase !== 'KICK_RESULT') return;
            if (typeof msg.kickNumber === 'number' && msg.kickNumber !== room.kickNumber) return;

            if (room.winnerRole) {
              room.phase = 'MATCH_OVER';
            } else {
              room.kickNumber += 1;
              room.currentShooter = room.currentShooter === 'host' ? 'guest' : 'host';
              room.phase = 'KICKING';
            }
            broadcastUclRoom(room);
            return;
          }

          if (msg.type === 'ucl:rematch') {
            const code = String(msg.code || '').trim().toUpperCase();
            const room = uclRooms.get(code);
            if (!room || !room.host || !room.guest) return;
            const slot =
              room.host.clientId === cid ? room.host : room.guest.clientId === cid ? room.guest : null;
            if (!slot) return;
            slot.rematchReady = true;

            if (room.host.rematchReady && room.guest.rematchReady) {
              room.phase = 'KICKING';
              room.kickNumber = 1;
              room.currentShooter = 'host';
              room.lastKick = null;
              room.winnerRole = null;
              for (const p of [room.host, room.guest]) {
                p.goals = 0;
                p.kicks = [];
                p.usedShooterIds = [];
                p.lockedAction = null;
                p.rematchReady = false;
              }
            }
            broadcastUclRoom(room);
            return;
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      allConnectedSockets.delete(ws);
      for (const [_cid, entry] of tbgClientSockets.entries()) {
        if (entry.ws === ws) {
          // Keep team slot for reconnects
          break;
        }
      }
      if (boundRoomCode && boundClientId) {
        const room = rooms.get(boundRoomCode);
        if (room) {
          if (room.host?.clientId === boundClientId) room.host.connected = false;
          if (room.guest?.clientId === boundClientId) room.guest.connected = false;
          broadcastRoom(room);
        }
      }
      if (boundUclCode && boundClientId) {
        const uRoom = uclRooms.get(boundUclCode);
        if (uRoom) {
          if (uRoom.host?.clientId === boundClientId) uRoom.host.connected = false;
          if (uRoom.guest?.clientId === boundClientId) uRoom.guest.connected = false;
          broadcastUclRoom(uRoom);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    });

    // HMR is intentionally disabled in AI Studio; serve a clean style-only Vite client
    // so CSS modules still mount without opening an unreachable HMR WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
    });

    // Self-destructing dev SW routes so any previously cached dev-sw.js unregisters cleanly without forcing iframe navigation
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.type('application/javascript').set('Cache-Control', 'no-store').send(`
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', async () => {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    await self.clients.claim();
  } catch {}
});
`);
    });

    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/ws')) {
        return next();
      }
      try {
        const fs = await import('fs');
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const PORT =
    process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SuperCard Arena server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
