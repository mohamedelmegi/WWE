import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PlusCircle,
  Search,
  Send,
  Shield,
  Sparkles,
  Square,
  Swords,
  Trophy,
  User,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { STAT_LABELS, TIER_CONFIG, TIER_ORDER } from '../data/wrestlers';
import { CustomTeamData, PlayerCard, StatKey, TeamActivityStatus, TierId } from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import { createCard, formatStat, getCardOverall, getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { RingBattleStage } from './RingBattleStage';
import { SuperCard } from './SuperCard';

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

interface TbgBattleCard extends PlayerCard {
  charges: number;
}

interface TbgBattleMember {
  clientId: string;
  name: string;
  avatarTemplateId?: string;
  isBot: boolean;
  attacksRemaining: number;
  pointsScored: number;
  cards: TbgBattleCard[];
  usedCardIds?: string[];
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

interface TbgBattleView {
  id: string;
  phase: 'PREP' | 'ATTACK' | 'FINISHED';
  prepEndsAt: number;
  mySide: 'A' | 'B';
  yourTeam: {
    teamId: string;
    name: string;
    isBot: boolean;
    points: number;
    members: TbgBattleMember[];
  };
  opponentTeam: {
    teamId: string;
    name: string;
    isBot: boolean;
    points: number;
    members: TbgBattleMember[];
  };
  attackedTargetKeys?: string[];
  logs: TbgBattleLog[];
  rewardClaimed: boolean;
}

interface TbgRemoteState {
  teams: TbgTeamSnapshot[];
  myTeam: TbgMyTeam | null;
  battle: TbgBattleView | null;
}

interface AttackOutcomeData {
  attackerCard: TbgBattleCard;
  defenderCard: TbgBattleCard;
  defenderMemberName: string;
  stats: StatKey[];
  atkScore: number;
  defScore: number;
  winner: 'player' | 'opponent' | 'draw';
  pointsAwarded: number;
}

interface TeamBattlegroundProps {
  playerName: string;
  playerAvatar?: string;
  authUid?: string | null;
  roster?: PlayerCard[];
  customTeam?: CustomTeamData;
  onChangePlayerName: (name: string) => void;
  tbgCharges: number;
  onSpendRedCharge: () => boolean;
  onClaimBattleReward: (params: {
    wonBattle: boolean;
    rewardCards: PlayerCard[];
    creditsEarned: number;
    picksEarned: number;
  }) => void;
  onGoToDraft: () => void;
  onGoToRtg: () => void;
  onGoToTeams?: () => void;
}

function getTeamActivityMeta(status?: TeamActivityStatus): { text: string; cls: string } {
  if (status === 'HIGH') {
    return { text: 'اكتف قوي', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' };
  }
  if (status === 'MEDIUM') {
    return { text: 'متوسط', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' };
  }
  return { text: 'خامل', cls: 'bg-slate-600/25 text-slate-300 border-slate-500/40' };
}

function formatCountdownMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getChargePowerPercent(charges: number): number {
  if (charges <= 0) return 52;
  if (charges === 1) return 78;
  if (charges === 2) return 104;
  return 132;
}

function generateTbgEndRewardCards(wonBattle: boolean, teamTier?: TierId): PlayerCard[] {
  const pool = [
    'cm_punk',
    'penta',
    'roman_reigns',
    'triple_h',
    'cody_rhodes',
    'rhea_ripley',
    'liv_morgan',
    'dominik_mysterio',
    'stephanie_vaquer',
    'aj_lee',
    'alexa_bliss',
    'seth_rollins',
  ];
  const pickTpl = () => pool[Math.floor(Math.random() * pool.length)];

  if (wonBattle) {
    const resolvedTier: TierId =
      teamTier && TIER_ORDER.includes(teamTier) ? teamTier : 'biomech';
    const tierIdx = TIER_ORDER.indexOf(resolvedTier);
    const prevTier: TierId = TIER_ORDER[Math.max(0, tierIdx - 1)];

    const mainMaxLvl = TIER_CONFIG[resolvedTier].maxLevel;
    const prevMaxLvl = TIER_CONFIG[prevTier].maxLevel;

    // Winner receives: 1 card of team's tier + 2 cards of previous tier
    return [
      createCard(pickTpl(), resolvedTier, Math.max(6, Math.floor(mainMaxLvl * 0.4)), false),
      createCard(pickTpl(), prevTier, Math.max(4, Math.floor(prevMaxLvl * 0.35)), false),
      createCard(pickTpl(), prevTier, Math.max(4, Math.floor(prevMaxLvl * 0.35)), false),
    ];
  }

  // Losing team consolation: 1 weak card
  const weakTier: TierId = Math.random() < 0.5 ? 'brawler' : 'swarm';
  return [createCard(pickTpl(), weakTier, 2, false)];
}

const RedChargeMeter: React.FC<{ charges: number; compact?: boolean }> = ({ charges, compact = false }) => {
  return (
    <div
      className={`flex items-center justify-between gap-1.5 rounded-lg border ${
        charges >= 3
          ? 'border-red-500/70 bg-red-950/60'
          : 'border-red-500/30 bg-black/70'
      } ${compact ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}
    >
      <div className="flex items-center gap-1">
        {[0, 1, 2].map((idx) => {
          const filled = idx < charges;
          return (
            <span
              key={idx}
              className={`h-2.5 w-3.5 rounded-sm transition-all ${
                filled
                  ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                  : 'bg-slate-800 border border-red-500/25'
              }`}
            />
          );
        })}
      </div>
      <span className="font-stats text-[10px] font-black text-red-300">
        {charges}/3 ({getChargePowerPercent(charges)}%)
      </span>
    </div>
  );
};

const MemberAvatar: React.FC<{ avatarTemplateId?: string; size?: 'sm' | 'md' }> = ({
  avatarTemplateId,
  size = 'sm',
}) => {
  const dim = size === 'md' ? 'w-7 h-7' : 'w-5 h-5';
  if (!avatarTemplateId) {
    return (
      <span
        className={`${dim} rounded-full bg-slate-800 border border-amber-400/40 flex items-center justify-center shrink-0`}
      >
        <Shield className="w-3 h-3 text-amber-400" />
      </span>
    );
  }
  const tpl = getTemplate(avatarTemplateId);
  return (
    <img
      src={tpl.imageUrl}
      alt={tpl.nameAr}
      referrerPolicy="no-referrer"
      className={`${dim} rounded-full object-cover object-top border border-amber-400/60 bg-slate-900 shrink-0`}
    />
  );
};

export const TeamBattleground: React.FC<TeamBattlegroundProps> = ({
  playerName,
  playerAvatar,
  authUid,
  roster = [],
  customTeam,
  onChangePlayerName,
  tbgCharges,
  onSpendRedCharge,
  onClaimBattleReward,
  onGoToDraft,
  onGoToRtg,
  onGoToTeams,
}) => {
  const clientId = useMemo(() => getPersistentClientId(authUid), [authUid]);
  const wsRef = useRef<WebSocket | null>(null);
  const chargePendingRef = useRef(false);
  const rewardClaimingRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [connected, setConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remote, setRemote] = useState<TbgRemoteState>({
    teams: [],
    myTeam: null,
    battle: null,
  });

  const [nameDraft, setNameDraft] = useState(playerName);
  const [teamNameInput, setTeamNameInput] = useState('');
  const [teamSearchQuery, setTeamSearchQuery] = useState('');
  const [maxSizeInput, setMaxSizeInput] = useState<number>(10);
  const [chatInput, setChatInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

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

  const myCompactSlotCards = useMemo(() => {
    if (!customTeam || !roster.length) return [];
    return customTeam.slots
      .map((s) => roster.find((c) => c.instanceId === s.cardInstanceId))
      .filter((c): c is PlayerCard => Boolean(c))
      .slice(0, 3);
  }, [customTeam, roster]);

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

  const [selectedAttackerId, setSelectedAttackerId] = useState<string | null>(null);
  const [selectedTargetMemberId, setSelectedTargetMemberId] = useState<string | null>(null);
  const [selectedTargetCardId, setSelectedTargetCardId] = useState<string | null>(null);
  const [pendingRingOutcome, setPendingRingOutcome] = useState<AttackOutcomeData | null>(null);
  const [lastOutcomeBanner, setLastOutcomeBanner] = useState<AttackOutcomeData | null>(null);
  const [earnedRewardCards, setEarnedRewardCards] = useState<PlayerCard[]>([]);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setErrorMsg(null);
      ws.send(
        JSON.stringify({
          type: 'tbg:hello',
          clientId,
          playerName,
          avatarTemplateId: playerAvatar,
          teamSlotCards: cardsSyncRef.current.teamSlotCards,
          rosterPreview: cardsSyncRef.current.rosterPreview,
        })
      );
    };

    ws.onclose = () => {
      setConnected(false);
    };

    ws.onerror = () => {
      setErrorMsg('تعذر الاتصال بسيرفر التيمات. تأكد من استقرار الشبكة.');
    };

    ws.onmessage = (event) => {
      try {
        const packet = JSON.parse(event.data);
        if (packet.type === 'tbg:state') {
          setRemote(packet.state as TbgRemoteState);
          setErrorMsg(null);
        } else if (packet.type === 'tbg:error') {
          setErrorMsg(String(packet.message || 'حدث خطأ في السيرفر'));
        } else if (packet.type === 'tbg:charge_ack') {
          if (chargePendingRef.current) {
            chargePendingRef.current = false;
            onSpendRedCharge();
            soundEngine.playProCombine();
          }
        } else if (packet.type === 'tbg:attack_outcome') {
          const outcome = packet.outcome as AttackOutcomeData;
          setPendingRingOutcome(outcome);
          setLastOutcomeBanner(null);
        } else if (packet.type === 'tbg:reward_granted') {
          if (rewardClaimingRef.current) {
            rewardClaimingRef.current = false;
            const wonBattle = Boolean(packet.wonBattle);
            const serverTeamTier = packet.teamTier as TierId | undefined;
            const rewardCards = generateTbgEndRewardCards(wonBattle, serverTeamTier);
            setEarnedRewardCards(rewardCards);
            if (wonBattle) soundEngine.playVictory();
            else soundEngine.playCardFlip();
            onClaimBattleReward({
              wonBattle,
              rewardCards,
              creditsEarned: wonBattle ? 450 : 120,
              picksEarned: wonBattle ? 4 : 1,
            });
          }
        }
      } catch {
        // Ignore malformed packets
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [clientId]);

  useEffect(() => {
    setNameDraft(playerName);
  }, [playerName]);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'tbg:hello',
          clientId,
          playerName: playerName.trim() || 'بطل الحلبة',
          avatarTemplateId: playerAvatar,
          teamSlotCards: myCompactSlotCards,
          rosterPreview: myCompactRosterPreview,
        })
      );
    }
  }, [clientId, playerName, playerAvatar, myCompactSlotCards, myCompactRosterPreview]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [remote.myTeam?.chat.length]);

  const sendMsg = (payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setErrorMsg('الاتصال بالسيرفر غير جاهز بعد.');
      return false;
    }
    wsRef.current.send(
      JSON.stringify({
        clientId,
        playerName: playerName.trim() || 'بطل الحلبة',
        avatarTemplateId: playerAvatar,
        teamSlotCards: cardsSyncRef.current.teamSlotCards,
        rosterPreview: cardsSyncRef.current.rosterPreview,
        ...payload,
      })
    );
    return true;
  };

  const battle = remote.battle;
  const myMember = useMemo(() => {
    if (!battle) return null;
    return battle.yourTeam.members.find((m) => m.clientId === clientId) ?? battle.yourTeam.members[0] ?? null;
  }, [battle, clientId]);

  // Keep target member & non-used attacker/defender cards auto-selected
  useEffect(() => {
    if (!battle) {
      setSelectedAttackerId(null);
      setSelectedTargetMemberId(null);
      setSelectedTargetCardId(null);
      setPendingRingOutcome(null);
      setLastOutcomeBanner(null);
      setEarnedRewardCards([]);
      return;
    }
    const attackedKeys = battle.attackedTargetKeys ?? [];
    const targetValid =
      selectedTargetMemberId &&
      battle.opponentTeam.members.some((m) => m.clientId === selectedTargetMemberId);
    const resolvedTargetMember = targetValid
      ? battle.opponentTeam.members.find((m) => m.clientId === selectedTargetMemberId)!
      : battle.opponentTeam.members[0];

    if (resolvedTargetMember) {
      if (!targetValid) {
        setSelectedTargetMemberId(resolvedTargetMember.clientId);
      }
      const isCurTargetUsed =
        !selectedTargetCardId ||
        !resolvedTargetMember.cards.some((c) => c.instanceId === selectedTargetCardId) ||
        attackedKeys.includes(`${resolvedTargetMember.clientId}:${selectedTargetCardId}`);
      if (isCurTargetUsed) {
        const nextAvailOppCard = resolvedTargetMember.cards.find(
          (c) => !attackedKeys.includes(`${resolvedTargetMember.clientId}:${c.instanceId}`)
        );
        setSelectedTargetCardId(nextAvailOppCard?.instanceId ?? null);
      }
    }

    if (myMember) {
      const usedSet = new Set(myMember.usedCardIds ?? []);
      const curValid =
        selectedAttackerId &&
        myMember.cards.some((c) => c.instanceId === selectedAttackerId) &&
        !usedSet.has(selectedAttackerId);
      if (!curValid) {
        const nextAvailCard = myMember.cards.find((c) => !usedSet.has(c.instanceId));
        setSelectedAttackerId(nextAvailCard?.instanceId ?? null);
      }
    }
  }, [
    battle?.id,
    battle?.opponentTeam.members,
    battle?.attackedTargetKeys,
    myMember,
    selectedAttackerId,
    selectedTargetMemberId,
    selectedTargetCardId,
  ]);

  const activeTargetMember = useMemo(() => {
    if (!battle) return null;
    return (
      battle.opponentTeam.members.find((m) => m.clientId === selectedTargetMemberId) ??
      battle.opponentTeam.members[0] ??
      null
    );
  }, [battle, selectedTargetMemberId]);

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playClick();
    sendMsg({
      type: 'tbg:create_team',
      teamName: teamNameInput.trim() || `فريق ${playerName.trim() || 'الحلبة'}`,
      maxSize: maxSizeInput,
    });
    setTeamNameInput('');
  };

  const handleJoinTeam = (teamId: string) => {
    soundEngine.playClick();
    sendMsg({ type: 'tbg:join_team', teamId });
  };

  const handleLeaveTeam = () => {
    soundEngine.playClick();
    sendMsg({ type: 'tbg:leave_team' });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    soundEngine.playClick();
    sendMsg({ type: 'tbg:chat', text: chatInput.trim() });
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
    if (!remote.myTeam) {
      setMicError('انضم لفريق أولاً لإرسال رسالة صوتية.');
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
      setMicError('يرجى السماح بصلاحية الميكروفون لإرسال رسالة صوتية.');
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
      sendMsg({
        type: 'tbg:chat',
        text: chatInput.trim().slice(0, 200),
        voiceUrl: json.voiceUrl,
        voiceDurationSec: duration,
      });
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
    teamObj?: { name: string; leaderId: string; coLeaderIds?: string[] } | null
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

  const handleChargeCard = (cardId: string) => {
    if (tbgCharges <= 0 || chargePendingRef.current) return;
    chargePendingRef.current = true;
    const sent = sendMsg({ type: 'tbg:charge_card', cardId });
    if (!sent) chargePendingRef.current = false;
  };

  const handleLaunchAttack = () => {
    if (!battle || !myMember || !selectedAttackerId || !activeTargetMember) return;
    if ((myMember.usedCardIds ?? []).includes(selectedAttackerId)) return;
    if (!selectedTargetCardId) return;
    const tKey = `${activeTargetMember.clientId}:${selectedTargetCardId}`;
    if ((battle.attackedTargetKeys ?? []).includes(tKey)) return;
    if (myMember.attacksRemaining <= 0 || pendingRingOutcome) return;
    soundEngine.playClick();
    sendMsg({
      type: 'tbg:attack',
      attackerCardId: selectedAttackerId,
      targetMemberId: activeTargetMember.clientId,
      targetCardId: selectedTargetCardId,
    });
  };

  const handleClaimReward = () => {
    if (!battle || battle.rewardClaimed || rewardClaimingRef.current) return;
    rewardClaimingRef.current = true;
    const sent = sendMsg({ type: 'tbg:claim_reward' });
    if (!sent) rewardClaimingRef.current = false;
  };

  const renderTeamChatBox = (chat: TbgChatMsg[], compact = false) => (
    <div className="rounded-2xl border border-white/10 bg-[#121722] p-4 flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
        <div className="flex items-center gap-2 text-sm font-black text-white">
          <MessageSquare className="w-4 h-4 text-red-400" />
          <span>شات الفريق المباشر (نص + فويس)</span>
        </div>
        <span className="text-[11px] font-bold text-slate-400">
          {remote.myTeam?.members.length ?? 0} أعضاء متصلون
        </span>
      </div>

      <div
        className={`overflow-y-auto space-y-2 pr-1 ${compact ? 'h-40' : 'h-56'}`}
      >
        {chat.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-8">
            لا توجد رسائل بعد. ابدأ التنسيق نصياً أو بالصوت مع فريقك!
          </p>
        )}
        {chat.map((msg) => {
          const isSystem = msg.senderId === 'system';
          const isMe = msg.senderId === clientId;
          if (isSystem) {
            return (
              <div
                key={msg.id}
                className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5"
              >
                {msg.text}
              </div>
            );
          }
          return (
            <div
              key={msg.id}
              className={`rounded-xl px-3 py-2 text-xs space-y-1.5 ${
                isMe
                  ? 'bg-red-500/15 border border-red-500/35 text-white'
                  : 'bg-black/40 border border-white/10 text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MemberAvatar avatarTemplateId={msg.senderAvatar} size="sm" />
                  <span className={`font-black text-[11px] truncate ${isMe ? 'text-red-300' : 'text-amber-300'}`}>
                    {msg.senderName}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 shrink-0 font-mono">
                  {new Date(msg.timestamp).toLocaleTimeString('ar-EG', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              {msg.text && <p className="leading-relaxed break-words">{msg.text}</p>}
              {msg.voiceUrl && (
                <div className="rounded-lg bg-black/50 border border-red-400/30 p-1.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold text-red-300">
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
          );
        })}
        <div ref={chatEndRef} />
      </div>

      {micError && (
        <div className="mt-2 text-[11px] font-bold text-rose-300 bg-rose-950/45 border border-rose-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <MicOff className="w-3.5 h-3.5 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {recordingVoice ? (
        <div className="mt-3 rounded-xl border border-rose-500/60 bg-rose-950/40 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-rose-200">
            <Mic className="w-3.5 h-3.5 text-rose-400" />
            <span>جاري تسجيل فويس...</span>
            <span className="font-mono text-white">
              {String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:
              {String(voiceSeconds % 60).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCancelTeamVoice}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={() => void handleFinishTeamVoice()}
              className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer flex items-center gap-1"
            >
              <Square className="w-3 h-3 fill-slate-950" />
              <span>إرسال</span>
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSendChat} className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={uploadingVoice || !remote.myTeam}
            onClick={() => void handleStartTeamVoice()}
            className="p-2 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/50 text-rose-200 cursor-pointer disabled:opacity-40 shrink-0"
            title="تسجيل رسالة صوتية للفريق"
          >
            <Mic className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="اكتب رسالة لفريقك..."
            maxLength={200}
            className="flex-1 min-w-0 bg-[#0B0E14] border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
          />
          <button
            type="submit"
            disabled={!chatInput.trim() || uploadingVoice}
            className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-black text-xs cursor-pointer flex items-center gap-1 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{uploadingVoice ? 'رفع...' : 'إرسال'}</span>
          </button>
        </form>
      )}
    </div>
  );

  // =========================================================================
  // RENDER: INSIDE ACTIVE BATTLE (PREP / ATTACK / FINISHED)
  // =========================================================================
  if (battle && myMember) {
    const prepRemainingMs = Math.max(0, battle.prepEndsAt - nowMs);
    const yourWinning = battle.yourTeam.points > battle.opponentTeam.points;
    const isDraw = battle.yourTeam.points === battle.opponentTeam.points;

    return (
      <div className="space-y-6">
        {/* Top Battle Scoreboard */}
        <section className="rounded-2xl border border-red-500/35 bg-gradient-to-br from-[#1B1016] via-[#121722] to-[#0B0E14] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-red-400 text-xs font-black">
                <Flame className="w-4 h-4" />
                <span>تيم باتل جراوند أونلاين · معركة #{battle.id}</span>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-white mt-0.5">
                {battle.phase === 'FINISHED'
                  ? 'نهاية معركة الفرق الكبرى'
                  : 'ساحة معركة الفرق · الشحن والهجوم مفتوحان في أي وقت'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="px-3 py-2 rounded-xl bg-red-950/50 border border-red-500/40 text-xs flex items-center gap-2">
                <Zap className="w-4 h-4 text-red-400" />
                <span className="text-slate-300">رصيدك من الجارج الحمراء:</span>
                <strong className="font-stats text-red-300 text-sm">{tbgCharges}</strong>
              </div>

              {battle.phase !== 'FINISHED' && (
                <div className="px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/35 text-xs flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  <span className="text-slate-300">مؤقت الجولة:</span>
                  <strong className="font-stats text-emerald-300">
                    {formatCountdownMs(prepRemainingMs)}
                  </strong>
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-200 font-bold">
              {errorMsg}
            </div>
          )}

          {/* Team vs Team Points */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center rounded-xl bg-black/45 border border-white/10 p-4">
            <div className="text-center md:text-right">
              <div className="text-[11px] font-bold text-emerald-400">فريقك ({battle.yourTeam.members.length} أعضاء)</div>
              <div className="text-base font-black text-white truncate">{battle.yourTeam.name}</div>
              <div className="font-stats text-3xl font-black text-emerald-300 mt-1">
                {battle.yourTeam.points} <span className="text-xs text-slate-400">نقطة</span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center gap-2">
              <div className="px-4 py-1 rounded-lg bg-red-600/20 border border-red-500/40 text-red-300 font-condensed font-black text-lg tracking-wider">
                VS
              </div>
              {battle.phase !== 'FINISHED' && (
                <div className="text-xs font-bold text-amber-300">
                  هجماتك المتبقية:{' '}
                  <strong className="font-stats text-base text-white">
                    {myMember.attacksRemaining}/5
                  </strong>
                </div>
              )}
            </div>

            <div className="text-center md:text-left">
              <div className="text-[11px] font-bold text-red-400">
                الخصم ({battle.opponentTeam.members.length} أعضاء)
                {battle.opponentTeam.isBot ? ' · كمبيوتر مؤقت' : ' · فريق حقيقي'}
              </div>
              <div className="text-base font-black text-white truncate">{battle.opponentTeam.name}</div>
              <div className="font-stats text-3xl font-black text-red-300 mt-1">
                {battle.opponentTeam.points} <span className="text-xs text-slate-400">نقطة</span>
              </div>
            </div>
          </div>
        </section>

        {/* FINISHED SCREEN */}
        {battle.phase === 'FINISHED' && (
          <section className="rounded-2xl border border-amber-500/40 bg-[#121722] p-6 space-y-5 text-center">
            <Trophy
              className={`w-12 h-12 mx-auto ${
                yourWinning ? 'text-amber-400' : isDraw ? 'text-cyan-400' : 'text-slate-400'
              }`}
            />
            <div>
              <h3 className="text-2xl font-black text-white">
                {yourWinning
                  ? 'انتصار عظيم لفريقك في تيم باتل جراوند!'
                  : isDraw
                    ? 'تعادل مثير بين الفريقين!'
                    : 'تفوق الفريق الخصم في هذه الجولة'}
              </h3>
              <p className="text-sm text-slate-300 mt-1">
                {yourWinning
                  ? 'مكافأة الفوز: ١ كارد من تير فريقك + ٢ كارد من التير السابق + 450 كريديت + 4 سحبات!'
                  : 'مكافأة الخسارة: ١ كارد ضعيف + 120 كريديت + 1 سحبة.'}
              </p>
            </div>

            {earnedRewardCards.length > 0 && (
              <div className="flex flex-col items-center gap-3 py-2">
                <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>البطاقات الجديدة المضافة لتشكيلتك ({earnedRewardCards.length})</span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {earnedRewardCards.map((rc) => (
                    <SuperCard key={rc.instanceId} card={rc} size="sm" />
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {!battle.rewardClaimed ? (
                <button
                  type="button"
                  onClick={handleClaimReward}
                  className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm cursor-pointer flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>استلام البطاقة والجائزة الآن</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    sendMsg({ type: 'tbg:exit_battle' });
                  }}
                  className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                >
                  العودة لغرفة الفريق
                </button>
              )}
            </div>
          </section>
        )}

        {/* LIVE RING CLASH OVERLAY / STAGE */}
        {pendingRingOutcome && (
          <section className="rounded-2xl border border-amber-500/45 bg-[#121722] p-5 space-y-4">
            <div className="text-center">
              <div className="text-xs font-black text-amber-400">
                نزال مباشر في الحلبة ضد {pendingRingOutcome.defenderMemberName}
              </div>
              <div className="text-sm font-bold text-slate-300 mt-0.5">
                المواجهة على: {pendingRingOutcome.stats.map((s) => STAT_LABELS[s].ar).join(' + ')}
              </div>
            </div>
            <RingBattleStage
              playerCard={pendingRingOutcome.attackerCard}
              opponentCard={pendingRingOutcome.defenderCard}
              winner={pendingRingOutcome.winner}
              finisherName={getTemplate(
                pendingRingOutcome.winner === 'opponent'
                  ? pendingRingOutcome.defenderCard.templateId
                  : pendingRingOutcome.attackerCard.templateId
              ).finisher}
              accentTheme="amber"
              onComplete={() => {
                setLastOutcomeBanner(pendingRingOutcome);
                setPendingRingOutcome(null);
              }}
            />
          </section>
        )}

        {lastOutcomeBanner && !pendingRingOutcome && (
          <div
            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
              lastOutcomeBanner.winner === 'player'
                ? 'border-emerald-500/45 bg-emerald-950/35'
                : lastOutcomeBanner.winner === 'draw'
                  ? 'border-cyan-500/45 bg-cyan-950/30'
                  : 'border-red-500/45 bg-red-950/30'
            }`}
          >
            <div>
              <div className="text-sm font-black text-white">
                {lastOutcomeBanner.winner === 'player'
                  ? `فزت وألقيت بخصمك (${lastOutcomeBanner.defenderMemberName}) خارج الحلبة!`
                  : lastOutcomeBanner.winner === 'draw'
                    ? 'تعادل قوي وسط الحلبة!'
                    : `تفوق ${lastOutcomeBanner.defenderMemberName} في هذا الاشتباك`}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                قوة كارتك: <strong className="font-stats">{formatStat(lastOutcomeBanner.atkScore)}</strong> ·
                قوة الخصم: <strong className="font-stats">{formatStat(lastOutcomeBanner.defScore)}</strong>
              </div>
            </div>
            <div className="font-stats text-lg font-black text-amber-300">
              +{lastOutcomeBanner.pointsAwarded} نقطة للفريق
            </div>
          </div>
        )}

        {/* MY 5 RANDOM CARDS + RED CHARGE CONTROLS */}
        {battle.phase !== 'FINISHED' && (
          <section className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-white">
                  كروتك العشوائية الـ ٥ (كل مصارع يهجم مرة واحدة فقط)
                </h3>
                <p className="text-xs text-slate-400">
                  تبدأ الطاقة عند 52%، ومع كل جارج حمراء تزيد الأرقام حتى 132%، والكارت المستخدم في الهجوم لا يمكن الهجوم به مرة أخرى!
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onGoToDraft}
                  className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold text-xs cursor-pointer"
                >
                  سحب كروت (+جارج حمراء)
                </button>
                <button
                  type="button"
                  onClick={onGoToRtg}
                  className="px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 font-bold text-xs cursor-pointer"
                >
                  لعب Road to Glory
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {myMember.cards.map((card) => {
                const isUsed = (myMember.usedCardIds ?? []).includes(card.instanceId);
                const isSelected = !isUsed && selectedAttackerId === card.instanceId;
                return (
                  <div
                    key={card.instanceId}
                    className={`relative rounded-xl border p-2 flex flex-col items-center gap-2 transition-all ${
                      isUsed
                        ? 'border-white/5 bg-black/55 opacity-45'
                        : isSelected
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-white/10 bg-black/35'
                    }`}
                  >
                    {isUsed && (
                      <div className="absolute top-2 inset-x-2 z-20 rounded bg-slate-950/90 border border-red-400/50 text-[10px] font-black text-red-300 text-center py-0.5">
                        تم الهجوم به
                      </div>
                    )}
                    <SuperCard
                      card={card}
                      size="sm"
                      selected={isSelected}
                      redCharges={card.charges}
                      onClick={() => {
                        if (isUsed) return;
                        soundEngine.playClick();
                        setSelectedAttackerId(card.instanceId);
                      }}
                    />
                    <div className="w-full space-y-1.5">
                      <RedChargeMeter charges={card.charges} compact />
                      <button
                        type="button"
                        disabled={isUsed || card.charges >= 3 || tbgCharges <= 0}
                        onClick={() => handleChargeCard(card.instanceId)}
                        className="w-full py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-black text-[11px] cursor-pointer flex items-center justify-center gap-1"
                      >
                        <Zap className="w-3 h-3" />
                        <span>
                          {isUsed
                            ? 'مُستخدم'
                            : card.charges >= 3
                              ? 'طاقة قصوى (فول 3/3)'
                              : tbgCharges <= 0
                                ? 'لا توجد جارج'
                                : 'شحن جارج (+قوة)'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ATTACK TARGET PICKER (ALWAYS OPEN IN BATTLE) */}
        {battle.phase !== 'FINISHED' && (
          <section className="rounded-2xl border border-amber-500/35 bg-[#121722] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black text-white">
                  اختر مصارع الخصم للهجوم عليه (٥ هجمات)
                </h3>
                <p className="text-xs text-slate-400">
                  كل مصارع لدى الخصم لا يمكن مهاجمته أكثر من مرة واحدة خلال المعركة!
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    myMember.attacksRemaining <= 0 ||
                    !selectedAttackerId ||
                    !selectedTargetCardId ||
                    !activeTargetMember ||
                    (myMember.usedCardIds ?? []).includes(selectedAttackerId) ||
                    (battle.attackedTargetKeys ?? []).includes(
                      `${activeTargetMember.clientId}:${selectedTargetCardId}`
                    ) ||
                    Boolean(pendingRingOutcome)
                  }
                  onClick={handleLaunchAttack}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-sm cursor-pointer flex items-center gap-2"
                >
                  <Swords className="w-4 h-4" />
                  <span>شن الهجوم في الحلبة ({myMember.attacksRemaining} متبقية)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    sendMsg({ type: 'tbg:finish_battle' });
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 font-bold text-xs cursor-pointer"
                >
                  حسم وإنهاء المعركة
                </button>
              </div>
            </div>

            {/* Opponent Member Tabs */}
            <div className="flex flex-wrap gap-2">
              {battle.opponentTeam.members.map((opp, idx) => {
                const active = activeTargetMember?.clientId === opp.clientId;
                return (
                  <button
                    key={opp.clientId}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setSelectedTargetMemberId(opp.clientId);
                      const attackedKeys = battle.attackedTargetKeys ?? [];
                      const firstOpen = opp.cards.find(
                        (c) => !attackedKeys.includes(`${opp.clientId}:${c.instanceId}`)
                      );
                      setSelectedTargetCardId(firstOpen?.instanceId ?? null);
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-black cursor-pointer transition-all flex items-center gap-2 ${
                      active
                        ? 'border-red-400 bg-red-500/20 text-white'
                        : 'border-white/10 bg-black/40 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <MemberAvatar avatarTemplateId={opp.avatarTemplateId} size="sm" />
                    <span>#{idx + 1} · {opp.name}</span>
                    <span className="mr-1 font-stats text-amber-300">({opp.pointsScored} نقطة)</span>
                  </button>
                );
              })}
            </div>

            {activeTargetMember && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
                {activeTargetMember.cards.map((oppCard) => {
                  const tKey = `${activeTargetMember.clientId}:${oppCard.instanceId}`;
                  const alreadyAttacked = (battle.attackedTargetKeys ?? []).includes(tKey);
                  const isTarget = !alreadyAttacked && selectedTargetCardId === oppCard.instanceId;
                  return (
                    <div
                      key={oppCard.instanceId}
                      className={`relative rounded-xl border p-2 flex flex-col items-center gap-2 transition-all ${
                        alreadyAttacked
                          ? 'border-white/5 bg-black/55 opacity-45'
                          : isTarget
                            ? 'border-red-400 bg-red-500/15'
                            : 'border-white/10 bg-black/35'
                      }`}
                    >
                      {alreadyAttacked && (
                        <div className="absolute top-2 inset-x-2 z-20 rounded bg-slate-950/90 border border-amber-400/50 text-[10px] font-black text-amber-300 text-center py-0.5">
                          تم الهجوم عليه
                        </div>
                      )}
                      <SuperCard
                        card={oppCard}
                        size="sm"
                        selected={isTarget}
                        redCharges={oppCard.charges}
                        onClick={() => {
                          if (alreadyAttacked) return;
                          soundEngine.playClick();
                          setSelectedTargetCardId(oppCard.instanceId);
                        }}
                      />
                      <div className="w-full">
                        <RedChargeMeter charges={oppCard.charges} compact />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TEAM CHAT & LIVE BATTLE LOGS */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {remote.myTeam && renderTeamChatBox(remote.myTeam.chat, true)}

          <div className="rounded-2xl border border-white/10 bg-[#121722] p-4 flex flex-col">
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <Swords className="w-4 h-4 text-amber-400" />
                <span>سجل هجمات المعركة</span>
              </div>
              <span className="text-[11px] font-bold text-slate-400">
                آخر {battle.logs.length} هجمات
              </span>
            </div>
            <div className="h-40 overflow-y-auto space-y-2 pr-1">
              {battle.logs.length === 0 && (
                <p className="text-xs text-slate-500 text-center py-8">
                  لم تبدأ الهجمات بعد. اشحن كروتك وانطلق في الحلبة!
                </p>
              )}
              {[...battle.logs].reverse().map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg bg-black/40 border border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-slate-200">
                    <strong className={log.side === battle.mySide ? 'text-emerald-300' : 'text-red-300'}>
                      {log.attackerName}
                    </strong>{' '}
                    هاجم <strong className="text-white">{log.defenderName}</strong>
                  </span>
                  <span className="font-stats font-black text-amber-300 shrink-0">
                    +{log.points} نقطة
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER: TEAMS SERVER LOBBY + MY TEAM ROOM + LIVE CHAT
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-2xl border border-red-500/35 bg-gradient-to-br from-[#1B1016] via-[#121722] to-[#0B0E14] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-red-400 text-xs font-black">
              <Users className="w-4 h-4" />
              <span>حدث أونلاين للفرق · حتى ١٠ ضد ١٠</span>
            </div>
            <h2 className="text-2xl font-black text-white mt-1">
              تيم باتل جراوند (Team Battleground)
            </h2>
            <p className="text-sm text-slate-300 mt-1 max-w-2xl">
              أنشئ فريقك أو انضم لأي فريق في السيرفر وتحدث في الشات، ثم ادخل المعركة بـ ٥ كروت عشوائية واشحنها بـ <strong className="text-red-300">الجارج الحمراء</strong> قبل الهجوم على أي لاعب في الفريق الخصم!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                connected
                  ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/35 text-amber-300'
              }`}
            >
              <Wifi className="w-4 h-4" />
              <span>{connected ? 'متصل بسيرفر التيمات' : 'جاري الاتصال بالسيرفر...'}</span>
            </div>

            <div className="px-3.5 py-2 rounded-xl border border-red-500/40 bg-red-950/40 text-xs flex items-center gap-2">
              <Zap className="w-4 h-4 text-red-400" />
              <span className="text-slate-300">الجارج الحمراء:</span>
              <strong className="font-stats text-red-300 text-sm">{tbgCharges}</strong>
            </div>
          </div>
        </div>

        {/* Nickname Input */}
        <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center gap-3">
          <label className="text-xs font-bold text-slate-300">اسمك (اليوزر نيم) في اللعبة:</label>
          <input
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            maxLength={24}
            className="bg-[#0B0E14] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-400"
          />
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              const clean = nameDraft.trim() || 'بطل الحلبة';
              onChangePlayerName(clean);
              wsRef.current?.send(
                JSON.stringify({
                  type: 'tbg:hello',
                  clientId,
                  playerName: clean,
                  avatarTemplateId: playerAvatar,
                })
              );
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 cursor-pointer"
          >
            حفظ الاسم
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-2 text-xs text-red-200 font-bold">
            {errorMsg}
          </div>
        )}
      </section>

      {/* TBG STRICT TEAM GATE BANNER WHEN NOT IN A TEAM */}
      {!remote.myTeam && !remote.battle && (
        <section className="rounded-2xl border-2 border-amber-400/50 bg-gradient-to-l from-amber-950/50 via-[#141925] to-[#0D111A] p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="space-y-1">
            <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
              <Shield className="w-4 h-4" />
              <span>بوابة الدخول لمعارك التيم باتل جراوند</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-white">
              لا يمكنك خوض معارك الباتل جراوند بدون الانضمام لفريق أولاً!
            </h3>
            <p className="text-xs text-slate-300">
              انضم لأي تيم من قائمة السيرفر بالأسفل أو أنشئ تيمك الخاص من قسم التيمات لفتح زر بدء المعركة.
            </p>
          </div>
          {onGoToTeams && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onGoToTeams();
              }}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-emerald-500 to-teal-400 hover:brightness-110 text-slate-950 font-black text-xs cursor-pointer shadow-lg shrink-0"
            >
              الذهاب إلى قسم التيمات
            </button>
          )}
        </section>
      )}

      {/* IF IN A TEAM: SHOW MY TEAM ROOM + LIVE CHAT + MATCHMAKING */}
      {remote.myTeam && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-emerald-500/35 bg-[#121722] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-black text-emerald-400">
                  <span>فريقك الحالي · كود {remote.myTeam.id}</span>
                  {remote.myTeam.teamRank ? (
                    <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-stats">
                      المركز #{remote.myTeam.teamRank}
                    </span>
                  ) : null}
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] ${
                      getTeamActivityMeta(remote.myTeam.activityStatus).cls
                    }`}
                  >
                    {getTeamActivityMeta(remote.myTeam.activityStatus).text}
                  </span>
                </div>
                <h3 className="text-xl font-black text-white mt-0.5">{remote.myTeam.name}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  الأعضاء: <strong className="font-stats text-white">{remote.myTeam.members.length}/{remote.myTeam.maxSize}</strong> ·
                  نقاط التيم: <strong className="font-stats text-emerald-300">{formatStat(remote.myTeam.teamPoints ?? 0)}</strong> ·{' '}
                  {remote.myTeam.status === 'QUEUED'
                    ? 'في انتظار فريق حقيقي...'
                    : 'جاهز لدخول المعركة'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleLeaveTeam}
                className="px-3 py-1.5 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold cursor-pointer flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>مغادرة</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-400">
                قائمة أعضاء الفريق ({remote.myTeam.members.length}/{remote.myTeam.maxSize}) · اضغط على أي عضو لعرض بطاقاته:
              </div>
              <div className="flex flex-wrap gap-2">
                {remote.myTeam.members.map((m, idx) => {
                  const isLeader = m.clientId === remote.myTeam?.leaderId;
                  const isCoLeader = (remote.myTeam?.coLeaderIds ?? []).includes(m.clientId);
                  return (
                    <button
                      type="button"
                      key={m.clientId}
                      onClick={() => handleOpenMemberInspector(m, remote.myTeam)}
                      className="px-3 py-1.5 rounded-lg bg-black/45 border border-white/10 hover:border-amber-400/60 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                      title={`اضغط لعرض بطاقات ${m.name}`}
                    >
                      <MemberAvatar avatarTemplateId={m.avatarTemplateId} size="sm" />
                      <span>
                        #{idx + 1} {m.name}
                      </span>
                      {isLeader && <span className="text-[10px] text-amber-300">(قائد)</span>}
                      {!isLeader && isCoLeader && (
                        <span className="text-[10px] text-sky-300">(مساعد)</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  sendMsg({ type: 'tbg:start_battle', mode: 'auto' });
                }}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer flex items-center justify-center gap-2"
              >
                <Swords className="w-4 h-4" />
                <span>ابدأ المعركة الآن (ضد أونلاين أو كمبيوتر مؤقت)</span>
              </button>

              {remote.myTeam.status !== 'QUEUED' ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    sendMsg({ type: 'tbg:start_battle', mode: 'queue' });
                  }}
                  className="w-full py-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-bold text-xs cursor-pointer"
                >
                  انتظار فريق حقيقي في الطابور (أونلاين)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    sendMsg({ type: 'tbg:start_battle', mode: 'bot_now' });
                  }}
                  className="w-full py-2.5 rounded-xl border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 font-bold text-xs cursor-pointer"
                >
                  لا يوجد فريق حقيقي الآن؟ ابدأ فوراً ضد فريق كمبيوتر مؤقت
                </button>
              )}
            </div>
          </section>

          {renderTeamChatBox(remote.myTeam.chat)}
        </div>
      )}

      {/* CREATE TEAM + SERVER TEAMS LIST */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-4">
          <div className="flex items-center gap-2 text-white font-black text-base">
            <PlusCircle className="w-5 h-5 text-amber-400" />
            <span>إنشاء فريق جديد</span>
          </div>
          <form onSubmit={handleCreateTeam} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">اسم الفريق</label>
              <input
                type="text"
                value={teamNameInput}
                onChange={(e) => setTeamNameInput(e.target.value)}
                placeholder="مثال: تحالف الأساطير"
                maxLength={28}
                className="w-full bg-[#0B0E14] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                أقصى عدد في الفريق (حتى ١٠)
              </label>
              <select
                value={maxSizeInput}
                onChange={(e) => setMaxSizeInput(Number(e.target.value))}
                className="w-full bg-[#0B0E14] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} لاعبين {n === 10 ? '(الأقصى 10 ضد 10)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={!connected || Boolean(remote.myTeam)}
              className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-black text-xs cursor-pointer"
            >
              {remote.myTeam ? 'غادر فريقك الحالي أولاً للإنشاء' : 'إنشاء الفريق والدخول للغرفة'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-white font-black text-base">
              <Users className="w-5 h-5 text-red-400" />
              <span>سيرفر التيمات المتاحة ({remote.teams.length})</span>
            </div>
            <span className="text-xs text-slate-400">اختر أي فريق بالصورة والمستوى للانضمام</span>
          </div>

          {/* Search Teams Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              type="text"
              value={teamSearchQuery}
              onChange={(e) => setTeamSearchQuery(e.target.value)}
              placeholder="ابحث باسم الفريق أو كود التيم (مثال: TM-ARAB1 أو الأساطير)..."
              className="w-full bg-[#0B0E14] border border-white/15 rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
            />
          </div>

          {remote.teams.filter((t) => {
            if (!teamSearchQuery.trim()) return true;
            const q = teamSearchQuery.trim().toLowerCase();
            return (
              t.name.toLowerCase().includes(q) ||
              t.id.toLowerCase().includes(q) ||
              (t.motto && t.motto.toLowerCase().includes(q))
            );
          }).length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-black/30 p-8 text-center text-xs text-slate-400">
              {teamSearchQuery.trim()
                ? `لا توجد نتائج بحث مطابقة لـ "${teamSearchQuery}". جرب البحث باسم آخر.`
                : 'لا توجد فرق منشأة حالياً في السيرفر. أنشئ أول فريق الآن لكي ينضم إليك الآخرون!'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {remote.teams
                .filter((t) => {
                  if (!teamSearchQuery.trim()) return true;
                  const q = teamSearchQuery.trim().toLowerCase();
                  return (
                    t.name.toLowerCase().includes(q) ||
                    t.id.toLowerCase().includes(q) ||
                    (t.motto && t.motto.toLowerCase().includes(q))
                  );
                })
                .map((t) => {
                  const isMine = remote.myTeam?.id === t.id;
                  const full = t.memberCount >= t.maxSize;
                  const locked = t.status === 'IN_BATTLE';
                  const tpl = getTemplate(t.emblemTemplateId || 'roman_reigns');

                  return (
                    <div
                      key={t.id}
                      className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                        isMine
                          ? 'border-emerald-500/45 bg-emerald-950/20 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                          : 'border-white/10 bg-black/35 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Wrestler Emblem Thumbnail */}
                        <div className="w-12 h-12 rounded-xl overflow-hidden border-2 border-amber-400/75 bg-slate-900 shrink-0 shadow-md">
                          <img
                            src={tpl.imageUrl}
                            alt={t.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-black text-sm text-white truncate">{t.name}</span>
                            <span className="font-stats text-xs font-black text-amber-300 shrink-0">
                              {t.memberCount}/{t.maxSize}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {t.teamRank ? (
                              <span className="text-[10px] font-stats font-black px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                                #{t.teamRank}
                              </span>
                            ) : null}
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                              LV.{t.level || 1}
                            </span>
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${
                                getTeamActivityMeta(t.activityStatus).cls
                              }`}
                            >
                              {getTeamActivityMeta(t.activityStatus).text}
                            </span>
                            <span className="text-[10px] text-slate-400 truncate">
                              {formatStat(t.teamPoints ?? 0)} نقطة
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1">
                            <span className="font-mono text-emerald-400">{t.id}</span>
                            <span>·</span>
                            <span>
                              {t.status === 'LOBBY'
                                ? 'مفتوح للانضمام'
                                : t.status === 'QUEUED'
                                  ? 'في طابور الخصم'
                                  : 'داخل معركة'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isMine || full || locked || Boolean(remote.myTeam && remote.myTeam.id !== t.id)}
                        onClick={() => handleJoinTeam(t.id)}
                        className={`w-full py-2 rounded-lg font-black text-xs cursor-pointer transition-colors ${
                          isMine
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                            : remote.myTeam && remote.myTeam.id !== t.id
                              ? 'bg-slate-800 text-slate-400 cursor-not-allowed'
                              : locked
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                : full
                                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        {isMine
                          ? '✓ فريقك الحالي'
                          : remote.myTeam && remote.myTeam.id !== t.id
                            ? 'غادر فريقك الحالي أولاً'
                            : locked
                              ? 'في معركة الآن'
                              : full
                                ? 'الفريق مكتمل'
                                : 'انضمام لهذا الفريق'}
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      </div>

      {/* Member Cards Inspector Modal */}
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
