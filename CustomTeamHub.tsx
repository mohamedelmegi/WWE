import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Award,
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Flame,
  Heart,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  Shield,
  Sparkles,
  Square,
  Swords,
  Trash2,
  TrendingUp,
  User,
  Users,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { TIER_CONFIG, WRESTLER_TEMPLATES } from '../data/wrestlers';
import {
  CustomTeamData,
  CustomTeamMemberSlot,
  PlayerCard,
  SaveState,
  TeamActivityStatus,
  TierId,
} from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import {
  assignCoLeaderInCloud,
  joinTeamInCloud,
  leaveTeamInCloud,
  sendTeamMessageInCloud,
  syncTeamToCloud,
  transferTeamLeaderInCloud,
} from '../services/cloudSync';
import { formatStat, getCardOverall, getDeckAverageTier, getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

export interface TeamLevelInfo {
  level: number;
  nameAr: string;
  nameEn: string;
  xpRequired: number;
  perkAr: string;
  badgeHex: string;
}

export const TEAM_LEVELS: TeamLevelInfo[] = [
  {
    level: 1,
    nameAr: 'فريق صاعد',
    nameEn: 'Rookie Crew',
    xpRequired: 0,
    perkAr: 'بداية تأسيس التيم · +5% كريديت إضافي',
    badgeHex: '#94A3B8',
  },
  {
    level: 2,
    nameAr: 'فريق منافس',
    nameEn: 'Contender Squad',
    xpRequired: 600,
    perkAr: '+8% كريديت في حلبة العرض وسرعة تجميع',
    badgeHex: '#38BDF8',
  },
  {
    level: 3,
    nameAr: 'كتيبة القوة',
    nameEn: 'Power Alliance',
    xpRequired: 1400,
    perkAr: '+10% كريديت وبونص طاقة إضافي للتيم',
    badgeHex: '#34D399',
  },
  {
    level: 4,
    nameAr: 'محترفو الحلبة',
    nameEn: 'Ring Pros',
    xpRequired: 2500,
    perkAr: '+12% كريديت وسحبة مجانية إضافية في اللوحة',
    badgeHex: '#FBBF24',
  },
  {
    level: 5,
    nameAr: 'نخبة السوبركارد',
    nameEn: 'SuperCard Elite',
    xpRequired: 4000,
    perkAr: '+15% كريديت وشحنة جارج حمراء للتيم باتل جراوند',
    badgeHex: '#F97316',
  },
  {
    level: 6,
    nameAr: 'مدمرات القفص',
    nameEn: 'Steel Titans',
    xpRequired: 6000,
    perkAr: '+18% كريديت وسرعة تجميع عقود الحقيبة',
    badgeHex: '#EC4899',
  },
  {
    level: 7,
    nameAr: 'أبطال العرش',
    nameEn: 'Crown Champions',
    xpRequired: 8500,
    perkAr: '+20% كريديت وهيبة ذهبية خاصة بالتيم',
    badgeHex: '#A855F7',
  },
  {
    level: 8,
    nameAr: 'وحوش السمر سلام',
    nameEn: 'SummerSlam Beasts',
    xpRequired: 11500,
    perkAr: '+22% كريديت وبونص قوة لأعضاء التيم',
    badgeHex: '#EF4444',
  },
  {
    level: 9,
    nameAr: 'سادة الإليمينيشن',
    nameEn: 'Elimination Masters',
    xpRequired: 15000,
    perkAr: '+25% كريديت ودفاع صلب بالحلبات',
    badgeHex: '#6366F1',
  },
  {
    level: 10,
    nameAr: 'ملوك الرويال رامبل الخارقون',
    nameEn: 'Royal Rumble Gods',
    xpRequired: 20000,
    perkAr: 'أقصى مستوى أسطوري · +30% كريديت وهالة متوهجة',
    badgeHex: '#EAB308',
  },
];

export function computeTeamCardsXp(slots: CustomTeamMemberSlot[], roster: PlayerCard[]): number {
  const assignedCards = slots
    .map((s) => roster.find((c) => c.instanceId === s.cardInstanceId))
    .filter((c): c is PlayerCard => Boolean(c));

  let xp = 0;
  if (assignedCards.length === 1) xp += 350;
  if (assignedCards.length === 2) xp += 750;
  if (assignedCards.length === 3) xp += 1500; // Full synergy: 2 men + 1 woman!

  for (const card of assignedCards) {
    const tierBonus: Record<TierId, number> = {
      brawler: 160,
      forged: 300,
      swarm: 500,
      biomech: 750,
      behemoth: 1100,
      titan: 1250,
      wrestlemania: 1400,
      halloffame: 1600,
      royalrumble26: 1800,
      hoard: 2100,
      immortal: 2500,
    };
    xp += tierBonus[card.tier] || 160;
    xp += card.level * 20;
    if (card.isPro) xp += 350;
    if (card.isPerfectPro) xp += 600;
  }

  return xp;
}

export function getTeamLevelFromXp(totalXp: number): {
  levelInfo: TeamLevelInfo;
  nextLevelInfo: TeamLevelInfo | null;
  progressPercent: number;
  xpInCurrentLevel: number;
  xpNeededForNext: number;
} {
  let currentIndex = 0;
  for (let i = TEAM_LEVELS.length - 1; i >= 0; i--) {
    if (totalXp >= TEAM_LEVELS[i].xpRequired) {
      currentIndex = i;
      break;
    }
  }

  const current = TEAM_LEVELS[currentIndex];
  const next = currentIndex < TEAM_LEVELS.length - 1 ? TEAM_LEVELS[currentIndex + 1] : null;

  if (!next) {
    return {
      levelInfo: current,
      nextLevelInfo: null,
      progressPercent: 100,
      xpInCurrentLevel: totalXp - current.xpRequired,
      xpNeededForNext: 0,
    };
  }

  const span = next.xpRequired - current.xpRequired;
  const gained = Math.max(0, totalXp - current.xpRequired);
  const progressPercent = Math.min(100, Math.max(0, Math.round((gained / span) * 100)));

  return {
    levelInfo: current,
    nextLevelInfo: next,
    progressPercent,
    xpInCurrentLevel: gained,
    xpNeededForNext: span - gained,
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });
}

interface TbgTeamMemberSnapshot {
  clientId: string;
  name: string;
  avatarTemplateId?: string;
  joinedAt?: number;
  teamSlotCards?: PlayerCard[];
  rosterPreview?: PlayerCard[];
}

interface TbgTeamSnapshot {
  id: string;
  name: string;
  leaderId: string;
  coLeaderIds?: string[];
  maxSize: number;
  memberCount: number;
  status: 'LOBBY' | 'QUEUED' | 'IN_BATTLE';
  emblemTemplateId?: string;
  motto?: string;
  level?: number;
  tier?: TierId;
  powerOvr?: number;
  teamPoints?: number;
  teamRank?: number;
  battlesPlayed?: number;
  battlesWon?: number;
  activityStatus?: TeamActivityStatus;
  members: TbgTeamMemberSnapshot[];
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

interface TbgMyTeam {
  id: string;
  name: string;
  leaderId: string;
  coLeaderIds?: string[];
  maxSize: number;
  status: 'LOBBY' | 'QUEUED' | 'IN_BATTLE';
  battleId: string | null;
  emblemTemplateId?: string;
  motto?: string;
  level?: number;
  tier?: TierId;
  powerOvr?: number;
  teamPoints?: number;
  teamRank?: number;
  battlesPlayed?: number;
  battlesWon?: number;
  activityStatus?: TeamActivityStatus;
  members: Array<TbgTeamMemberSnapshot & { joinedAt: number }>;
  chat: TbgChatMsg[];
}

function getTeamActivityBadge(status?: TeamActivityStatus): { text: string; cls: string } {
  if (status === 'HIGH') {
    return {
      text: 'اكتف قوي',
      cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
    };
  }
  if (status === 'MEDIUM') {
    return {
      text: 'متوسط',
      cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
    };
  }
  return {
    text: 'خامل',
    cls: 'bg-slate-600/25 text-slate-300 border-slate-500/40',
  };
}

interface CustomTeamHubProps {
  save: SaveState;
  roster: PlayerCard[];
  initialTeamCode?: string | null;
  authUid?: string | null;
  onUpdateTeam: (team: CustomTeamData) => void;
  onFeedTeamXp?: (xpAmount: number) => void;
  onGoToBattleground: () => void;
  onGoBack: () => void;
}

export const CustomTeamHub: React.FC<CustomTeamHubProps> = ({
  save,
  roster,
  initialTeamCode,
  authUid,
  onUpdateTeam,
  onFeedTeamXp,
  onGoToBattleground,
  onGoBack,
}) => {
  const clientId = useMemo(() => getPersistentClientId(authUid), [authUid]);
  const wsRef = useRef<WebSocket | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Initial team configuration
  const initialTeam: CustomTeamData = save.customTeam || {
    teamId: 'TM-LEGEND',
    teamName: `${save.playerName} التيم الأسطوري`,
    emblemTemplateId: save.avatarTemplateId || 'roman_reigns',
    motto: 'قوة وسيطرة على حلبة السوبركارد',
    level: 1,
    xp: 0,
    slots: [
      { role: 'man_1', titleAr: 'المصارع الأول (رجل)', cardInstanceId: save.deckIds[0] },
      { role: 'man_2', titleAr: 'المصارع الثاني (رجل)', cardInstanceId: save.deckIds[1] },
      { role: 'woman', titleAr: 'المصارعة المميزة (سيدة)', cardInstanceId: save.deckIds[2] },
    ],
  };

  const [activeHubTab, setActiveHubTab] = useState<'my_team' | 'browse_teams' | 'create_team'>('my_team');
  const [teamNameInput, setTeamNameInput] = useState(initialTeam.teamName);
  const [teamMottoInput, setTeamMottoInput] = useState(
    initialTeam.motto || 'قوة وسيطرة على حلبة السوبركارد'
  );
  const [emblemId, setEmblemId] = useState<string>(
    initialTeam.emblemTemplateId || save.avatarTemplateId || 'roman_reigns'
  );
  const [teamId, setTeamId] = useState<string>(initialTeam.teamId || 'TM-LEGEND');
  const [slots, setSlots] = useState<CustomTeamMemberSlot[]>(initialTeam.slots);
  const [bonusXp, setBonusXp] = useState<number>(initialTeam.xp || 0);

  // New Team Modal / Creation inputs
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamMotto, setNewTeamMotto] = useState('تحالف الأبطال الأسطوري في السوبركارد');
  const [newTeamEmblem, setNewTeamEmblem] = useState<string>('roman_reigns');
  const [newTeamMaxSize, setNewTeamMaxSize] = useState<number>(10);

  // Selector modal state: null, 'emblem', 'new_team_emblem', 'man_1', 'man_2', 'woman'
  const [selectingSlotRole, setSelectingSlotRole] = useState<
    'man_1' | 'man_2' | 'woman' | 'emblem' | 'new_team_emblem' | null
  >(null);
  const [emblemGenderFilter, setEmblemGenderFilter] = useState<'all' | 'men' | 'women'>('all');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [chatInput, setChatInput] = useState('');

  // WebSocket Server State
  const [connected, setConnected] = useState(false);
  const [hubError, setHubError] = useState<string | null>(null);
  const [serverTeams, setServerTeams] = useState<TbgTeamSnapshot[]>([]);
  const [serverMyTeam, setServerMyTeam] = useState<TbgMyTeam | null>(null);

  // Team Voice Recording & Member Inspector State
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [inspectingMember, setInspectingMember] = useState<{
    clientId: string;
    name: string;
    avatarTemplateId?: string;
    roleLabel: string;
    teamName?: string;
    teamSlotCards: PlayerCard[];
    rosterPreview: PlayerCard[];
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const voiceSecondsRef = useRef(0);

  // Active Emblem Template
  const emblemTpl = useMemo(() => getTemplate(emblemId), [emblemId]);

  // Compute Assigned Cards
  const assignedCards = useMemo(() => {
    return slots
      .map((s) => roster.find((c) => c.instanceId === s.cardInstanceId))
      .filter((c): c is PlayerCard => Boolean(c));
  }, [slots, roster]);

  const myCompactSlotCards = useMemo(() => assignedCards.slice(0, 3), [assignedCards]);
  const myCompactRosterPreview = useMemo(
    () => [...roster].sort((a, b) => getCardOverall(b) - getCardOverall(a)).slice(0, 36),
    [roster]
  );
  const cardsSyncRef = useRef({
    teamSlotCards: myCompactSlotCards,
    rosterPreview: myCompactRosterPreview,
  });
  cardsSyncRef.current = {
    teamSlotCards: myCompactSlotCards,
    rosterPreview: myCompactRosterPreview,
  };

  // Dynamic evolution XP and Level calculation
  const cardsXp = useMemo(() => computeTeamCardsXp(slots, roster), [slots, roster]);
  const totalTeamXp = cardsXp + bonusXp;
  const { levelInfo, nextLevelInfo, progressPercent, xpNeededForNext } =
    useMemo(() => getTeamLevelFromXp(totalTeamXp), [totalTeamXp]);

  // Health and Power calculation
  const teamTotalOvr = useMemo(
    () => assignedCards.reduce((acc, c) => acc + getCardOverall(c), 0),
    [assignedCards]
  );

  const teamTier: TierId = useMemo(() => {
    if (assignedCards.length === 0) return 'brawler';
    return getDeckAverageTier(assignedCards);
  }, [assignedCards]);

  const tierCfg = TIER_CONFIG[teamTier] || TIER_CONFIG.swarm;

  const healthPercent = Math.min(
    100,
    Math.max(20, Math.round((teamTotalOvr / 360000) * 100))
  );

  const sendHubPacket = (payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return false;
    wsRef.current.send(
      JSON.stringify({
        clientId,
        playerName: save.playerName,
        avatarTemplateId: save.avatarTemplateId || emblemId,
        teamSlotCards: cardsSyncRef.current.teamSlotCards,
        rosterPreview: cardsSyncRef.current.rosterPreview,
        ...payload,
      })
    );
    return true;
  };

  // WebSocket Connection to Server
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setHubError(null);
      ws.send(
        JSON.stringify({
          type: 'tbg:hello',
          clientId,
          playerName: save.playerName,
          avatarTemplateId: save.avatarTemplateId || emblemId,
          teamSlotCards: cardsSyncRef.current.teamSlotCards,
          rosterPreview: cardsSyncRef.current.rosterPreview,
        })
      );

      // Auto-join if user came through an invite link ?team=TM-XXXX
      if (initialTeamCode) {
        ws.send(
          JSON.stringify({
            type: 'tbg:join_team',
            clientId,
            playerName: save.playerName,
            avatarTemplateId: save.avatarTemplateId || emblemId,
            teamSlotCards: cardsSyncRef.current.teamSlotCards,
            rosterPreview: cardsSyncRef.current.rosterPreview,
            teamId: initialTeamCode,
          })
        );
      }
    };

    ws.onclose = () => setConnected(false);

    ws.onmessage = (event) => {
      try {
        const packet = JSON.parse(event.data);
        if (packet.type === 'tbg:state') {
          setHubError(null);
          if (Array.isArray(packet.state?.teams)) {
            setServerTeams(packet.state.teams);
          }
          if (packet.state?.myTeam) {
            setServerMyTeam(packet.state.myTeam);
            if (packet.state.myTeam.id) {
              setTeamId(packet.state.myTeam.id);
              setTeamNameInput(packet.state.myTeam.name || teamNameInput);
              if (packet.state.myTeam.emblemTemplateId) {
                setEmblemId(packet.state.myTeam.emblemTemplateId);
              }
              if (packet.state.myTeam.motto) {
                setTeamMottoInput(packet.state.myTeam.motto);
              }
            }
          } else {
            setServerMyTeam(null);
          }
        } else if (packet.type === 'tbg:error') {
          setHubError(String(packet.message || 'حدث خطأ أثناء تنفيذ العملية'));
        } else if (packet.type === 'tbg:created_team_ack') {
          if (packet.teamId) {
            setTeamId(packet.teamId);
            if (authUid) {
              void syncTeamToCloud({
                teamId: packet.teamId,
                name: teamNameInput || `فريق ${save.playerName}`,
                motto: teamMottoInput,
                emblemTemplateId: emblemId,
                level: levelInfo.level,
                tier: teamTier,
                powerOvr: teamTotalOvr,
                memberCount: 1,
                status: 'LOBBY',
                leaderName: save.playerName,
                leaderAvatar: save.avatarTemplateId || emblemId,
              }).catch(() => undefined);
            }
          }
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
    };
  }, [clientId, initialTeamCode]);

  // Sync roster & slot changes while connected
  useEffect(() => {
    if (!connected || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'tbg:hello',
        clientId,
        playerName: save.playerName,
        avatarTemplateId: save.avatarTemplateId || emblemId,
        teamSlotCards: myCompactSlotCards,
        rosterPreview: myCompactRosterPreview,
      })
    );
  }, [connected, clientId, save.playerName, save.avatarTemplateId, emblemId, myCompactSlotCards, myCompactRosterPreview]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [serverMyTeam?.chat]);

  // Save changes handler (locally & sync to server)
  const handleSaveTeam = () => {
    soundEngine.playBell();
    const updatedTeam: CustomTeamData = {
      teamId,
      teamName: teamNameInput.trim().slice(0, 30) || 'تيم الأبطال الخارق',
      emblemTemplateId: emblemId,
      motto: teamMottoInput.trim().slice(0, 50) || 'قوة وسيطرة على حلبة السوبركارد',
      level: levelInfo.level,
      xp: bonusXp,
      slots,
      createdAt: initialTeam.createdAt || Date.now(),
    };
    onUpdateTeam(updatedTeam);

    sendHubPacket({
      type: 'tbg:sync_custom_team',
      teamId,
      teamName: updatedTeam.teamName,
      emblemTemplateId: emblemId,
      motto: updatedTeam.motto,
      level: levelInfo.level,
      tier: teamTier,
      powerOvr: teamTotalOvr,
    });

    if (authUid && serverMyTeam?.id) {
      void syncTeamToCloud({
        teamId: serverMyTeam.id,
        name: updatedTeam.teamName,
        motto: updatedTeam.motto || '',
        emblemTemplateId: emblemId,
        level: levelInfo.level,
        tier: teamTier,
        powerOvr: teamTotalOvr,
        memberCount: serverMyTeam.members.length,
        status: serverMyTeam.status,
        leaderName: save.playerName,
        leaderAvatar: save.avatarTemplateId || emblemId,
      }).catch(() => undefined);
    }

    setSaveSuccessMsg(true);
    setTimeout(() => setSaveSuccessMsg(false), 2400);
  };

  // Join a team from the server
  const handleJoinServerTeam = (targetTeamId: string) => {
    if (serverMyTeam && serverMyTeam.id !== targetTeamId) {
      setHubError('أنت منضم بالفعل لفريق! غادر فريقك الحالي أولاً قبل الانضمام لتيم جديد.');
      return;
    }
    soundEngine.playClick();
    setHubError(null);
    sendHubPacket({
      type: 'tbg:join_team',
      teamId: targetTeamId,
    });
    if (authUid) {
      void joinTeamInCloud({
        teamId: targetTeamId,
        playerName: save.playerName,
        avatarTemplateId: save.avatarTemplateId || emblemId,
      }).catch(() => undefined);
    }
    const target = serverTeams.find((t) => t.id === targetTeamId);
    if (target) {
      setTeamId(target.id);
      setTeamNameInput(target.name);
      if (target.emblemTemplateId) setEmblemId(target.emblemTemplateId);
      if (target.motto) setTeamMottoInput(target.motto);

      onUpdateTeam({
        teamId: target.id,
        teamName: target.name,
        emblemTemplateId: target.emblemTemplateId || emblemId,
        motto: target.motto || teamMottoInput,
        level: target.level || 1,
        xp: bonusXp,
        slots,
        createdAt: Date.now(),
      });
    }
    setActiveHubTab('my_team');
    setSaveSuccessMsg(true);
    setTimeout(() => setSaveSuccessMsg(false), 2400);
  };

  // Leave current team
  const handleLeaveCurrentTeam = () => {
    if (!serverMyTeam) return;
    soundEngine.playClick();
    const leftId = serverMyTeam.id;
    sendHubPacket({ type: 'tbg:leave_team' });
    if (authUid) {
      void leaveTeamInCloud(leftId).catch(() => undefined);
    }
  };

  // Toggle Co-Leader role (Leader only)
  const handleToggleCoLeader = (targetClientId: string) => {
    if (!serverMyTeam || serverMyTeam.leaderId !== clientId) return;
    soundEngine.playClick();
    const isCo = (serverMyTeam.coLeaderIds ?? []).includes(targetClientId);
    sendHubPacket({
      type: 'tbg:toggle_co_leader',
      teamId: serverMyTeam.id,
      targetClientId,
    });
    if (authUid) {
      void assignCoLeaderInCloud(serverMyTeam.id, targetClientId, !isCo).catch(() => undefined);
    }
  };

  // Transfer Leadership (Leader only)
  const handleTransferLeadership = (targetClientId: string) => {
    if (!serverMyTeam || serverMyTeam.leaderId !== clientId) return;
    soundEngine.playBell();
    sendHubPacket({
      type: 'tbg:transfer_leadership',
      teamId: serverMyTeam.id,
      targetClientId,
    });
    if (authUid) {
      void transferTeamLeaderInCloud(serverMyTeam.id, targetClientId).catch(() => undefined);
    }
  };

  // Create brand new team on server
  const handleCreateNewTeamSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (serverMyTeam) {
      setHubError('أنت منضم بالفعل لفريق! غادر فريقك الحالي أولاً قبل إنشاء فريق جديد.');
      return;
    }
    soundEngine.playBell();
    setHubError(null);
    const cleanName = newTeamName.trim().slice(0, 28) || `فريق ${save.playerName}`;
    const cleanMotto = newTeamMotto.trim().slice(0, 50) || 'قوة وسيطرة على حلبة السوبركارد';
    const cleanEmblem = newTeamEmblem || 'roman_reigns';

    setTeamNameInput(cleanName);
    setTeamMottoInput(cleanMotto);
    setEmblemId(cleanEmblem);

    sendHubPacket({
      type: 'tbg:create_team',
      teamName: cleanName,
      emblemTemplateId: cleanEmblem,
      motto: cleanMotto,
      level: 1,
      tier: teamTier,
      powerOvr: teamTotalOvr,
      maxSize: newTeamMaxSize,
    });

    onUpdateTeam({
      teamName: cleanName,
      emblemTemplateId: cleanEmblem,
      motto: cleanMotto,
      level: 1,
      xp: 0,
      slots,
      createdAt: Date.now(),
    });

    setActiveHubTab('my_team');
    setNewTeamName('');
    setSaveSuccessMsg(true);
    setTimeout(() => setSaveSuccessMsg(false), 2400);
  };

  // Send team chat message
  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    soundEngine.playClick();
    const cleanText = chatInput.trim().slice(0, 200);
    sendHubPacket({
      type: 'tbg:chat',
      text: cleanText,
    });
    if (authUid && serverMyTeam?.id) {
      void sendTeamMessageInCloud({
        teamId: serverMyTeam.id,
        senderName: save.playerName,
        senderAvatar: save.avatarTemplateId || emblemId,
        text: cleanText,
        kind: 'chat',
      }).catch(() => undefined);
    }
    setChatInput('');
  };

  const stopVoiceTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const handleStartTeamVoice = async () => {
    setMicError(null);
    if (!serverMyTeam) {
      setMicError('انضم لفريق أولاً لإرسال رسالة صوتية في شات التيم.');
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicError('متصفحك الحالي لا يدعم تسجيل الرسائل الصوتية.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];
      voiceSecondsRef.current = 0;
      setVoiceSeconds(0);

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) audioChunksRef.current.push(evt.data);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingVoice(true);
      soundEngine.playClick();

      timerRef.current = window.setInterval(() => {
        voiceSecondsRef.current += 1;
        setVoiceSeconds(voiceSecondsRef.current);
        if (voiceSecondsRef.current >= 90) {
          void handleFinishTeamVoice();
        }
      }, 1000);
    } catch {
      setMicError('يرجى السماح بصلاحية الميكروفون لإرسال رسالة صوتية للتيم.');
      stopVoiceTracks();
      setRecordingVoice(false);
    }
  };

  const handleCancelTeamVoice = () => {
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    stopVoiceTracks();
    audioChunksRef.current = [];
    setRecordingVoice(false);
    setVoiceSeconds(0);
  };

  const handleFinishTeamVoice = async () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    mediaRecorderRef.current = null;
    const duration = Math.max(1, voiceSecondsRef.current);
    setRecordingVoice(false);
    setUploadingVoice(true);
    setMicError(null);

    await new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
      if (rec.state !== 'inactive') rec.stop();
      else resolve();
    });
    stopVoiceTracks();

    try {
      const mimeType = rec.mimeType || 'audio/webm';
      const blob = new Blob(audioChunksRef.current, { type: mimeType });
      audioChunksRef.current = [];
      if (blob.size === 0) {
        setMicError('التسجيل فارغ، حاول التحدث لفترة أطول.');
        return;
      }
      const dataUrl = await blobToBase64(blob);
      const res = await fetch('/api/global-chat/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: dataUrl, mimeType }),
      });
      if (!res.ok) {
        setMicError('تعذر رفع الفويس إلى السيرفر.');
        return;
      }
      const json = (await res.json()) as { voiceUrl?: string };
      if (!json.voiceUrl) {
        setMicError('حدث خطأ أثناء حفظ الفويس.');
        return;
      }
      soundEngine.playCardFlip();
      const noteText = chatInput.trim().slice(0, 200);
      sendHubPacket({
        type: 'tbg:chat',
        text: noteText,
        voiceUrl: json.voiceUrl,
        voiceDurationSec: duration,
      });
      if (authUid && serverMyTeam?.id) {
        void sendTeamMessageInCloud({
          teamId: serverMyTeam.id,
          senderName: save.playerName,
          senderAvatar: save.avatarTemplateId || emblemId,
          text: noteText || `رسالة صوتية (${duration} ثانية)`,
          kind: 'chat',
        }).catch(() => undefined);
      }
      setChatInput('');
    } catch {
      setMicError('فشل إرسال الرسالة الصوتية.');
    } finally {
      setUploadingVoice(false);
      setVoiceSeconds(0);
    }
  };

  const handleOpenMemberInspector = (
    member: TbgTeamMemberSnapshot,
    teamObj?: { id: string; name: string; leaderId: string; coLeaderIds?: string[] } | null
  ) => {
    soundEngine.playClick();
    const isMe = member.clientId === clientId;
    const isLeader = teamObj?.leaderId === member.clientId;
    const isCo = (teamObj?.coLeaderIds ?? []).includes(member.clientId);
    const roleLabel = isLeader ? 'القائد' : isCo ? 'مساعد القائد' : 'عضو الفريق';
    const slotCards =
      member.teamSlotCards && member.teamSlotCards.length > 0
        ? member.teamSlotCards
        : isMe
          ? myCompactSlotCards
          : [];
    const rosterList =
      member.rosterPreview && member.rosterPreview.length > 0
        ? member.rosterPreview
        : isMe
          ? myCompactRosterPreview
          : [];
    setInspectingMember({
      clientId: member.clientId,
      name: member.name,
      avatarTemplateId: member.avatarTemplateId,
      roleLabel,
      teamName: teamObj?.name,
      teamSlotCards: slotCards,
      rosterPreview: rosterList,
    });
  };

  // Copy Team Invite Link
  const handleCopyInviteLink = () => {
    soundEngine.playClick();
    const url = `${window.location.origin}${window.location.pathname}?team=${teamId}`;
    navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  // Copy Team Code
  const handleCopyTeamCode = () => {
    soundEngine.playClick();
    navigator.clipboard?.writeText(teamId);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  // Assign card to slot or emblem
  const handleAssignCard = (cardInstanceId: string) => {
    if (!selectingSlotRole) return;
    soundEngine.playClick();

    if (selectingSlotRole === 'emblem') {
      const card = roster.find((c) => c.instanceId === cardInstanceId);
      if (card) setEmblemId(card.templateId);
      setSelectingSlotRole(null);
      return;
    }

    if (selectingSlotRole === 'new_team_emblem') {
      const card = roster.find((c) => c.instanceId === cardInstanceId);
      if (card) setNewTeamEmblem(card.templateId);
      setSelectingSlotRole(null);
      return;
    }

    setSlots((prev) =>
      prev.map((s) => (s.role === selectingSlotRole ? { ...s, cardInstanceId } : s))
    );
    setSelectingSlotRole(null);
  };

  // Remove card from a slot
  const handleRemoveSlotCard = (role: 'man_1' | 'man_2' | 'woman') => {
    soundEngine.playClick();
    setSlots((prev) =>
      prev.map((s) => (s.role === role ? { ...s, cardInstanceId: undefined } : s))
    );
  };

  // Feed XP to boost team evolution
  const handleBoostTeamXp = (amount: number) => {
    if (save.xpBank < amount) return;
    soundEngine.playClick();
    if (onFeedTeamXp) {
      onFeedTeamXp(amount);
    }
    setBonusXp((prev) => prev + amount * 2);
  };

  // Wrestler templates for emblem selection
  const allTemplates = useMemo(() => WRESTLER_TEMPLATES, []);

  // Filtered teams list in Search tab
  const filteredSearchTeams = useMemo(() => {
    if (!searchQuery.trim()) return serverTeams;
    const q = searchQuery.trim().toLowerCase();
    return serverTeams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.motto && t.motto.toLowerCase().includes(q))
    );
  }, [serverTeams, searchQuery]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* ==================== SUB-TABS NAVIGATION ==================== */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0F1420] border border-white/10 p-2 rounded-2xl">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setActiveHubTab('my_team');
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 cursor-pointer transition-all ${
              activeHubTab === 'my_team'
                ? 'bg-gradient-to-l from-emerald-500 to-teal-400 text-slate-950 shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>فريقي وتشكيلتي</span>
            {serverMyTeam && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-black/40 text-emerald-300">
                {serverMyTeam.members.length} متصل
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setActiveHubTab('browse_teams');
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 cursor-pointer transition-all ${
              activeHubTab === 'browse_teams'
                ? 'bg-gradient-to-l from-amber-500 to-yellow-400 text-slate-950 shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>البحث واستكشاف التيمات ({serverTeams.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setActiveHubTab('create_team');
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 cursor-pointer transition-all ${
              activeHubTab === 'create_team'
                ? 'bg-gradient-to-l from-rose-500 to-pink-500 text-white shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء تيم جديد</span>
          </button>
        </div>

        {/* Server Status and Go Back */}
        <div className="flex items-center gap-2.5">
          <div
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 ${
              connected
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>{connected ? 'متصل بالسيرفر' : 'جاري الاتصال...'}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onGoBack();
            }}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-300 font-bold text-xs cursor-pointer"
          >
            المنيو
          </button>
        </div>
      </div>

      {/* Save Success / Error Alerts */}
      {hubError && (
        <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/50 text-red-200 text-xs font-black flex items-center justify-between gap-2 shadow-lg">
          <span>{hubError}</span>
          <button
            type="button"
            onClick={() => setHubError(null)}
            className="text-red-300 hover:text-white px-2 py-0.5 rounded bg-black/30 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      )}

      <AnimatePresence>
        {saveSuccessMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 text-xs font-black flex items-center gap-2 justify-center shadow-lg"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span>تم حفظ ومزامنة بيانات التيم في السيرفر وتحديث الباتل جراوند بنجاح!</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================ */}
      {/* TAB 1: MY TEAM & SQUAD (FREELY LEVEL, SYNERGY 2 MEN + 1 WOMAN)   */}
      {/* ================================================================ */}
      {activeHubTab === 'my_team' && (
        <div className="space-y-6">
          {/* Top Banner: Authentic WWE SuperCard Team Hub */}
          <section className="relative rounded-2xl overflow-hidden border-2 border-emerald-400/40 bg-gradient-to-br from-[#141E2B] via-[#0C121B] to-[#070A10] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-6">
            <div className="absolute top-0 right-1/4 w-96 h-48 bg-emerald-500/10 blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-1/4 w-96 h-48 bg-amber-500/10 blur-3xl pointer-events-none" />

            {/* Top Header Row */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
              {/* Emblem & Team Details */}
              <div className="flex items-center gap-4">
                <div className="relative group shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setSelectingSlotRole('emblem');
                    }}
                    className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-3 border-amber-400 bg-slate-900 shadow-[0_0_28px_rgba(251,191,36,0.45)] cursor-pointer group-hover:scale-105 transition-transform duration-150"
                    title="اضغط لاختيار صورة مصغرة للمصارع لتكون شعار التيم"
                  >
                    <img
                      src={emblemTpl.imageUrl}
                      alt={emblemTpl.nameAr}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end justify-center pb-1">
                      <span className="text-[10px] font-black text-amber-300 flex items-center gap-0.5">
                        <Sparkles className="w-3 h-3" />
                        <span>تغيير</span>
                      </span>
                    </div>
                  </button>
                  <div
                    className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full text-[10px] font-black text-slate-950 shadow-md border border-white/20 flex items-center gap-1"
                    style={{ backgroundColor: levelInfo.badgeHex }}
                  >
                    <Crown className="w-3 h-3 fill-slate-950" />
                    <span>LV.{levelInfo.level}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-condensed text-xs font-black tracking-wider text-emerald-400">
                      WWE SUPERCARD · قسم التيمات
                    </span>
                    <span
                      className="font-condensed text-[11px] font-black px-2 py-0.5 rounded border shadow-sm"
                      style={{
                        borderColor: tierCfg.borderHex,
                        color: tierCfg.textHex,
                        backgroundColor: `${tierCfg.borderHex}15`,
                      }}
                    >
                      تير {tierCfg.nameEn}
                    </span>
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded text-white border border-white/10"
                      style={{ backgroundColor: `${levelInfo.badgeHex}25` }}
                    >
                      {levelInfo.nameAr}
                    </span>
                    <span className="font-mono text-xs font-bold text-amber-300 bg-black/60 px-2 py-0.5 rounded border border-amber-400/30">
                      كود: {teamId}
                    </span>
                    {serverMyTeam?.teamRank && (
                      <span className="font-stats text-[11px] font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                        الترتيب العام #{serverMyTeam.teamRank}
                      </span>
                    )}
                    {serverMyTeam && (
                      <span
                        className={`text-[11px] font-black px-2 py-0.5 rounded border ${
                          getTeamActivityBadge(serverMyTeam.activityStatus).cls
                        }`}
                      >
                        {getTeamActivityBadge(serverMyTeam.activityStatus).text}
                      </span>
                    )}
                    {serverMyTeam && (
                      <span className="font-stats text-[11px] font-black px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/35">
                        {formatStat(serverMyTeam.teamPoints ?? 0)} نقطة فريق
                      </span>
                    )}
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2">
                    <span>{teamNameInput || 'تيم الأبطال'}</span>
                  </h1>
                  <p className="text-xs text-slate-300 max-w-md line-clamp-1">
                    {teamMottoInput || 'قوة وسيطرة على حلبة السوبركارد'}
                  </p>
                </div>
              </div>

              {/* Action CTAs */}
              <div className="relative z-10 flex flex-wrap items-center gap-2.5">
                {/* Enter Team Battleground with this team */}
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playBell();
                    onGoToBattleground();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-red-600 to-rose-500 hover:brightness-110 text-white font-black text-xs sm:text-sm cursor-pointer shadow-[0_6px_20px_rgba(239,68,68,0.35)] flex items-center gap-2 transition-transform active:scale-95"
                  title="الدخول لحرب الباتل جراوند مع هذا الفريق"
                >
                  <Swords className="w-4 h-4" />
                  <span>دخول الباتل جراوند بالتيم</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveTeam}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm cursor-pointer shadow-[0_6px_20px_rgba(16,185,129,0.35)] flex items-center gap-2 transition-transform active:scale-95"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>حفظ وتثبيت التيم</span>
                </button>

                {serverMyTeam && (
                  <button
                    type="button"
                    onClick={handleLeaveCurrentTeam}
                    className="px-3.5 py-2.5 rounded-xl border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 text-red-200 font-black text-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>مغادرة الفريق</span>
                  </button>
                )}
              </div>
            </div>

            {/* ==================== TEAM LEVEL & EVOLUTION PROGRESS BAR ==================== */}
            <div className="relative z-10 rounded-xl bg-black/65 border border-white/10 p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs text-slate-950 shadow-md"
                    style={{ backgroundColor: levelInfo.badgeHex }}
                  >
                    {levelInfo.level}
                  </div>
                  <div>
                    <div className="text-sm font-black text-white flex items-center gap-2">
                      <span>مستوى التيم: {levelInfo.nameAr}</span>
                      <span className="text-xs text-slate-400 font-normal">
                        (المستوى {levelInfo.level} من 10)
                      </span>
                    </div>
                    <div className="text-[11px] text-amber-300 font-bold flex items-center gap-1 mt-0.5">
                      <Award className="w-3.5 h-3.5 text-amber-400" />
                      <span>ميزة المستوى: {levelInfo.perkAr}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs font-stats font-black text-emerald-300">
                    {formatStat(totalTeamXp)} نقطة تطوير (XP)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {nextLevelInfo ? (
                      <>
                        متبقي <strong className="text-white font-stats">{formatStat(xpNeededForNext)} XP</strong> للوصول لـ {nextLevelInfo.nameAr} (مستوى {nextLevelInfo.level})
                      </>
                    ) : (
                      <span className="text-amber-400 font-bold">أقصى مستوى أسطوري تم تحقيقه!</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Evolution XP Progress Bar */}
              <div className="space-y-1">
                <div className="h-4 rounded-full bg-slate-950 border border-white/15 overflow-hidden p-0.5 relative">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPercent}%` }}
                    transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full rounded-full bg-gradient-to-l from-emerald-400 via-teal-400 to-amber-400 shadow-[0_0_16px_rgba(16,185,129,0.7)]"
                  />
                  <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white drop-shadow">
                    {progressPercent}% نحو المستوى التالي
                  </div>
                </div>
                <p className="text-[11px] text-slate-300">
                  💡 <strong className="text-emerald-300">تطوير التيم:</strong> كل ما تضيف كارد جديد أو تحط كروت أقوى في الخانات الثلاث، التيم بيتطور ويكسب نقاط XP ويرتفع مستواه!
                </p>
              </div>

              {/* Health & Power Meter Strip */}
              <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-900/60 rounded-lg p-2.5 border border-white/5 space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-rose-400 flex items-center gap-1.5">
                      <Heart className="w-3.5 h-3.5 fill-rose-400" />
                      <span>مؤشر صحة التيم (Health)</span>
                    </span>
                    <span className="font-stats text-white">{healthPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-l from-rose-500 to-amber-400 rounded-full"
                      style={{ width: `${healthPercent}%` }}
                    />
                  </div>
                </div>

                <div className="bg-slate-900/60 rounded-lg p-2.5 border border-white/5 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-slate-400 font-bold">إجمالي قوة التيم (OVR)</div>
                    <div className="text-lg font-stats font-black text-amber-300">
                      {formatStat(teamTotalOvr)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400 font-bold">أعضاء التشكيلة</div>
                    <div className="text-sm font-black text-emerald-400">
                      {assignedCards.length} / 3 كروت
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ==================== INVITE FRIENDS CARD & LINK ==================== */}
          <section className="rounded-2xl border border-amber-400/35 bg-gradient-to-r from-[#211608] via-[#141824] to-[#0A0D15] p-5 space-y-3.5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <span>دعوة وإضافة الأصدقاء إلى فريقك</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      مباشر أونلاين
                    </span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    شارك كود الفريق أو أرسل الرابط لأصحابك ليدخلوا معك في الفريق فوراً ويظهروا في الباتل جراوند!
                  </p>
                </div>
              </div>

              {/* Action Buttons: Copy Code & Copy Link */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyTeamCode}
                  className="px-3.5 py-2 rounded-xl bg-black/60 border border-amber-400/50 hover:bg-black text-amber-300 text-xs font-black cursor-pointer flex items-center gap-1.5 transition-all"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedCode ? 'تم نسخ الكود!' : `كود: ${teamId}`}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="px-4 py-2 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-400 hover:brightness-110 text-slate-950 text-xs font-black cursor-pointer flex items-center gap-1.5 shadow-md transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{copiedLink ? '✓ تم نسخ الرابط!' : 'نسخ رابط الدعوة المباشر'}</span>
                </button>

                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                    `انضم إلى فريقي (${teamNameInput}) في لعبة بطاقات سوبر كارد المصارعة! اضغط على الرابط للدخول معي مباشرة: ${window.location.origin}${window.location.pathname}?team=${teamId}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5"
                >
                  <span>واتساب</span>
                </a>
              </div>
            </div>

            {/* Online Members in Team */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400">
                  الأعضاء المنضمون حالياً (اضغط لعرض بطاقاتهم):
                </span>
                <div className="flex items-center -space-x-1.5">
                  {(serverMyTeam?.members || [
                    {
                      clientId,
                      name: save.playerName,
                      avatarTemplateId: save.avatarTemplateId || emblemId,
                      teamSlotCards: myCompactSlotCards,
                      rosterPreview: myCompactRosterPreview,
                    },
                  ]).map((m, idx) => {
                    const tpl = getTemplate(m.avatarTemplateId || 'roman_reigns');
                    return (
                      <button
                        type="button"
                        key={m.clientId || idx}
                        onClick={() => handleOpenMemberInspector(m, serverMyTeam)}
                        className="w-8 h-8 rounded-full overflow-hidden border-2 border-amber-400 bg-slate-800 shadow cursor-pointer hover:scale-110 transition-transform"
                        title={`عرض بطاقات ${m.name}`}
                      >
                        <img
                          src={tpl.imageUrl}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="text-[11px] text-slate-400">
                اضغط على صورة أي عضو لعرض تشكيلته وكروته الكاملة فوراً.
              </div>
            </div>
          </section>

          {/* ==================== TEAM SETTINGS & 3 SQUAD SLOTS ==================== */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column (4 cols): Team Details & Live Team Chat */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#0F1521] p-5 space-y-3.5 shadow-xl">
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-amber-400" />
                  <span>تعديل بيانات وهوية الفريق</span>
                </h2>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">اسم الفريق</label>
                    <input
                      type="text"
                      value={teamNameInput}
                      onChange={(e) => setTeamNameInput(e.target.value)}
                      maxLength={30}
                      placeholder="مثال: تحالف الأساطير الخارق"
                      className="w-full bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-400 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      شعار التيم / الكلمة الحماسية
                    </label>
                    <input
                      type="text"
                      value={teamMottoInput}
                      onChange={(e) => setTeamMottoInput(e.target.value)}
                      maxLength={50}
                      placeholder="مثال: قوة وسيطرة على حلبة السوبركارد"
                      className="w-full bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-400 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      صورة المصارع المصغرة (شعار التيم)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setSelectingSlotRole('emblem');
                      }}
                      className="w-full py-2.5 px-3 rounded-xl border border-amber-400/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold text-xs cursor-pointer flex items-center justify-between transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <img
                          src={emblemTpl.imageUrl}
                          alt={emblemTpl.nameAr}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover border border-amber-400"
                        />
                        <span>{emblemTpl.nameAr}</span>
                      </div>
                      <span className="text-[11px] underline">تغيير الصورة</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-bold flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5 text-orange-400" />
                        <span>تطوير سريع ببنك الـ XP</span>
                      </span>
                      <span className="font-stats font-black text-amber-300">{save.xpBank} XP متاح</span>
                    </div>
                    <button
                      type="button"
                      disabled={save.xpBank < 100}
                      onClick={() => handleBoostTeamXp(100)}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        save.xpBank >= 100
                          ? 'bg-gradient-to-l from-orange-500 to-amber-400 hover:brightness-110 text-slate-950 cursor-pointer shadow-md'
                          : 'bg-white/5 text-slate-500 cursor-not-allowed border border-white/5'
                      }`}
                    >
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>تغذية التيم بـ 100 XP (+200 نقطة تطور)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Dedicated Team Members Roster Sidebar */}
              <div className="rounded-2xl border border-emerald-500/25 bg-[#0F1521] p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between text-white font-black text-xs border-b border-white/10 pb-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    <span>
                      قائمة أعضاء الفريق ({serverMyTeam ? serverMyTeam.members.length : 0}/
                      {serverMyTeam?.maxSize ?? 10})
                    </span>
                  </div>
                  {serverMyTeam && (
                    <span className="text-[10px] text-amber-300 font-bold">
                      {serverMyTeam.leaderId === clientId ? 'أنت القائد' : 'عضو نشط'}
                    </span>
                  )}
                </div>

                {!serverMyTeam || serverMyTeam.members.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-3 text-center">
                    لست منضماً لأي فريق أونلاين حالياً. ابحث عن فريق أو أنشئ فريقك لتظهر قائمة الأعضاء هنا.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {serverMyTeam.members.map((member) => {
                      const tpl = getTemplate(member.avatarTemplateId || 'roman_reigns');
                      const isLeader = member.clientId === serverMyTeam.leaderId;
                      const isCoLeader = (serverMyTeam.coLeaderIds ?? []).includes(member.clientId);
                      const isMe = member.clientId === clientId;
                      const iAmLeader = serverMyTeam.leaderId === clientId;
                      const previewCount =
                        member.rosterPreview?.length || (isMe ? myCompactRosterPreview.length : 0);

                      return (
                        <div
                          key={member.clientId}
                          onClick={() => handleOpenMemberInspector(member, serverMyTeam)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenMemberInspector(member, serverMyTeam);
                            }
                          }}
                          className={`rounded-xl border p-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isMe
                              ? 'border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-400'
                              : 'border-white/10 bg-black/40 hover:border-amber-400/50'
                          }`}
                          title="اضغط لعرض بطاقات وتشكيلة هذا العضو"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={tpl.imageUrl}
                              alt={member.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover object-top border border-amber-400/70 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-black text-white truncate">
                                {member.name} {isMe ? '(أنت)' : ''}
                              </div>
                              <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5">
                                {isLeader ? (
                                  <span className="text-amber-300">القائد</span>
                                ) : isCoLeader ? (
                                  <span className="text-sky-300">مساعد القائد</span>
                                ) : (
                                  <span>عضو</span>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-300 font-stats">
                                  {previewCount > 0 ? `${previewCount} بطاقة` : 'عرض البطاقات'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {iAmLeader && !isMe && (
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleToggleCoLeader(member.clientId)}
                                className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 text-[10px] font-bold cursor-pointer"
                                title={isCoLeader ? 'إلغاء المساعد' : 'تعيين مساعد قائد'}
                              >
                                {isCoLeader ? 'إزالة مساعد' : 'مساعد'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTransferLeadership(member.clientId)}
                                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] font-bold cursor-pointer"
                                title="تسليم قيادة الفريق"
                              >
                                نقل القيادة
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Real-time Team Chat Box (Text + Voice) */}
              <div className="rounded-2xl border border-white/10 bg-[#0F1521] p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between text-white font-black text-xs">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                    <span>شات الفريق المباشر (نص + فويس)</span>
                  </div>
                </div>

                <div className="h-48 overflow-y-auto space-y-2 pr-1 text-xs">
                  {(serverMyTeam?.chat || [
                    {
                      id: 'intro',
                      senderId: 'sys',
                      senderName: 'النظام',
                      text: 'مرحباً بكم في شات الفريق! يمكنك إرسال رسائل نصية أو تسجيل فويس لزملائك.',
                      timestamp: Date.now(),
                    },
                  ]).map((msg) => (
                    <div key={msg.id} className="bg-black/40 border border-white/5 rounded-lg p-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-black text-amber-300">{msg.senderName}</span>
                        <span className="text-slate-500 font-mono">
                          {new Date(msg.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      {msg.text && <p className="text-slate-200 text-[11px] break-words">{msg.text}</p>}
                      {msg.voiceUrl && (
                        <div className="rounded-lg bg-black/55 border border-emerald-400/30 p-1.5 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300">
                            <span className="flex items-center gap-1">
                              <Mic className="w-3 h-3" />
                              <span>رسالة صوتية</span>
                            </span>
                            {msg.voiceDurationSec ? (
                              <span className="font-mono">{msg.voiceDurationSec}ث</span>
                            ) : null}
                          </div>
                          <audio controls preload="none" src={msg.voiceUrl} className="w-full h-8" />
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                {micError && (
                  <div className="text-[11px] font-bold text-rose-300 bg-rose-950/45 border border-rose-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                    <MicOff className="w-3.5 h-3.5 shrink-0" />
                    <span>{micError}</span>
                  </div>
                )}

                {recordingVoice ? (
                  <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 px-2.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-black text-rose-200">
                      <Mic className="w-3.5 h-3.5 text-rose-400" />
                      <span>جاري التسجيل...</span>
                      <span className="font-mono text-white">
                        {String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:
                        {String(voiceSeconds % 60).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCancelTeamVoice}
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFinishTeamVoice()}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black cursor-pointer flex items-center gap-1"
                      >
                        <Square className="w-3 h-3 fill-slate-950" />
                        <span>إرسال</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSendChat} className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                    <button
                      type="button"
                      disabled={uploadingVoice || !serverMyTeam}
                      onClick={() => void handleStartTeamVoice()}
                      className="p-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/50 text-rose-200 cursor-pointer disabled:opacity-40 shrink-0"
                      title="تسجيل رسالة صوتية للتيم (فويس)"
                    >
                      <Mic className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="اكتب رسالة لأعضاء التيم..."
                      maxLength={150}
                      className="flex-1 min-w-0 bg-[#080C14] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || uploadingVoice}
                      className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 text-slate-950 font-black cursor-pointer shrink-0"
                      title="إرسال"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Right Column (8 cols): Exactly 3 Member Slots (2 Men + 1 Woman) */}
            <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0F1521] p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Crown className="w-4 h-4 text-emerald-400" />
                    <span>تشكيلة التيم الرسمية (اتنين ولاد + واحدة بنت فقط)</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    حسب القوانين: يجب وضع مصارعين اثنين من قسم الرجال، ومصارعة واحدة فقط من قسم السيدات.
                  </p>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-400/30 text-[11px] font-bold text-emerald-300">
                  {assignedCards.length}/3 مكتمل
                </div>
              </div>

              {/* 3 Slots Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {slots.map((slot) => {
                  const assignedCard = roster.find((c) => c.instanceId === slot.cardInstanceId);
                  const tpl = assignedCard ? getTemplate(assignedCard.templateId) : null;
                  const isWoman = slot.role === 'woman';

                  return (
                    <div
                      key={slot.role}
                      className={`rounded-xl border p-4 flex flex-col items-center text-center gap-3 relative transition-all ${
                        isWoman
                          ? 'border-purple-500/40 bg-gradient-to-b from-[#1C122C]/70 to-[#0A0713]/90'
                          : 'border-blue-500/40 bg-gradient-to-b from-[#10192A]/70 to-[#070B13]/90'
                      }`}
                    >
                      {/* Division Badge Tag */}
                      <div
                        className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded text-[10px] font-black border ${
                          isWoman
                            ? 'bg-purple-500/20 text-purple-300 border-purple-400/40'
                            : 'bg-blue-500/20 text-blue-300 border-blue-400/40'
                        }`}
                      >
                        {isWoman ? '🚺 مصارعة (بنت)' : '🚹 مصارع (ولد)'}
                      </div>

                      {/* Slot Title */}
                      <div className="text-xs font-black text-white mt-4">{slot.titleAr}</div>

                      {/* Card Visual or Empty Placeholder */}
                      {assignedCard && tpl ? (
                        <div className="flex flex-col items-center gap-2">
                          <SuperCard card={assignedCard} size="sm" />
                          <div className="space-y-0.5">
                            <div className="text-xs font-black text-amber-300">{tpl.nameAr}</div>
                            <div className="font-stats text-[11px] text-slate-300">
                              OVR {formatStat(getCardOverall(assignedCard))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setSelectingSlotRole(slot.role);
                          }}
                          className="w-28 h-40 rounded-xl border-2 border-dashed border-white/20 hover:border-emerald-400 bg-black/40 hover:bg-black/60 flex flex-col items-center justify-center text-xs text-slate-400 p-2 cursor-pointer transition-all group"
                        >
                          <Plus className="w-8 h-8 text-slate-500 group-hover:text-emerald-400 group-hover:scale-110 transition-transform mb-1" />
                          <span className="font-bold text-white group-hover:text-emerald-300">
                            {isWoman ? 'أضيفي بنت' : 'أضف ولد'}
                          </span>
                          <span className="text-[10px] text-slate-500 mt-1">اضغط للاختيار</span>
                        </button>
                      )}

                      {/* Controls: Change or Remove */}
                      <div className="w-full flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setSelectingSlotRole(slot.role);
                          }}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-black cursor-pointer transition-colors ${
                            assignedCard
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          }`}
                        >
                          {assignedCard ? 'تبديل الكارد' : 'اختيار كارد'}
                        </button>

                        {assignedCard && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSlotCard(slot.role)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 cursor-pointer"
                            title="تفريغ الخانة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  💡 عند امتلاء الخانات الثلاث (ولدين + بنت) يحصل التيم على <strong className="text-amber-300 font-bold">بونص تناغم أسطوري (+1,500 XP)</strong> يطور مستواه فوراً!
                </span>
                <button
                  type="button"
                  onClick={onGoToBattleground}
                  className="px-3 py-1.5 rounded-lg bg-red-600/30 hover:bg-red-600/50 text-red-300 border border-red-500/30 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>انتقل لمعارك الباتل جراوند</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: SEARCH & EXPLORE ALL TEAMS IN THE SERVER                  */}
      {/* ================================================================ */}
      {activeHubTab === 'browse_teams' && (
        <section className="rounded-2xl border border-white/10 bg-[#0F1521] p-5 space-y-5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                <span>سيرفر التيمات المتاحة أونلاين ({serverTeams.length})</span>
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                تصفح التيمات بصور المصارعين والمستويات، وانضم لأي تيم لتلعب معه مباشرة في الباتل جراوند.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveHubTab('create_team')}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء تيمك الخاص</span>
            </button>
          </div>

          {/* Search Input Filter */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الفريق أو كود التيم (مثال: TM-ARAB1 أو تحالف الأساطير)..."
              className="w-full bg-[#080C14] border border-white/15 rounded-xl pr-10 pl-4 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
          </div>

          {/* Teams Grid */}
          {filteredSearchTeams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-black/30 p-10 text-center space-y-2">
              <Users className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-300">
                {searchQuery.trim()
                  ? `لا توجد نتائج بحث مطابقة لـ "${searchQuery}".`
                  : 'لا توجد فرق منشأة حالياً في السيرفر.'}
              </p>
              <p className="text-xs text-slate-500">
                يمكنك إنشاء فريقك الآن وسيظهر لجميع اللاعبين الآخرين في السيرفر والبحث!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSearchTeams.map((t) => {
                const isMine = (serverMyTeam?.id || teamId) === t.id;
                const full = t.memberCount >= t.maxSize;
                const locked = t.status === 'IN_BATTLE';
                const tpl = getTemplate(t.emblemTemplateId || 'roman_reigns');

                return (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all ${
                      isMine
                        ? 'border-emerald-500/50 bg-gradient-to-br from-[#11241C] to-[#0A1016] shadow-[0_0_20px_rgba(16,185,129,0.2)]'
                        : 'border-white/10 bg-[#090D15] hover:border-amber-400/50'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      {/* Team Wrestler Emblem */}
                      <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-amber-400 bg-slate-900 shrink-0 shadow-lg">
                        <img
                          src={tpl.imageUrl}
                          alt={t.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <h3 className="font-black text-sm text-white truncate">{t.name}</h3>
                          <span className="font-stats text-xs font-black text-amber-300 shrink-0">
                            {t.memberCount}/{t.maxSize}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {t.teamRank && (
                            <span className="font-stats text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                              #{t.teamRank}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${
                              getTeamActivityBadge(t.activityStatus).cls
                            }`}
                          >
                            {getTeamActivityBadge(t.activityStatus).text}
                          </span>
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-white/10">
                            LV.{t.level || 1}
                          </span>
                          <span className="font-stats text-[10px] font-bold text-cyan-300">
                            {formatStat(t.teamPoints ?? 0)} نقطة
                          </span>
                          <span className="text-[10px] font-mono text-emerald-400">{t.id}</span>
                        </div>

                        <p className="text-[11px] text-slate-300 mt-1 line-clamp-1">
                          {t.motto || 'تحالف أبطال الحلبة في السوبركارد'}
                        </p>
                      </div>
                    </div>

                    {/* Member Avatars Preview */}
                    <div className="flex items-center justify-between text-[11px] border-t border-white/10 pt-2 text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>الأعضاء:</span>
                        <div className="flex items-center -space-x-1">
                          {t.members.slice(0, 5).map((m, idx) => (
                            <button
                              type="button"
                              key={m.clientId || idx}
                              onClick={() => handleOpenMemberInspector(m, t)}
                              className="w-6 h-6 rounded-full overflow-hidden border border-amber-400/70 bg-slate-800 cursor-pointer hover:scale-110 transition-transform"
                              title={`عرض بطاقات ${m.name}`}
                            >
                              <img
                                src={getTemplate(m.avatarTemplateId || 'roman_reigns').imageUrl}
                                alt={m.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <span className="text-[10px] text-emerald-400">
                        {t.status === 'LOBBY'
                          ? 'مفتوح للانضمام'
                          : t.status === 'QUEUED'
                            ? 'في طابور الخصم'
                            : 'في معركة'}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isMine || full || locked || Boolean(serverMyTeam && serverMyTeam.id !== t.id)}
                      onClick={() => handleJoinServerTeam(t.id)}
                      className={`w-full py-2 rounded-xl font-black text-xs cursor-pointer transition-all ${
                        isMine
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                          : serverMyTeam && serverMyTeam.id !== t.id
                            ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                            : locked
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : full
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md'
                      }`}
                    >
                      {isMine
                        ? '✓ أنت في هذا الفريق'
                        : serverMyTeam && serverMyTeam.id !== t.id
                          ? 'غادر فريقك الحالي أولاً'
                          : locked
                            ? 'الفريق في معركة'
                            : full
                              ? 'الفريق مكتمل'
                              : 'انضمام لهذا التيم'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* TAB 3: CREATE NEW TEAM AND REGISTER TO SERVER                   */}
      {/* ================================================================ */}
      {activeHubTab === 'create_team' && (
        <section className="rounded-2xl border border-white/10 bg-[#0F1521] p-6 max-w-2xl mx-auto space-y-5 shadow-2xl">
          <div className="border-b border-white/10 pb-4">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-rose-400" />
              <span>إنشاء تيم جديد ونشره في السيرفر</span>
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              أنشئ فريقك باسم وصورة مصارع من اختيارك، وسيظهر التيم فوراً لكل اللاعبين في البحث وسيرفر الباتل جراوند.
            </p>
          </div>

          {serverMyTeam && (
            <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200 font-bold">
              <span>أنت منضم حالياً في "{serverMyTeam.name}". غادر فريقك الحالي أولاً لإنشاء فريق جديد.</span>
              <button
                type="button"
                onClick={handleLeaveCurrentTeam}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-black cursor-pointer"
              >
                مغادرة الفريق الحالي
              </button>
            </div>
          )}

          <form onSubmit={handleCreateNewTeamSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">اسم الفريق</label>
              <input
                type="text"
                required
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                maxLength={28}
                placeholder="مثال: تحالف الملوك الأسطوري"
                className="w-full bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                شعار التيم / الكلمة الحماسية
              </label>
              <input
                type="text"
                value={newTeamMotto}
                onChange={(e) => setNewTeamMotto(e.target.value)}
                maxLength={50}
                placeholder="مثال: قوة وسيطرة على حلبة السوبركارد"
                className="w-full bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                صورة المصارع المصغرة (شعار التيم)
              </label>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setSelectingSlotRole('new_team_emblem');
                }}
                className="w-full py-2.5 px-3 rounded-xl border border-rose-400/50 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold text-xs cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <img
                    src={getTemplate(newTeamEmblem).imageUrl}
                    alt={getTemplate(newTeamEmblem).nameAr}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-rose-400"
                  />
                  <span>{getTemplate(newTeamEmblem).nameAr}</span>
                </div>
                <span className="text-[11px] underline">تغيير صورة المصارع</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                أقصى عدد للأعضاء في التيم
              </label>
              <select
                value={newTeamMaxSize}
                onChange={(e) => setNewTeamMaxSize(Number(e.target.value))}
                className="w-full bg-[#080C14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-400"
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <option key={num} value={num}>
                    {num} أعضاء {num === 10 ? '(الحد الأقصى 10 ضد 10)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="submit"
                className="flex-1 py-3 rounded-xl bg-gradient-to-l from-rose-600 to-pink-500 hover:brightness-110 text-white font-black text-sm cursor-pointer shadow-lg"
              >
                إنشاء الفريق ونشره في السيرفر الآن
              </button>
              <button
                type="button"
                onClick={() => setActiveHubTab('my_team')}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </section>
      )}

      {/* ==================== CARD & EMBLEM PICKER MODAL ==================== */}
      {selectingSlotRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-[#111724] border-2 border-emerald-400/60 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  {selectingSlotRole === 'emblem' || selectingSlotRole === 'new_team_emblem' ? (
                    <>
                      <Sparkles className="w-5 h-5 text-amber-400" />
                      <span>اختر صورة مصغرة للمصارع (شعار التيم)</span>
                    </>
                  ) : selectingSlotRole === 'woman' ? (
                    <>
                      <span className="text-purple-400">🚺</span>
                      <span>اختيار مصارعة (بنت) للخانة الثالثة</span>
                    </>
                  ) : (
                    <>
                      <span className="text-blue-400">🚹</span>
                      <span>
                        اختيار مصارع (ولد) لـ{' '}
                        {selectingSlotRole === 'man_1' ? 'الخانة الأولى' : 'الخانة الثانية'}
                      </span>
                    </>
                  )}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectingSlotRole === 'emblem' || selectingSlotRole === 'new_team_emblem'
                    ? 'اختر أي مصارع ليكون الوجه الرسمي وشعار التيم في القوائم والمباريات.'
                    : selectingSlotRole === 'woman'
                    ? 'مسموح فقط بالمصارعات السيدات (بنات) لهذه الخانة.'
                    : 'مسموح فقط بالمصارعين الرجال (أولاد) لهذه الخانة.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectingSlotRole(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-200 cursor-pointer"
              >
                إغلاق
              </button>
            </div>

            {/* Emblem Filter Tabs */}
            {(selectingSlotRole === 'emblem' || selectingSlotRole === 'new_team_emblem') && (
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="text-slate-400">تصفية:</span>
                <button
                  type="button"
                  onClick={() => setEmblemGenderFilter('all')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    emblemGenderFilter === 'all'
                      ? 'bg-amber-400 text-slate-950 font-black'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  كل المصارعين
                </button>
                <button
                  type="button"
                  onClick={() => setEmblemGenderFilter('men')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    emblemGenderFilter === 'men'
                      ? 'bg-blue-400 text-slate-950 font-black'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  رجال فقط
                </button>
                <button
                  type="button"
                  onClick={() => setEmblemGenderFilter('women')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    emblemGenderFilter === 'women'
                      ? 'bg-purple-400 text-slate-950 font-black'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  سيدات فقط
                </button>
              </div>
            )}

            {/* Modal Body Grid */}
            <div className="overflow-y-auto flex-1 pr-1 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {selectingSlotRole === 'emblem' || selectingSlotRole === 'new_team_emblem' ? (
                allTemplates
                  .filter((tpl) => {
                    if (emblemGenderFilter === 'men') return tpl.division === 'men';
                    if (emblemGenderFilter === 'women') return tpl.division === 'women';
                    return true;
                  })
                  .map((tpl) => {
                    const isCurrent =
                      selectingSlotRole === 'emblem'
                        ? emblemId === tpl.id
                        : newTeamEmblem === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          if (selectingSlotRole === 'emblem') {
                            setEmblemId(tpl.id);
                          } else {
                            setNewTeamEmblem(tpl.id);
                          }
                          setSelectingSlotRole(null);
                        }}
                        className={`relative rounded-xl border p-2 flex flex-col items-center gap-2 cursor-pointer transition-all ${
                          isCurrent
                            ? 'border-amber-400 bg-amber-500/20 shadow-[0_0_16px_rgba(251,191,36,0.4)]'
                            : 'border-white/10 bg-black/40 hover:border-emerald-400 hover:bg-black/60'
                        }`}
                      >
                        <div className="relative w-16 h-16 rounded-xl overflow-hidden border border-white/20">
                          <img
                            src={tpl.imageUrl}
                            alt={tpl.nameAr}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        </div>
                        <span className="text-xs font-black text-white text-center line-clamp-1">
                          {tpl.nameAr}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {tpl.division === 'women' ? '🚺 سيدة' : '🚹 رجل'}
                        </span>
                        {isCurrent && (
                          <div className="absolute top-1 right-1 p-1 bg-amber-400 rounded-full text-slate-950">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </button>
                    );
                  })
              ) : (
                roster
                  .filter((card) => {
                    const tpl = getTemplate(card.templateId);
                    if (selectingSlotRole === 'woman') {
                      return tpl.division === 'women';
                    }
                    return tpl.division === 'men';
                  })
                  .sort((a, b) => getCardOverall(b) - getCardOverall(a))
                  .map((card) => {
                    const tpl = getTemplate(card.templateId);
                    const isAlreadyAssigned = slots.some(
                      (s) => s.cardInstanceId === card.instanceId && s.role !== selectingSlotRole
                    );

                    return (
                      <button
                        key={card.instanceId}
                        type="button"
                        onClick={() => handleAssignCard(card.instanceId)}
                        className={`relative rounded-xl border p-2 flex flex-col items-center gap-1.5 cursor-pointer transition-all ${
                          isAlreadyAssigned
                            ? 'border-yellow-400/40 bg-yellow-500/10 hover:border-amber-400'
                            : 'border-white/10 bg-black/40 hover:border-emerald-400 hover:bg-black/60'
                        }`}
                      >
                        <SuperCard card={card} size="sm" />
                        <span className="text-xs font-black text-white line-clamp-1">
                          {tpl.nameAr}
                        </span>
                        <span className="font-stats text-[10px] text-amber-300">
                          OVR {formatStat(getCardOverall(card))}
                        </span>
                        {isAlreadyAssigned && (
                          <span className="text-[9px] text-yellow-300 font-bold bg-black/60 px-1.5 py-0.5 rounded">
                            مستخدم في خانة أخرى
                          </span>
                        )}
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MEMBER CARDS & LINEUP INSPECTOR MODAL ==================== */}
      {inspectingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto"
          onClick={() => setInspectingMember(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-[#111724] border-2 border-amber-400/55 p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={getTemplate(inspectingMember.avatarTemplateId || 'roman_reigns').imageUrl}
                  alt={inspectingMember.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover object-top border-2 border-amber-400 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-lg font-black text-white truncate">{inspectingMember.name}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span className="text-amber-300 font-bold">{inspectingMember.roleLabel}</span>
                    {inspectingMember.teamName ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-300 font-bold">{inspectingMember.teamName}</span>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingMember(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-5 pr-1">
              {/* Member's 3-slot Team Lineup */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-emerald-300 flex items-center gap-1.5">
                    <Crown className="w-4 h-4" />
                    <span>تشكيلة العضو الأساسية في التيم (3 بطاقات)</span>
                  </h4>
                  <span className="font-stats text-xs text-slate-400">
                    {inspectingMember.teamSlotCards.length} / 3
                  </span>
                </div>
                {inspectingMember.teamSlotCards.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-black/35 p-4 text-center text-xs text-slate-400">
                    لم يقم هذا اللاعب بمزامنة بطاقات التيم الخاصة به بعد.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 justify-items-center bg-black/35 rounded-xl border border-white/10 p-3">
                    {inspectingMember.teamSlotCards.map((card) => (
                      <div key={card.instanceId} className="flex flex-col items-center gap-1">
                        <SuperCard card={card} size="sm" />
                        <span className="font-stats text-[10px] font-black text-amber-300">
                          OVR {formatStat(getCardOverall(card))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Member's Owned Cards Roster Preview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-white flex items-center gap-1.5">
                    <User className="w-4 h-4 text-amber-400" />
                    <span>بطاقات المصارعين في حساب {inspectingMember.name}</span>
                  </h4>
                  <span className="font-stats text-xs text-amber-300">
                    {inspectingMember.rosterPreview.length} بطاقة
                  </span>
                </div>
                {inspectingMember.rosterPreview.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-black/35 p-6 text-center text-xs text-slate-400">
                    لا توجد بطاقات متاحة للعرض حالياً لهذا العضو (تظهر تلقائياً عند اتصاله بالسيرفر).
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 justify-items-center">
                    {inspectingMember.rosterPreview.map((card) => {
                      const tpl = getTemplate(card.templateId);
                      return (
                        <div
                          key={card.instanceId}
                          className="rounded-xl border border-white/10 bg-black/40 p-2 flex flex-col items-center gap-1 w-full"
                        >
                          <SuperCard card={card} size="sm" />
                          <span className="text-[11px] font-black text-white truncate max-w-full">
                            {tpl.nameAr}
                          </span>
                          <span className="font-stats text-[10px] text-amber-300">
                            OVR {formatStat(getCardOverall(card))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
