import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  Copy,
  Link2,
  Lock,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import {
  UCL_REWARD_COST,
  UCL_REWARD_SLOTS,
  UCL_STADIUM_BACKDROP_URL,
  UCL_WIN_POINTS,
} from '../data/uclEvent';
import { TIER_CONFIG } from '../data/wrestlers';
import { PlayerCard, TierId, UclRewardSlot, UclState } from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import { createCard, getCardOverall, getTemplate } from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

interface ChampionsLeaguePenaltyProps {
  ucl: UclState;
  roster: PlayerCard[];
  playerName: string;
  playerAvatar?: string;
  initialUclCode?: string | null;
  onMatchComplete: (params: {
    didWin: boolean;
    pointsEarned: number;
    goalsScored: number;
    savesMade: number;
  }) => void;
  onClaimRewardSlot: (slot: UclRewardSlot, newCard: PlayerCard) => void;
}

type ModeView = 'LOBBY' | 'AI_MATCH' | 'ONLINE_WAIT' | 'ONLINE_MATCH';
type ZoneIndex = 0 | 1 | 2 | 3 | 4 | 5;

interface KickDisplayData {
  kickNumber: number;
  shooterRole: 'player' | 'opponent';
  shooterName: string;
  shooterCardTemplateId: string;
  shooterCardTier: TierId;
  shooterZone: ZoneIndex;
  keeperName: string;
  keeperCardTemplateId: string;
  keeperCardTier: TierId;
  keeperZone: ZoneIndex;
  isGoal: boolean;
  isSuddenDeath: boolean;
}

interface RemoteUclState {
  code: string;
  role: 'host' | 'guest';
  phase: 'WAITING' | 'KICKING' | 'KICK_RESULT' | 'MATCH_OVER';
  kickNumber: number;
  currentShooter: 'host' | 'guest';
  isMyTurnToShoot: boolean;
  isSuddenDeath: boolean;
  you: {
    name: string;
    avatarTemplateId?: string;
    goals: number;
    kicks: boolean[];
    usedShooterIds: string[];
    lockedIn: boolean;
    rematchReady: boolean;
  } | null;
  opponent: {
    name: string;
    avatarTemplateId?: string;
    connected: boolean;
    goals: number;
    kicks: boolean[];
    lockedIn: boolean;
    rematchReady: boolean;
  } | null;
  lastKick: {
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
  } | null;
  winner: 'you' | 'opponent' | null;
}

const GOAL_ZONES: Array<{
  id: ZoneIndex;
  label: string;
  ballTarget: { x: string; y: string };
  keeperDive: { x: number; y: number; rotate: number };
}> = [
  { id: 0, label: 'أعلى اليمين', ballTarget: { x: '20%', y: '24%' }, keeperDive: { x: -115, y: -38, rotate: -26 } },
  { id: 1, label: 'أعلى الوسط', ballTarget: { x: '50%', y: '22%' }, keeperDive: { x: 0, y: -42, rotate: 0 } },
  { id: 2, label: 'أعلى اليسار', ballTarget: { x: '80%', y: '24%' }, keeperDive: { x: 115, y: -38, rotate: 26 } },
  { id: 3, label: 'أسفل اليمين', ballTarget: { x: '20%', y: '74%' }, keeperDive: { x: -120, y: 18, rotate: -34 } },
  { id: 4, label: 'أسفل الوسط', ballTarget: { x: '50%', y: '76%' }, keeperDive: { x: 0, y: 16, rotate: 0 } },
  { id: 5, label: 'أسفل اليسار', ballTarget: { x: '80%', y: '74%' }, keeperDive: { x: 120, y: 18, rotate: 34 } },
];

const AI_RIVALS = [
  { name: 'ريال مدريد الأساطير', templateId: 'cody_rhodes', tier: 'wrestlemania' as TierId },
  { name: 'بايرن ميونخ العملاق', templateId: 'brock_lesnar', tier: 'halloffame' as TierId },
  { name: 'إنتر ميلان الحديدي', templateId: 'seth_rollins', tier: 'titan' as TierId },
  { name: 'مانشستر سيتي السماوي', templateId: 'roman_reigns', tier: 'royalrumble26' as TierId },
];

function getUclClientId(): string {
  return getPersistentClientId();
}

function evaluateLocalWinner(playerKicks: boolean[], oppKicks: boolean[]): 'player' | 'opponent' | null {
  const pGoals = playerKicks.filter(Boolean).length;
  const oGoals = oppKicks.filter(Boolean).length;
  const pLen = playerKicks.length;
  const oLen = oppKicks.length;

  if (pLen <= 5 && oLen <= 5) {
    const pRem = 5 - pLen;
    const oRem = 5 - oLen;
    if (pGoals > oGoals + oRem) return 'player';
    if (oGoals > pGoals + pRem) return 'opponent';
    if (pLen === 5 && oLen === 5) {
      if (pGoals > oGoals) return 'player';
      if (oGoals > pGoals) return 'opponent';
      return null;
    }
    return null;
  }

  if (pLen === oLen) {
    if (pGoals > oGoals) return 'player';
    if (oGoals > pGoals) return 'opponent';
  }
  return null;
}

const FootballSvg: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="uclBallGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="70%" stopColor="#E2E8F0" />
        <stop offset="100%" stopColor="#64748B" />
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="28" fill="url(#uclBallGrad)" stroke="#0F172A" strokeWidth="2.5" />
    <polygon points="32,18 42,25 38,37 26,37 22,25" fill="#1E293B" />
    <polygon points="32,4 39,10 32,15 25,10" fill="#1E3A8A" />
    <polygon points="10,22 17,24 14,34 6,31" fill="#1E3A8A" />
    <polygon points="54,22 58,31 50,34 47,24" fill="#1E3A8A" />
    <polygon points="18,46 25,44 27,54 17,53" fill="#1E3A8A" />
    <polygon points="46,46 47,53 37,54 39,44" fill="#1E3A8A" />
  </svg>
);

export const ChampionsLeaguePenalty: React.FC<ChampionsLeaguePenaltyProps> = ({
  ucl,
  roster,
  playerName,
  playerAvatar,
  initialUclCode,
  onMatchComplete,
  onClaimRewardSlot,
}) => {
  const clientId = useMemo(() => getUclClientId(), []);
  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<number | null>(null);

  const [modeView, setModeView] = useState<ModeView>('LOBBY');

  // Unique wrestler templates from roster for clean shooting/keeper selection
  const uniqueRosterCards = useMemo(() => {
    const byTemplate = new Map<string, PlayerCard>();
    const sorted = [...roster].sort((a, b) => getCardOverall(b) - getCardOverall(a));
    for (const c of sorted) {
      if (!byTemplate.has(c.templateId)) {
        byTemplate.set(c.templateId, c);
      }
    }
    return Array.from(byTemplate.values());
  }, [roster]);

  // AI Match State
  const [aiRival, setAiRival] = useState(() => AI_RIVALS[0]);
  const [aiKickNumber, setAiKickNumber] = useState(1);
  const [aiCurrentShooter, setAiCurrentShooter] = useState<'player' | 'opponent'>('player');
  const [aiPlayerKicks, setAiPlayerKicks] = useState<boolean[]>([]);
  const [aiOppKicks, setAiOppKicks] = useState<boolean[]>([]);
  const [aiUsedShooterTemplates, setAiUsedShooterTemplates] = useState<string[]>([]);
  const [aiWinner, setAiWinner] = useState<'player' | 'opponent' | null>(null);
  const [aiPhase, setAiPhase] = useState<'KICKING' | 'ANIMATING' | 'KICK_RESULT' | 'MATCH_OVER'>('KICKING');
  const [aiResultRecorded, setAiResultRecorded] = useState(false);

  // Selected card & target zone
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [selectedZone, setSelectedZone] = useState<ZoneIndex | null>(null);
  const [activeKickDisplay, setActiveKickDisplay] = useState<KickDisplayData | null>(null);
  const [isAnimatingShot, setIsAnimatingShot] = useState(false);

  // Online Match State
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState(() => initialUclCode || '');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [remoteUcl, setRemoteUcl] = useState<RemoteUclState | null>(null);
  const [onlineRecordedMatchKey, setOnlineRecordedMatchKey] = useState<string | null>(null);
  const prevOnlineKickNumRef = useRef<number>(0);
  const prevOnlinePhaseRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  // Connect WebSocket when entering Online flow or when ?ucl=CODE is present
  useEffect(() => {
    if (modeView !== 'ONLINE_WAIT' && modeView !== 'ONLINE_MATCH' && !initialUclCode) {
      return;
    }

    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        setWsError(null);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'ucl:error') {
            setWsError(String(msg.message || 'حدث خطأ في الاتصال'));
          } else if (msg.type === 'ucl:state') {
            const st = msg.state as RemoteUclState;
            setWsError(null);
            setRemoteUcl(st);
            if (st.phase === 'WAITING') {
              setModeView('ONLINE_WAIT');
            } else {
              setModeView('ONLINE_MATCH');
            }

            if (st.phase === 'KICKING' && prevOnlinePhaseRef.current !== 'KICKING') {
              setSelectedZone(null);
              setIsAnimatingShot(false);
              setActiveKickDisplay(null);
              soundEngine.playWhistle();
            }

            if (
              st.phase === 'KICK_RESULT' &&
              st.lastKick &&
              prevOnlineKickNumRef.current !== st.lastKick.kickNumber
            ) {
              prevOnlineKickNumRef.current = st.lastKick.kickNumber;
              const lk = st.lastKick;
              const isMeShooter = lk.shooterRole === st.role;
              setActiveKickDisplay({
                kickNumber: lk.kickNumber,
                shooterRole: isMeShooter ? 'player' : 'opponent',
                shooterName: lk.shooterName,
                shooterCardTemplateId: lk.shooterCardTemplateId,
                shooterCardTier: lk.shooterCardTier,
                shooterZone: lk.shooterZone as ZoneIndex,
                keeperName: lk.keeperName,
                keeperCardTemplateId: lk.keeperCardTemplateId,
                keeperCardTier: lk.keeperCardTier,
                keeperZone: lk.keeperZone as ZoneIndex,
                isGoal: lk.isGoal,
                isSuddenDeath: lk.isSuddenDeath,
              });
              setIsAnimatingShot(true);
              soundEngine.playBallKick();
              window.setTimeout(() => {
                if (lk.isGoal) soundEngine.playGoalCheer();
                else soundEngine.playKeeperSave();
              }, 260);
            }

            if (st.phase === 'MATCH_OVER') {
              if (st.winner === 'you') soundEngine.playBriefcaseWin();
              else soundEngine.playDefeat();
            }
            prevOnlinePhaseRef.current = st.phase;
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 1800);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [modeView, initialUclCode]);

  // Award +100 points once on Online Match Over
  useEffect(() => {
    if (!remoteUcl || remoteUcl.phase !== 'MATCH_OVER' || !remoteUcl.you || !remoteUcl.opponent) {
      return;
    }
    const key = `${remoteUcl.code}_${remoteUcl.you.kicks.length}_${remoteUcl.opponent.kicks.length}_${remoteUcl.winner}`;
    if (onlineRecordedMatchKey === key) return;
    setOnlineRecordedMatchKey(key);

    const didWin = remoteUcl.winner === 'you';
    const goalsScored = remoteUcl.you.goals;
    const savesMade = remoteUcl.opponent.kicks.filter((g) => !g).length;
    onMatchComplete({
      didWin,
      pointsEarned: didWin ? UCL_WIN_POINTS : 0,
      goalsScored,
      savesMade,
    });
  }, [remoteUcl, onlineRecordedMatchKey, onMatchComplete]);

  // Keep selectedCardId pointing to a valid unused shooter card
  const activeUsedShooterTemplates =
    modeView === 'AI_MATCH'
      ? aiUsedShooterTemplates
      : remoteUcl?.you?.usedShooterIds ?? [];

  const availableShooterPool = useMemo(() => {
    const unused = uniqueRosterCards.filter(
      (c) => !activeUsedShooterTemplates.includes(c.templateId)
    );
    return unused.length > 0 ? unused : uniqueRosterCards;
  }, [uniqueRosterCards, activeUsedShooterTemplates]);

  useEffect(() => {
    const currentIsShooting =
      modeView === 'AI_MATCH'
        ? aiCurrentShooter === 'player'
        : Boolean(remoteUcl?.isMyTurnToShoot);

    const pool = currentIsShooting ? availableShooterPool : uniqueRosterCards;
    if (pool.length === 0) return;
    if (!selectedCardId || !pool.some((c) => c.instanceId === selectedCardId)) {
      setSelectedCardId(pool[0].instanceId);
    }
  }, [
    modeView,
    aiCurrentShooter,
    remoteUcl?.isMyTurnToShoot,
    availableShooterPool,
    uniqueRosterCards,
    selectedCardId,
  ]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('جاري الاتصال بسيرفر المباريات... حاول بعد لحظة.');
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        clientId,
        playerName: playerName.trim() || 'بطل الحلبة',
        playerAvatar,
        ...payload,
      })
    );
  };

  // ==================== AI MATCH HANDLERS ====================
  const startAiMatch = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    soundEngine.playWhistle();
    const rival = AI_RIVALS[Math.floor(Math.random() * AI_RIVALS.length)];
    setAiRival(rival);
    setAiKickNumber(1);
    setAiCurrentShooter('player');
    setAiPlayerKicks([]);
    setAiOppKicks([]);
    setAiUsedShooterTemplates([]);
    setAiWinner(null);
    setAiPhase('KICKING');
    setAiResultRecorded(false);
    setSelectedZone(null);
    setActiveKickDisplay(null);
    setIsAnimatingShot(false);
    setModeView('AI_MATCH');
  };

  const executeAiTurn = (zone: ZoneIndex) => {
    if (modeView !== 'AI_MATCH' || aiPhase !== 'KICKING') return;
    const chosenCard =
      uniqueRosterCards.find((c) => c.instanceId === selectedCardId) ??
      availableShooterPool[0];
    if (!chosenCard) return;

    const isPlayerShooting = aiCurrentShooter === 'player';
    const aiRandomZone = Math.floor(Math.random() * 6) as ZoneIndex;
    const shooterZone = isPlayerShooting ? zone : aiRandomZone;
    const keeperZone = isPlayerShooting ? aiRandomZone : zone;
    const isGoal = shooterZone !== keeperZone;

    const shooterTpl = isPlayerShooting ? chosenCard.templateId : aiRival.templateId;
    const shooterTier = isPlayerShooting ? chosenCard.tier : aiRival.tier;
    const keeperTpl = isPlayerShooting ? aiRival.templateId : chosenCard.templateId;
    const keeperTier = isPlayerShooting ? aiRival.tier : chosenCard.tier;

    const nextPlayerKicks = isPlayerShooting ? [...aiPlayerKicks, isGoal] : aiPlayerKicks;
    const nextOppKicks = !isPlayerShooting ? [...aiOppKicks, isGoal] : aiOppKicks;
    const nextUsed =
      isPlayerShooting && !aiUsedShooterTemplates.includes(chosenCard.templateId)
        ? [...aiUsedShooterTemplates, chosenCard.templateId]
        : aiUsedShooterTemplates;

    const display: KickDisplayData = {
      kickNumber: aiKickNumber,
      shooterRole: isPlayerShooting ? 'player' : 'opponent',
      shooterName: isPlayerShooting ? playerName : aiRival.name,
      shooterCardTemplateId: shooterTpl,
      shooterCardTier: shooterTier,
      shooterZone,
      keeperName: isPlayerShooting ? aiRival.name : playerName,
      keeperCardTemplateId: keeperTpl,
      keeperCardTier: keeperTier,
      keeperZone,
      isGoal,
      isSuddenDeath: aiKickNumber > 10,
    };

    setSelectedZone(zone);
    setActiveKickDisplay(display);
    setIsAnimatingShot(true);
    setAiPhase('ANIMATING');
    soundEngine.playBallKick();

    timerRef.current = window.setTimeout(() => {
      if (isGoal) soundEngine.playGoalCheer();
      else soundEngine.playKeeperSave();

      setAiPlayerKicks(nextPlayerKicks);
      setAiOppKicks(nextOppKicks);
      setAiUsedShooterTemplates(nextUsed);
      const decidedWinner = evaluateLocalWinner(nextPlayerKicks, nextOppKicks);
      setAiWinner(decidedWinner);
      setAiPhase('KICK_RESULT');
    }, 680);
  };

  const advanceAiKick = () => {
    soundEngine.playClick();
    if (aiWinner) {
      if (!aiResultRecorded) {
        setAiResultRecorded(true);
        const didWin = aiWinner === 'player';
        if (didWin) soundEngine.playBriefcaseWin();
        else soundEngine.playDefeat();
        onMatchComplete({
          didWin,
          pointsEarned: didWin ? UCL_WIN_POINTS : 0,
          goalsScored: aiPlayerKicks.filter(Boolean).length,
          savesMade: aiOppKicks.filter((g) => !g).length,
        });
      }
      setAiPhase('MATCH_OVER');
      return;
    }

    soundEngine.playWhistle();
    setAiKickNumber((n) => n + 1);
    setAiCurrentShooter((prev) => (prev === 'player' ? 'opponent' : 'player'));
    setSelectedZone(null);
    setActiveKickDisplay(null);
    setIsAnimatingShot(false);
    setAiPhase('KICKING');
  };

  // ==================== ONLINE MATCH HANDLERS ====================
  const handleCreateOnlineRoom = () => {
    soundEngine.playClick();
    prevOnlineKickNumRef.current = 0;
    prevOnlinePhaseRef.current = null;
    setOnlineRecordedMatchKey(null);
    setModeView('ONLINE_WAIT');
    // Slight delay if WS just opened inside effect
    window.setTimeout(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        sendWs({ type: 'ucl:create' });
      } else {
        const waitOpen = window.setInterval(() => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            window.clearInterval(waitOpen);
            sendWs({ type: 'ucl:create' });
          }
        }, 120);
        window.setTimeout(() => window.clearInterval(waitOpen), 5000);
      }
    }, 80);
  };

  const handleJoinOnlineRoom = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase();
    if (!clean) return;
    soundEngine.playClick();
    prevOnlineKickNumRef.current = 0;
    prevOnlinePhaseRef.current = null;
    setOnlineRecordedMatchKey(null);
    setModeView('ONLINE_WAIT');
    const trySend = () => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        sendWs({ type: 'ucl:join', code: clean });
        return true;
      }
      return false;
    };
    if (!trySend()) {
      const waitOpen = window.setInterval(() => {
        if (trySend()) window.clearInterval(waitOpen);
      }, 120);
      window.setTimeout(() => window.clearInterval(waitOpen), 5000);
    }
  };

  const handleSubmitOnlineZone = (zone: ZoneIndex) => {
    if (!remoteUcl || remoteUcl.phase !== 'KICKING' || remoteUcl.you?.lockedIn) return;
    const chosenCard =
      uniqueRosterCards.find((c) => c.instanceId === selectedCardId) ??
      availableShooterPool[0];
    if (!chosenCard) return;

    soundEngine.playClick();
    setSelectedZone(zone);
    sendWs({
      type: 'ucl:action',
      code: remoteUcl.code,
      zone,
      cardTemplateId: chosenCard.templateId,
      cardTier: chosenCard.tier,
    });
  };

  // ==================== SHARED RENDER DATA ====================
  const isOnline = modeView === 'ONLINE_MATCH' && remoteUcl;
  const activePhase =
    modeView === 'AI_MATCH'
      ? aiPhase
      : isOnline
        ? remoteUcl.phase === 'KICKING'
          ? 'KICKING'
          : remoteUcl.phase === 'KICK_RESULT'
            ? 'KICK_RESULT'
            : 'MATCH_OVER'
        : 'KICKING';

  const isPlayerShooting =
    modeView === 'AI_MATCH'
      ? aiCurrentShooter === 'player'
      : Boolean(isOnline && remoteUcl.isMyTurnToShoot);

  const playerKicks =
    modeView === 'AI_MATCH' ? aiPlayerKicks : remoteUcl?.you?.kicks ?? [];
  const oppKicks =
    modeView === 'AI_MATCH' ? aiOppKicks : remoteUcl?.opponent?.kicks ?? [];

  const playerGoals = playerKicks.filter(Boolean).length;
  const oppGoals = oppKicks.filter(Boolean).length;

  const oppName =
    modeView === 'AI_MATCH' ? aiRival.name : remoteUcl?.opponent?.name || 'صديقك';
  const oppAvatar =
    modeView === 'AI_MATCH'
      ? aiRival.templateId
      : remoteUcl?.opponent?.avatarTemplateId || 'cody_rhodes';

  const currentKickNum =
    modeView === 'AI_MATCH' ? aiKickNumber : remoteUcl?.kickNumber ?? 1;
  const isSuddenDeath = currentKickNum > 10;

  const activeCard =
    uniqueRosterCards.find((c) => c.instanceId === selectedCardId) ??
    availableShooterPool[0] ??
    roster[0];

  const myAvatarUrl = playerAvatar ? getTemplate(playerAvatar).imageUrl : null;
  const oppAvatarUrl = getTemplate(oppAvatar).imageUrl;

  const pointsPct = Math.min(100, Math.round((ucl.points / UCL_REWARD_COST) * 100));

  const keeperDivStyle = useMemo(() => {
    if (!activeKickDisplay || !isAnimatingShot) {
      return { x: 0, y: 0, rotate: 0 };
    }
    const zCfg = GOAL_ZONES[activeKickDisplay.keeperZone] ?? GOAL_ZONES[1];
    return zCfg.keeperDive;
  }, [activeKickDisplay, isAnimatingShot]);

  const ballTargetStyle = useMemo(() => {
    if (!activeKickDisplay || !isAnimatingShot) {
      return { left: '50%', top: '92%', scale: 1 };
    }
    const zCfg = GOAL_ZONES[activeKickDisplay.shooterZone] ?? GOAL_ZONES[1];
    return {
      left: zCfg.ballTarget.x,
      top: zCfg.ballTarget.y,
      scale: 0.72,
    };
  }, [activeKickDisplay, isAnimatingShot]);

  const activeKeeperImg = activeKickDisplay
    ? getTemplate(activeKickDisplay.keeperCardTemplateId).imageUrl
    : isPlayerShooting
      ? oppAvatarUrl
      : activeCard
        ? getTemplate(activeCard.templateId).imageUrl
        : myAvatarUrl;

  const renderKickDots = (kicks: boolean[], isActiveShooter: boolean) => {
    const slotsCount = Math.max(5, kicks.length + (isActiveShooter && kicks.length >= 5 ? 1 : 0));
    return (
      <div className="flex items-center gap-1.5">
        {Array.from({ length: slotsCount }, (_, idx) => {
          const val = kicks[idx];
          return (
            <span
              key={idx}
              className={`w-4 h-4 rounded-full border text-[9px] font-black flex items-center justify-center ${
                val === true
                  ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                  : val === false
                    ? 'bg-red-500/80 border-red-300 text-white'
                    : 'bg-slate-900/80 border-white/25 text-slate-500'
              }`}
            >
              {val === true ? '✓' : val === false ? '✕' : idx + 1}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <section className="relative rounded-2xl overflow-hidden border border-sky-400/35 bg-[#060B18] shadow-2xl">
      {/* Floodlit Champions League Night Stadium Backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={UCL_STADIUM_BACKDROP_URL}
          alt="ملعب التشامبيونز ليج"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(56,189,248,0.22),transparent_60%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#050914]/90 via-[#070E20]/75 to-[#040711]/96" />
      </div>

      <div className="relative z-10 p-4 md:p-6 space-y-6">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-sky-300/15">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-extrabold text-sky-300 tracking-wider font-condensed">
                CHAMPIONS LEAGUE · PENALTY SHOOTOUT
              </div>
              <h1 className="text-2xl md:text-3xl font-black text-white">
                بطولة التشامبيونز ليج (ضربات الجزاء)
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <span>
              نقاطك:{' '}
              <strong className="font-stats text-sky-300 text-sm">{ucl.points}</strong>
              <span className="text-slate-500 font-stats"> / {UCL_REWARD_COST}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الانتصارات: <strong className="font-stats text-amber-300">{ucl.matchesWon}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الأهداف: <strong className="font-stats text-emerald-300">{ucl.goalsScored}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              التصديات: <strong className="font-stats text-cyan-300">{ucl.savesMade}</strong>
            </span>
          </div>
        </div>

        {/* ==================== LOBBY VIEW ==================== */}
        {modeView === 'LOBBY' && (
          <div className="space-y-6">
            {/* 1000-Point Reward Vault */}
            <div className="rounded-2xl bg-black/65 border border-sky-400/30 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg md:text-xl font-black text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-sky-300" />
                    <span>جائزة الـ ١٠٠٠ نقطة في التشامبيونز ليج</span>
                  </h2>
                  <p className="text-xs text-slate-300 mt-1">
                    الفوز في أي مباراة يمنحك <strong className="text-amber-300">+١٠٠ نقطة</strong> والخسارة لا تمنح نقاطاً.
                    عند جمع ١٠٠٠ نقطة يمكنك الحصول على مصارع من الخانتين المخصصتين أدناه.
                  </p>
                </div>
                <div className="font-stats text-base font-black text-sky-300">
                  {ucl.points} / {UCL_REWARD_COST} نقطة
                </div>
              </div>

              <div className="h-3 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pointsPct}%` }}
                  transition={{ duration: 0.4 }}
                  className="h-full bg-gradient-to-l from-sky-400 via-blue-500 to-amber-400"
                />
              </div>

              {/* 2 Reserved Wrestler Reward Slots */}
              <div className="grid md:grid-cols-2 gap-4 pt-1">
                {UCL_REWARD_SLOTS.map((slot) => {
                  const bought = ucl.purchaseCounts?.[slot.id] ?? 0;
                  const alreadyClaimed = bought >= slot.maxPurchases;
                  const canAfford = ucl.points >= slot.costPoints;
                  const previewCard =
                    slot.isConfigured && slot.templateId
                      ? createCard(
                          slot.templateId,
                          slot.tier,
                          slot.level,
                          Boolean(slot.isPro),
                          Boolean(slot.isPerfectPro)
                        )
                      : null;

                  return (
                    <div
                      key={slot.id}
                      className="rounded-2xl border border-sky-400/30 bg-[#0D1528]/90 p-4 flex flex-col sm:flex-row items-center gap-4"
                    >
                      {previewCard ? (
                        <SuperCard card={previewCard} size="sm" />
                      ) : (
                        <div className="w-36 h-48 rounded-2xl border-2 border-dashed border-sky-400/35 bg-sky-950/20 flex flex-col items-center justify-center text-center p-3 gap-2 shrink-0">
                          <Clock className="w-7 h-7 text-sky-300" />
                          <span className="font-condensed text-xs font-black text-sky-200 tracking-wider">
                            RESERVED #{slot.slotNumber}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            بانتظار تحديد المصارع
                          </span>
                        </div>
                      )}

                      <div className="flex-1 space-y-2 text-center sm:text-right">
                        <div className="text-xs font-extrabold text-sky-300 font-condensed">
                          CHAMPIONS LEAGUE EXCLUSIVE · {slot.costPoints} PTS
                        </div>
                        <h3 className="text-lg font-black text-white">
                          {previewCard ? getTemplate(previewCard.templateId).nameAr : slot.titleAr}
                        </h3>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {slot.subtitleAr}
                        </p>

                        {!slot.isConfigured ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                            <Lock className="w-3.5 h-3.5" />
                            <span>جاهز لفتح المصارع فور تحديده (١٠٠٠ نقطة)</span>
                          </div>
                        ) : alreadyClaimed ? (
                          <div className="text-xs font-black text-emerald-400">
                            تم استلام هذا المصارع!
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              if (!previewCard) return;
                              soundEngine.playProCombine();
                              onClaimRewardSlot(slot, previewCard);
                            }}
                            className={`px-5 py-2.5 rounded-xl font-black text-xs transition-colors ${
                              canAfford
                                ? 'bg-sky-400 hover:bg-sky-300 text-slate-950 cursor-pointer'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {canAfford
                              ? `استلام مقابل ${slot.costPoints} نقطة`
                              : `تحتاج ${slot.costPoints - ucl.points} نقطة إضافية`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Play Options: vs Computer & vs Friend Online */}
            <div className="grid lg:grid-cols-2 gap-5">
              {/* vs Computer */}
              <div className="rounded-2xl bg-black/65 border border-white/15 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="text-xs font-extrabold text-amber-300 font-condensed">
                    SOLO STADIUM CHALLENGE · 5 PENALTIES + SUDDEN DEATH
                  </div>
                  <h2 className="text-2xl font-black text-white">
                    ضربات جزاء ضد الكمبيوتر
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    مباراة من ٥ ركلات ترجيح في ملعب التشامبيونز ليج! تتبادل فيها الأدوار: مرة تسدد بأحد مصارعيك (بدون تكرار نفس المصارع) ومرة تقف حارس مرمى للتصدي لركلات الخصم. عند التعادل تستمر الركلات الحاسمة حتى فوز أحدكما!
                  </p>
                </div>

                <button
                  type="button"
                  onClick={startAiMatch}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-l from-sky-400 to-blue-500 hover:brightness-110 text-slate-950 font-black text-base cursor-pointer shadow-[0_8px_24px_rgba(56,189,248,0.3)]"
                >
                  ابدأ ضربات الجزاء ضد الكمبيوتر (+١٠٠ نقطة للفوز)
                </button>
              </div>

              {/* vs Friend Online */}
              <div className="rounded-2xl bg-black/65 border border-sky-400/35 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="text-xs font-extrabold text-sky-300 font-condensed flex items-center gap-1.5">
                    <Users className="w-4 h-4" />
                    <span>ONLINE 1V1 SHOOTOUT</span>
                  </div>
                  <h2 className="text-2xl font-black text-white">
                    تحدي ضربات الجزاء مع صديق أونلاين
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    أنشئ غرفة وأرسل الكود أو الرابط لصديقك! جولة تسدد أنت ويحاول هو التصدي، والجولة التالية يسدد هو وتقف أنت حارساً في نفس الشبكة المباشرة، والفائز يحصل على +١٠٠ نقطة.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleCreateOnlineRoom}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                  >
                    إنشاء مباراة جديدة مع صديق
                  </button>

                  <form onSubmit={handleJoinOnlineRoom} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="أدخل كود الغرفة للانضمام"
                      maxLength={8}
                      dir="ltr"
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0B1222] border border-white/15 text-sm font-stats text-white text-center tracking-widest focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs cursor-pointer whitespace-nowrap shrink-0"
                    >
                      انضمام الآن
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== ONLINE WAITING ROOM ==================== */}
        {modeView === 'ONLINE_WAIT' && (
          <div className="max-w-xl mx-auto rounded-2xl bg-black/75 border border-sky-400/40 p-6 text-center space-y-5">
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-sky-300">
              <Wifi className={`w-4 h-4 ${wsConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
              <span>{wsConnected ? 'متصل بسيرفر التشامبيونز ليج' : 'جاري الاتصال بالسيرفر...'}</span>
            </div>

            {wsError && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 font-bold">
                {wsError}
              </div>
            )}

            {remoteUcl ? (
              <>
                <h2 className="text-2xl font-black text-white">في انتظار دخول صديقك للملعب...</h2>
                <div className="p-4 rounded-2xl bg-[#0B1325] border border-sky-400/35 space-y-2">
                  <div className="text-xs text-slate-400">كود غرفة التشامبيونز ليج:</div>
                  <div className="font-stats text-4xl font-black tracking-[0.25em] text-sky-300">
                    {remoteUcl.code}
                  </div>
                </div>

                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(remoteUcl.code).catch(() => {});
                      setCopiedCode(true);
                      window.setTimeout(() => setCopiedCode(false), 1800);
                    }}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedCode ? 'تم نسخ الكود' : 'نسخ الكود'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?ucl=${remoteUcl.code}`;
                      navigator.clipboard?.writeText(url).catch(() => {});
                      setCopiedLink(true);
                      window.setTimeout(() => setCopiedLink(false), 1800);
                    }}
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-black text-slate-950 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                    <span>{copiedLink ? 'تم نسخ رابط الدعوة' : 'نسخ رابط الدعوة المباشر'}</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="py-6 text-sm text-slate-300">جاري تجهيز الغرفة...</div>
            )}

            <button
              type="button"
              onClick={() => {
                setRemoteUcl(null);
                setModeView('LOBBY');
              }}
              className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              رجوع للقائمة
            </button>
          </div>
        )}

        {/* ==================== ACTIVE PENALTY SHOOTOUT STADIUM ==================== */}
        {(modeView === 'AI_MATCH' || modeView === 'ONLINE_MATCH') && (
          <div className="space-y-5">
            {/* Stadium Scoreboard */}
            <div className="rounded-2xl bg-black/75 border border-sky-400/35 p-4 flex flex-wrap items-center justify-between gap-4">
              {/* Player Side */}
              <div className="flex items-center gap-3">
                {myAvatarUrl ? (
                  <img
                    src={myAvatarUrl}
                    alt={playerName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover object-top border-2 border-sky-400 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-sky-500/20 border border-sky-400 flex items-center justify-center">
                    <Shield className="w-5 h-5 text-sky-300" />
                  </div>
                )}
                <div className="space-y-1">
                  <div className="text-sm font-black text-white">{playerName}</div>
                  {renderKickDots(playerKicks, isPlayerShooting)}
                </div>
              </div>

              {/* Center Score & Turn Status */}
              <div className="text-center space-y-1">
                <div className="text-[11px] font-black text-sky-300">
                  {isSuddenDeath
                    ? `ركلات الحسم المفاجئ (ركلة ${currentKickNum})`
                    : `ضربات الجزاء · الركلة ${currentKickNum} من ١٠`}
                </div>
                <div className="font-stats text-3xl font-black text-white tracking-wider">
                  <span className="text-sky-300">{playerGoals}</span>
                  <span className="mx-3 text-slate-500 text-xl">-</span>
                  <span className="text-amber-300">{oppGoals}</span>
                </div>
                {activePhase !== 'MATCH_OVER' && (
                  <div
                    className={`text-xs font-black ${
                      isPlayerShooting ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isPlayerShooting
                      ? 'دورك الآن: أنت المهاجم — اختر مصارعاً وسدد!'
                      : 'دورك الآن: أنت حارس المرمى — توقع اتجاه الكرة للتصدي!'}
                  </div>
                )}
              </div>

              {/* Opponent Side */}
              <div className="flex items-center gap-3 flex-row-reverse sm:flex-row">
                <div className="space-y-1 text-right sm:text-left">
                  <div className="text-sm font-black text-white">{oppName}</div>
                  {renderKickDots(oppKicks, !isPlayerShooting)}
                </div>
                <img
                  src={oppAvatarUrl}
                  alt={oppName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover object-top border-2 border-amber-400 shrink-0"
                />
              </div>
            </div>

            {wsError && (
              <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 font-bold">
                {wsError}
              </div>
            )}

            {/* MATCH OVER SUMMARY */}
            {activePhase === 'MATCH_OVER' ? (
              <div className="rounded-2xl bg-black/80 border border-amber-400/45 p-7 text-center space-y-5">
                <Trophy
                  className={`w-14 h-14 mx-auto ${
                    (modeView === 'AI_MATCH' ? aiWinner === 'player' : remoteUcl?.winner === 'you')
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }`}
                />
                <div className="space-y-1">
                  <h2 className="text-2xl md:text-3xl font-black text-white">
                    {(modeView === 'AI_MATCH' ? aiWinner === 'player' : remoteUcl?.winner === 'you')
                      ? 'أبطال التشامبيونز ليج! انتصار عظيم بركلات الترجيح!'
                      : 'انتهت ركلات الترجيح بفوز المنافس'}
                  </h2>
                  <p className="text-sm text-slate-300">
                    النتيجة النهائية: <strong className="font-stats text-white">{playerGoals} - {oppGoals}</strong>{' '}
                    ·{' '}
                    {(modeView === 'AI_MATCH' ? aiWinner === 'player' : remoteUcl?.winner === 'you') ? (
                      <strong className="text-emerald-300">حصلت على +{UCL_WIN_POINTS} نقطة تشامبيونز ليج!</strong>
                    ) : (
                      <span className="text-slate-400">الخاسر لا يحصل على نقاط (٠ نقطة)</span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {modeView === 'AI_MATCH' ? (
                    <button
                      type="button"
                      onClick={startAiMatch}
                      className="px-6 py-3 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-sm cursor-pointer flex items-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>مباراة جديدة ضد الكمبيوتر</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(remoteUcl?.you?.rematchReady)}
                      onClick={() => {
                        soundEngine.playClick();
                        if (remoteUcl) sendWs({ type: 'ucl:rematch', code: remoteUcl.code });
                      }}
                      className="px-6 py-3 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-slate-950 font-black text-sm cursor-pointer"
                    >
                      {remoteUcl?.you?.rematchReady ? 'في انتظار موافقة صديقك...' : 'طلب إعادة المباراة'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setRemoteUcl(null);
                      setModeView('LOBBY');
                    }}
                    className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm cursor-pointer"
                  >
                    العودة لقائمة التشامبيونز ليج
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* BIG STADIUM GOAL NET & PITCH */}
                <div className="relative rounded-2xl border border-sky-400/35 bg-gradient-to-b from-[#071329]/85 via-[#0B1F24]/80 to-[#0C3522]/90 p-4 md:p-6 overflow-hidden">
                  {/* Floodlight Glow */}
                  <div className="absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_at_top,rgba(125,211,252,0.28),transparent_70%)] pointer-events-none" />

                  {/* Active Keeper & Shooter Banner */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-4 text-xs">
                    <div className="font-bold text-sky-200">
                      {isPlayerShooting
                        ? `المسدد: ${activeCard ? getTemplate(activeCard.templateId).nameEn : playerName}`
                        : `المسدد: ${oppName}`}
                    </div>
                    <div className="font-bold text-amber-200">
                      {isPlayerShooting
                        ? `الحارس: ${oppName}`
                        : `الحارس: ${activeCard ? getTemplate(activeCard.templateId).nameEn : playerName}`}
                    </div>
                  </div>

                  {/* THE BIG GOAL FRAME */}
                  <div className="relative max-w-3xl mx-auto">
                    <div
                      className="relative rounded-t-2xl border-t-[8px] border-x-[8px] border-white/90 shadow-[0_0_40px_rgba(56,189,248,0.25)] overflow-hidden"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(0deg, rgba(255,255,255,0.09) 0 1px, transparent 1px 22px), repeating-linear-gradient(90deg, rgba(255,255,255,0.09) 0 1px, transparent 1px 22px)',
                        backgroundColor: 'rgba(6, 15, 34, 0.72)',
                      }}
                    >
                      {/* Animated Goalkeeper Inside Goal */}
                      <motion.div
                        animate={keeperDivStyle}
                        transition={{ type: 'spring', stiffness: 220, damping: 16 }}
                        className="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
                      >
                        <div className="flex flex-col items-center">
                          <div className="w-16 h-16 md:w-20 md:h-20 rounded-full overflow-hidden border-2 border-amber-400 shadow-[0_0_24px_rgba(250,204,21,0.65)] bg-slate-900">
                            {activeKeeperImg && (
                              <img
                                src={activeKeeperImg}
                                alt="حارس المرمى"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                              />
                            )}
                          </div>
                          <span className="mt-1 px-2 py-0.5 rounded bg-slate-950/90 border border-amber-400/50 text-[10px] font-black text-amber-300">
                            🧤 الحارس
                          </span>
                        </div>
                      </motion.div>

                      {/* 6 Interactive Goal Zones */}
                      <div className="relative z-20 grid grid-cols-3 gap-2.5 p-3 md:p-4 min-h-[210px] md:min-h-[250px]">
                        {GOAL_ZONES.map((z) => {
                          const isLockedZone = selectedZone === z.id;
                          const isShotTarget =
                            activeKickDisplay && isAnimatingShot && activeKickDisplay.shooterZone === z.id;
                          const isKeeperTarget =
                            activeKickDisplay && isAnimatingShot && activeKickDisplay.keeperZone === z.id;
                          const disabled =
                            activePhase !== 'KICKING' ||
                            Boolean(isOnline && remoteUcl.you?.lockedIn);

                          return (
                            <button
                              key={z.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                if (modeView === 'AI_MATCH') executeAiTurn(z.id);
                                else handleSubmitOnlineZone(z.id);
                              }}
                              className={`relative rounded-xl border-2 transition-all flex flex-col items-center justify-center p-2 min-h-[88px] ${
                                isShotTarget
                                  ? activeKickDisplay.isGoal
                                    ? 'border-emerald-400 bg-emerald-500/30'
                                    : 'border-red-400 bg-red-500/30'
                                  : isLockedZone
                                    ? 'border-amber-400 bg-amber-400/20'
                                    : disabled
                                      ? 'border-white/10 bg-black/20 cursor-default'
                                      : 'border-sky-300/35 bg-sky-500/10 hover:bg-sky-400/25 hover:border-amber-300 cursor-pointer'
                              }`}
                            >
                              <span className="text-xs md:text-sm font-black text-white drop-shadow">
                                {z.label}
                              </span>
                              <span className="text-[10px] text-sky-200/85 mt-0.5">
                                {disabled
                                  ? isKeeperTarget
                                    ? 'قفزة الحارس'
                                    : isShotTarget
                                      ? 'مسار الكرة'
                                      : ''
                                  : isPlayerShooting
                                    ? '⚽ تسديد هنا'
                                    : '🧤 تصدّي هنا'}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Animated Flying Football */}
                      <motion.div
                        animate={ballTargetStyle}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        style={{ transform: 'translate(-50%, -50%)' }}
                        className="absolute z-30 pointer-events-none"
                      >
                        <FootballSvg className="w-10 h-10 md:w-12 md:h-12 drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]" />
                      </motion.div>
                    </div>

                    {/* Penalty Box Turf & Penalty Spot */}
                    <div className="h-14 border-t-2 border-white/60 bg-gradient-to-b from-emerald-800/75 to-emerald-950/90 rounded-b-xl flex items-center justify-center relative">
                      <div className="w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)]" />
                      <span className="absolute right-4 text-[11px] font-bold text-emerald-200/90">
                        نقطة الجزاء
                      </span>
                    </div>
                  </div>

                  {/* Online Waiting Status OR Kick Result Banner */}
                  {isOnline && remoteUcl.phase === 'KICKING' && remoteUcl.you?.lockedIn && (
                    <div className="mt-4 p-3 rounded-xl bg-sky-950/60 border border-sky-400/40 text-center text-xs font-bold text-sky-200">
                      تم تثبيت اختيارك! في انتظار تنفيذ {oppName}...
                    </div>
                  )}

                  <AnimatePresence>
                    {activePhase === 'KICK_RESULT' && activeKickDisplay && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        className={`mt-4 rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                          activeKickDisplay.isGoal
                            ? 'bg-emerald-950/65 border-emerald-400/60'
                            : 'bg-red-950/60 border-red-400/55'
                        }`}
                      >
                        <div>
                          <div className="text-lg md:text-xl font-black text-white">
                            {activeKickDisplay.isGoal
                              ? `جووول!! سجل ${activeKickDisplay.shooterName} في ${GOAL_ZONES[activeKickDisplay.shooterZone]?.label}!`
                              : `تصدي بطولي!! الحارس ${activeKickDisplay.keeperName} أنقذ التسديدة!`}
                          </div>
                          <div className="text-xs text-slate-300 mt-0.5">
                            المسدد ({getTemplate(activeKickDisplay.shooterCardTemplateId).nameEn}) vs
                            الحارس ({getTemplate(activeKickDisplay.keeperCardTemplateId).nameEn})
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (modeView === 'AI_MATCH') {
                              advanceAiKick();
                            } else if (remoteUcl) {
                              soundEngine.playClick();
                              sendWs({
                                type: 'ucl:next_kick',
                                code: remoteUcl.code,
                                kickNumber: remoteUcl.kickNumber,
                              });
                            }
                          }}
                          className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {modeView === 'AI_MATCH'
                            ? aiWinner
                              ? 'عرض النتيجة النهائية'
                              : 'الركلة التالية'
                            : remoteUcl?.winner
                              ? 'عرض النتيجة النهائية'
                              : 'الركلة التالية'}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* WRESTLER PICKER (NO-REPEAT FOR SHOOTING) */}
                {activePhase === 'KICKING' && !(isOnline && remoteUcl?.you?.lockedIn) && (
                  <div className="rounded-2xl bg-black/70 border border-white/10 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-white">
                          {isPlayerShooting
                            ? 'اختر المصارع الذي سيسدد ضربة الجزاء (لا يُكرر نفس المصارع)'
                            : 'اختر المصارع الذي سيقف حارس مرمى الآن'}
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          {isPlayerShooting
                            ? 'اضغط على المصارع ثم اضغط على الزاوية في الشبكة أعلاه لتسديد الكرة.'
                            : 'اضغط على الزاوية التي تتوقع أن يسدد إليها الخصم للتصدي للكرة.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRemoteUcl(null);
                          setModeView('LOBBY');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-300 cursor-pointer"
                      >
                        إنهاء والعودة
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2.5 max-h-56 overflow-y-auto pr-1">
                      {uniqueRosterCards.map((card) => {
                        const tpl = getTemplate(card.templateId);
                        const tier = TIER_CONFIG[card.tier] || TIER_CONFIG.swarm;
                        const alreadyKicked =
                          isPlayerShooting &&
                          activeUsedShooterTemplates.includes(card.templateId) &&
                          availableShooterPool.some((u) => u.templateId !== card.templateId);
                        const isSelected = activeCard?.instanceId === card.instanceId;

                        return (
                          <button
                            key={card.instanceId}
                            type="button"
                            disabled={alreadyKicked}
                            onClick={() => {
                              soundEngine.playClick();
                              setSelectedCardId(card.instanceId);
                            }}
                            className={`relative rounded-xl border p-2 text-center transition-all ${
                              alreadyKicked
                                ? 'border-white/5 bg-slate-900/50 opacity-40 cursor-not-allowed'
                                : isSelected
                                  ? 'border-sky-400 bg-sky-500/20 shadow-[0_0_16px_rgba(56,189,248,0.4)] cursor-pointer'
                                  : 'border-white/10 bg-[#0D1422] hover:border-white/30 cursor-pointer'
                            }`}
                          >
                            <img
                              src={tpl.imageUrl}
                              alt={tpl.nameEn}
                              referrerPolicy="no-referrer"
                              className="w-12 h-14 mx-auto rounded-lg object-cover object-top border border-white/10"
                            />
                            <div
                              className="font-condensed text-[9px] font-black truncate mt-1"
                              style={{ color: tier.textHex }}
                            >
                              {tier.nameEn}
                            </div>
                            <div className="text-[11px] font-black text-white truncate">
                              {tpl.nameAr}
                            </div>
                            {alreadyKicked && (
                              <div className="text-[9px] font-bold text-amber-300 mt-0.5">
                                سدد سابقاً
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
