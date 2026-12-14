import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  Flame,
  Link2,
  Shield,
  Smartphone,
  Swords,
  Trophy,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { ARENA_BACKDROP_URL, STAT_LABELS } from '../data/wrestlers';
import { MatchStipulation, PlayerCard, StatKey, SupportCard } from '../types/game';
import { getPersistentClientId } from '../utils/clientIdentity';
import {
  calculateDraftPicksReward,
  checkFinisherProc,
  createCard,
  formatStat,
  getCardStats,
  getSupport,
  getTagCompatibility,
  getTemplate,
} from '../utils/gameLogic';
import { soundEngine } from '../utils/sound';
import { SuperCard } from './SuperCard';

interface FriendsArenaProps {
  playerName?: string;
  playerDeck: PlayerCard[];
  playerSupportIds: string[];
  initialRoomCode?: string | null;
  winMilestoneStreak?: number;
  onPvpMatchFinished: (
    didWin: boolean,
    creditsEarned: number,
    picksEarned: number,
    meta?: { isDraw?: boolean; nextMilestone?: number; redChargesEarned?: number }
  ) => void;
  onGoToDraft: () => void;
}

interface RemotePlayerSummary {
  name: string;
  deck: PlayerCard[];
  supports: SupportCard[];
  usedCardIds: string[];
  usedSupportIds: string[];
  lockedIn: boolean;
  lockedCardIds: string[];
  lockedSupportId: string | null;
  score: number;
  rematchReady: boolean;
}

interface RemoteRoomState {
  code: string;
  role: 'host' | 'guest';
  phase: 'WAITING' | 'SELECTING' | 'ROUND_RESULT' | 'MATCH_OVER';
  currentRoundIdx: number;
  stipulation: MatchStipulation;
  you: RemotePlayerSummary | null;
  opponent: {
    name: string;
    connected: boolean;
    deckCount: number;
    usedCount: number;
    lockedIn: boolean;
    score: number;
    rematchReady: boolean;
  } | null;
  latestOutcome: {
    roundNumber: number;
    stipulation: MatchStipulation;
    yourCards: PlayerCard[];
    opponentCards: PlayerCard[];
    yourSupportUsed?: SupportCard;
    opponentSupportUsed?: SupportCard;
    yourFinisherProc?: { cardName: string; finisher: string; bonus: number };
    opponentFinisherProc?: { cardName: string; finisher: string; bonus: number };
    yourSynergyBonus: number;
    opponentSynergyBonus: number;
    yourTotal: number;
    opponentTotal: number;
    winner: 'you' | 'opponent' | 'draw';
  } | null;
}

function getOrCreateClientId(): string {
  return getPersistentClientId();
}

function buildLocalStipulations(): MatchStipulation[] {
  const pool: StatKey[] = ['pow', 'tgh', 'spd', 'cha'];
  const pick = (n: number): StatKey[] => [...pool].sort(() => Math.random() - 0.5).slice(0, n);
  const r1 = pick(2);
  const r2 = pick(2);
  const r3 = pick(2);
  return [
    { roundNumber: 1, isTagTeam: false, stats: r1, title: `الجولة ١ · فردي: ${r1.map((s) => STAT_LABELS[s].ar).join(' و ')}` },
    { roundNumber: 2, isTagTeam: true, stats: r2, title: `الجولة ٢ · زوجي: ${r2.map((s) => STAT_LABELS[s].ar).join(' و ')}` },
    { roundNumber: 3, isTagTeam: false, stats: r3, title: `الجولة ٣ · الحسم: ${r3.map((s) => STAT_LABELS[s].ar).join(' و ')}` },
  ];
}

function computeLocalScore(cards: PlayerCard[], stats: StatKey[], isTagTeam: boolean) {
  let raw = 0;
  for (const c of cards) {
    const s = getCardStats(c);
    for (const k of stats) raw += s[k];
  }
  let synergy = 0;
  if (isTagTeam && cards.length === 2) {
    const compat = getTagCompatibility(cards[0], cards[1]);
    synergy = Math.round(raw * compat.bonusRate);
  }
  const finisher = checkFinisherProc(cards, stats);
  return { total: raw + synergy + (finisher?.bonus ?? 0), synergy, finisher };
}

export const FriendsArena: React.FC<FriendsArenaProps> = ({
  playerName: globalPlayerName = 'بطل الحلبة',
  playerDeck,
  playerSupportIds,
  initialRoomCode,
  winMilestoneStreak = 0,
  onPvpMatchFinished,
  onGoToDraft,
}) => {
  const [subMode, setSubMode] = useState<'online' | 'local'>('online');

  // --- ONLINE WEBSOCKET PVP STATE ---
  const [playerName, setPlayerName] = useState(globalPlayerName);
  const [joinCodeInput, setJoinCodeInput] = useState(initialRoomCode ?? '');
  const [roomState, setRoomState] = useState<RemoteRoomState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedSupId, setSelectedSupId] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [rewardedMatchKey, setRewardedMatchKey] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const prevPhaseRef = useRef<string | null>(null);

  const equippedSupports = useMemo(
    () =>
      playerSupportIds
        .map((id) => getSupport(id))
        .filter((s): s is SupportCard => Boolean(s)),
    [playerSupportIds]
  );

  // Connect WebSocket
  useEffect(() => {
    if (subMode !== 'online') return;
    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        setWsError(null);
      };

      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'room:error') {
            setWsError(msg.message);
          } else if (msg.type === 'room:state') {
            const nextState: RemoteRoomState = msg.state;
            setWsError(null);
            setRoomState(nextState);

            if (prevPhaseRef.current !== nextState.phase) {
              if (nextState.phase === 'SELECTING') {
                setSelectedIds([]);
                setSelectedSupId(null);
                if (prevPhaseRef.current === 'WAITING') {
                  soundEngine.playBell();
                }
              } else if (nextState.phase === 'ROUND_RESULT') {
                soundEngine.playSlam();
              } else if (nextState.phase === 'MATCH_OVER') {
                const didWin = (nextState.you?.score ?? 0) >= (nextState.opponent?.score ?? 0);
                if (didWin) soundEngine.playVictory();
                else soundEngine.playDefeat();
              }
              prevPhaseRef.current = nextState.phase;
            }
          }
        } catch {
          // ignore
        }
      };

      socket.onclose = () => {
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
    };
  }, [subMode]);

  // Auto-award PvP rewards once per completed match
  useEffect(() => {
    if (!roomState || roomState.phase !== 'MATCH_OVER' || !roomState.you || !roomState.opponent) {
      return;
    }
    const key = `${roomState.code}_${roomState.you.score}_${roomState.opponent.score}_${roomState.currentRoundIdx}`;
    if (rewardedMatchKey === key) return;
    setRewardedMatchKey(key);

    const isDraw = roomState.you.score === roomState.opponent.score;
    const didWin = roomState.you.score > roomState.opponent.score;
    const cleanSweep = didWin && roomState.opponent.score === 0;
    const picksInfo = calculateDraftPicksReward({
      didWin,
      isDraw,
      cleanSweep,
      currentWinMilestone: winMilestoneStreak,
    });
    onPvpMatchFinished(didWin, didWin ? 180 : isDraw ? 110 : 75, picksInfo.finalPicks, {
      isDraw,
      nextMilestone: picksInfo.nextMilestone,
      redChargesEarned: didWin ? 2 : 1,
    });
  }, [roomState, rewardedMatchKey, onPvpMatchFinished, winMilestoneStreak]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('جاري إعادة الاتصال بالخادم، حاول بعد لحظة.');
      return;
    }
    wsRef.current.send(JSON.stringify(payload));
  };

  const handleCreateRoom = () => {
    soundEngine.playClick();
    setRewardedMatchKey(null);
    sendWs({
      type: 'room:create',
      clientId: clientIdRef.current,
      playerName: playerName.trim() || 'اللاعب ١',
      deck: playerDeck,
      supports: equippedSupports,
    });
  };

  const handleJoinRoom = () => {
    if (!joinCodeInput.trim()) return;
    soundEngine.playClick();
    setRewardedMatchKey(null);
    sendWs({
      type: 'room:join',
      code: joinCodeInput.trim().toUpperCase(),
      clientId: clientIdRef.current,
      playerName: playerName.trim() || 'اللاعب ٢',
      deck: playerDeck,
      supports: equippedSupports,
    });
  };

  const handleLockSelection = () => {
    if (!roomState || !roomState.you) return;
    const req = roomState.stipulation.isTagTeam ? 2 : 1;
    if (selectedIds.length !== req) return;
    soundEngine.playCardFlip();
    sendWs({
      type: 'round:pick',
      code: roomState.code,
      clientId: clientIdRef.current,
      cardIds: selectedIds,
      supportId: selectedSupId,
    });
  };

  const handleNextOnlineRound = () => {
    if (!roomState) return;
    soundEngine.playClick();
    sendWs({
      type: 'round:next',
      code: roomState.code,
      clientId: clientIdRef.current,
    });
  };

  const handleOnlineRematch = () => {
    if (!roomState) return;
    soundEngine.playClick();
    setRewardedMatchKey(null);
    sendWs({
      type: 'room:rematch',
      code: roomState.code,
      clientId: clientIdRef.current,
      deck: playerDeck,
      supports: equippedSupports,
    });
  };

  const copyInvite = (type: 'code' | 'link') => {
    if (!roomState) return;
    const text =
      type === 'code'
        ? roomState.code
        : `${window.location.origin}/?room=${roomState.code}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedType(type);
    window.setTimeout(() => setCopiedType(null), 2200);
  };

  // --- LOCAL PASS & PLAY (2 PLAYERS SAME DEVICE) ---
  const friendPresetDeck = useMemo<PlayerCard[]>(
    () => [
      createCard('jey_uso', playerDeck[0]?.tier ?? 'behemoth', 5),
      createCard('bron_breakker', playerDeck[1]?.tier ?? 'biomech', 6),
      createCard('tiffany_stratton', playerDeck[2]?.tier ?? 'swarm', 7),
      createCard('logan_paul', playerDeck[3]?.tier ?? 'biomech', 5),
    ],
    [playerDeck]
  );

  const [localPhase, setLocalPhase] = useState<'SETUP' | 'P1_PICK' | 'HANDOFF' | 'P2_PICK' | 'CLASH' | 'DONE'>('SETUP');
  const [localStips, setLocalStips] = useState<MatchStipulation[]>(() => buildLocalStipulations());
  const [localRound, setLocalRound] = useState(0);
  const [p1Used, setP1Used] = useState<string[]>([]);
  const [p2Used, setP2Used] = useState<string[]>([]);
  const [p1Pick, setP1Pick] = useState<string[]>([]);
  const [p2Pick, setP2Pick] = useState<string[]>([]);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [localResult, setLocalResult] = useState<{
    p1Cards: PlayerCard[];
    p2Cards: PlayerCard[];
    p1Total: number;
    p2Total: number;
    winner: 'p1' | 'p2' | 'draw';
  } | null>(null);

  const startLocalMatch = () => {
    soundEngine.playBell();
    setLocalStips(buildLocalStipulations());
    setLocalRound(0);
    setP1Used([]);
    setP2Used([]);
    setP1Pick([]);
    setP2Pick([]);
    setP1Score(0);
    setP2Score(0);
    setLocalResult(null);
    setLocalPhase('P1_PICK');
  };

  const lockLocalP1 = () => {
    const req = localStips[localRound].isTagTeam ? 2 : 1;
    if (p1Pick.length !== req) return;
    soundEngine.playCardFlip();
    setLocalPhase('HANDOFF');
  };

  const lockLocalP2 = () => {
    const stip = localStips[localRound];
    const req = stip.isTagTeam ? 2 : 1;
    if (p2Pick.length !== req) return;

    const c1 = p1Pick.map((id) => playerDeck.find((c) => c.instanceId === id)!).filter(Boolean);
    const c2 = p2Pick.map((id) => friendPresetDeck.find((c) => c.instanceId === id)!).filter(Boolean);

    const r1 = computeLocalScore(c1, stip.stats, stip.isTagTeam);
    const r2 = computeLocalScore(c2, stip.stats, stip.isTagTeam);
    const w = r1.total > r2.total ? 'p1' : r2.total > r1.total ? 'p2' : 'draw';

    if (w === 'p1') setP1Score((s) => s + 1);
    if (w === 'p2') setP2Score((s) => s + 1);
    setP1Used((u) => [...u, ...p1Pick]);
    setP2Used((u) => [...u, ...p2Pick]);
    setLocalResult({ p1Cards: c1, p2Cards: c2, p1Total: r1.total, p2Total: r2.total, winner: w });
    soundEngine.playSlam();
    setLocalPhase('CLASH');
  };

  const nextLocalRound = () => {
    soundEngine.playClick();
    if (p1Score >= 2 || p2Score >= 2 || localRound >= 2) {
      setLocalPhase('DONE');
    } else {
      setLocalRound((r) => r + 1);
      setP1Pick([]);
      setP2Pick([]);
      setLocalResult(null);
      setLocalPhase('P1_PICK');
    }
  };

  return (
    <section className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#090C13] shadow-2xl">
      <div className="absolute inset-0 pointer-events-none">
        <img
          src={ARENA_BACKDROP_URL}
          alt="حلبة تحدي الأصدقاء"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07090F]/92 via-[#07090F]/75 to-[#07090F]/96" />
      </div>

      <div className="relative z-10 p-4 md:p-6 space-y-6">
        {/* Top Mode Selector */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
              <Users className="w-6 h-6 text-amber-400" />
              <span>ساحة تحدي الأصدقاء</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              أنشئ غرفة خاصة أونلاين وشارك الرابط مع صديقك، أو العبوا معاً على نفس الجهاز.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-black/55 border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => setSubMode('online')}
              className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                subMode === 'online'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>أونلاين (كود غرفة)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('local')}
              className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                subMode === 'local'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>نفس الجهاز (لاعلان)</span>
            </button>
          </div>
        </div>

        {/* ==================== ONLINE ROOM PVP ==================== */}
        {subMode === 'online' && (
          <div>
            {!roomState && (
              <div className="max-w-3xl mx-auto py-6 space-y-6">
                <div className="p-5 rounded-2xl bg-black/60 border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300">اسمك في الحلبة</label>
                    <span className="text-xs text-slate-400">
                      {wsConnected ? 'متصل بخادم النزالات المباشر' : 'جاري الاتصال بالخادم...'}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="اكتب اسمك..."
                    maxLength={24}
                    className="w-full px-4 py-2.5 rounded-lg bg-[#111726] border border-white/15 text-white text-sm focus:outline-2 focus:outline-amber-400"
                  />

                  {wsError && (
                    <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/40 text-red-300 text-xs font-bold">
                      {wsError}
                    </div>
                  )}

                  <div className="grid md:grid-cols-2 gap-4 pt-2">
                    {/* Create Room */}
                    <div className="p-4 rounded-xl bg-[#131928] border border-amber-400/30 space-y-3">
                      <div className="text-sm font-black text-amber-300">إنشاء غرفة تحدي جديدة</div>
                      <p className="text-xs text-slate-400">
                        احصل على كود غرفة ورابط دعوة مباشر ترسله لصديقك للبدء فوراً.
                      </p>
                      <button
                        type="button"
                        disabled={!wsConnected}
                        onClick={handleCreateRoom}
                        className="w-full py-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-sm transition-colors cursor-pointer"
                      >
                        أنشئ غرفة الآن
                      </button>
                    </div>

                    {/* Join Room */}
                    <div className="p-4 rounded-xl bg-[#131928] border border-white/15 space-y-3">
                      <div className="text-sm font-black text-white">الانضمام لغرفة صديق</div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={joinCodeInput}
                          onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          placeholder="كود الغرفة (مثال: K9M4P)"
                          maxLength={6}
                          dir="ltr"
                          className="flex-1 px-3 py-2.5 rounded-lg bg-[#0B0E16] border border-white/15 text-white font-stats text-sm tracking-widest uppercase text-center focus:outline-2 focus:outline-amber-400"
                        />
                        <button
                          type="button"
                          disabled={!wsConnected || !joinCodeInput.trim()}
                          onClick={handleJoinRoom}
                          className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          دخول
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        ستلعب بتشكيلتك النشطة الحالية المكونة من ٤ بطاقات.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* WAITING FOR FRIEND */}
            {roomState && roomState.phase === 'WAITING' && (
              <div className="max-w-xl mx-auto py-10 text-center space-y-6 bg-black/60 border border-amber-400/35 rounded-2xl p-6">
                <div className="text-xs font-bold text-amber-400">الغرفة جاهزة · في انتظار دخول صديقك</div>
                <div className="font-condensed text-5xl font-black tracking-[0.2em] text-white" dir="ltr">
                  {roomState.code}
                </div>
                <p className="text-xs text-slate-300">
                  انسخ الكود أو رابط الدعوة وأرسله لصديقك ليفتح اللعبة وينضم لنفس الغرفة مباشرة.
                </p>

                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => copyInvite('link')}
                    className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer"
                  >
                    {copiedType === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
                    <span>{copiedType === 'link' ? 'تم نسخ الرابط!' : 'نسخ رابط الدعوة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyInvite('code')}
                    className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                  >
                    {copiedType === 'code' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedType === 'code' ? 'تم نسخ الكود!' : 'نسخ الكود فقط'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* ACTIVE ONLINE MATCH */}
            {roomState && roomState.phase !== 'WAITING' && roomState.you && roomState.opponent && (
              <div className="space-y-5">
                {/* Live Scoreboard */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-black/60 border border-white/10 rounded-xl p-4">
                  <div className="text-xs text-slate-300">
                    غرفة: <strong className="font-stats text-amber-300">{roomState.code}</strong> ·{' '}
                    {roomState.opponent.connected ? 'صديقك متصل الآن' : 'صديقك غير متصل'}
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-center">
                      <div className="text-[11px] text-slate-400">{roomState.you.name} (أنت)</div>
                      <div className="font-stats text-2xl font-black text-amber-400">{roomState.you.score}</div>
                    </div>
                    <div className="font-condensed text-sm font-black text-red-500">VS</div>
                    <div className="text-center">
                      <div className="text-[11px] text-slate-400">{roomState.opponent.name}</div>
                      <div className="font-stats text-2xl font-black text-red-400">{roomState.opponent.score}</div>
                    </div>
                  </div>
                </div>

                {/* SELECTING PHASE */}
                {roomState.phase === 'SELECTING' && (
                  <div className="space-y-5">
                    <div className="p-5 rounded-2xl bg-black/75 border border-amber-400/35 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-extrabold text-amber-400">
                          {roomState.stipulation.isTagTeam ? 'مواجهة زوجي (بطاقتان)' : 'مواجهة فردية (بطاقة واحدة)'}
                        </div>
                        <h2 className="text-xl font-black text-white">{roomState.stipulation.title}</h2>
                        <div className="text-xs text-slate-300 mt-1">
                          {roomState.you.lockedIn
                            ? 'تم تثبيت اختيارك السري · بانتظار صديقك لتثبيت بطاقته...'
                            : roomState.opponent.lockedIn
                              ? 'صديقك جاهز وثبّت اختياره! اختر بطاقتك الآن.'
                              : 'اختر بطاقتك بسرية قبل أن يختار صديقك.'}
                        </div>
                      </div>

                      {!roomState.you.lockedIn && (
                        <button
                          type="button"
                          disabled={
                            selectedIds.length !== (roomState.stipulation.isTagTeam ? 2 : 1)
                          }
                          onClick={handleLockSelection}
                          className="px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-sm cursor-pointer whitespace-nowrap shrink-0"
                        >
                          تثبيت الاختيار
                        </button>
                      )}
                    </div>

                    {/* Support toolbar */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-400">بطاقات الدعم:</span>
                      {roomState.you.supports.map((sup) => {
                        const used = roomState.you!.usedSupportIds.includes(sup.id);
                        const active = selectedSupId === sup.id;
                        return (
                          <button
                            key={sup.id}
                            type="button"
                            disabled={used || roomState.you!.lockedIn}
                            onClick={() =>
                              setSelectedSupId((p) => (p === sup.id ? null : sup.id))
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 ${
                              used
                                ? 'bg-slate-900 border-white/5 text-slate-600 line-through'
                                : active
                                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                                  : 'bg-[#171D2B] border-white/15 text-slate-200 cursor-pointer'
                            }`}
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span>{sup.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Player Cards */}
                    <div className="flex flex-wrap justify-center gap-3.5">
                      {roomState.you.deck.map((card) => {
                        const used = roomState.you!.usedCardIds.includes(card.instanceId);
                        const selected =
                          selectedIds.includes(card.instanceId) ||
                          roomState.you!.lockedCardIds.includes(card.instanceId);
                        const req = roomState.stipulation.isTagTeam ? 2 : 1;
                        return (
                          <SuperCard
                            key={card.instanceId}
                            card={card}
                            size="md"
                            selected={selected}
                            disabled={used || roomState.you!.lockedIn}
                            highlightStats={roomState.stipulation.stats}
                            onClick={() => {
                              if (roomState.you!.lockedIn || used) return;
                              soundEngine.playClick();
                              setSelectedIds((prev) => {
                                if (prev.includes(card.instanceId)) {
                                  return prev.filter((id) => id !== card.instanceId);
                                }
                                if (req === 1) return [card.instanceId];
                                if (prev.length >= 2) return [prev[1], card.instanceId];
                                return [...prev, card.instanceId];
                              });
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ROUND RESULT */}
                {roomState.phase === 'ROUND_RESULT' && roomState.latestOutcome && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="p-5 rounded-2xl bg-black/80 border border-amber-400/45 space-y-5"
                  >
                    <div className="grid md:grid-cols-3 gap-5 items-center">
                      <div className="flex flex-col items-center gap-2">
                        <div className="flex gap-2">
                          {roomState.latestOutcome.yourCards.map((c) => (
                            <SuperCard
                              key={c.instanceId}
                              card={c}
                              size="sm"
                              highlightStats={roomState.latestOutcome!.stipulation.stats}
                            />
                          ))}
                        </div>
                        <div className="font-stats text-2xl font-black text-amber-400">
                          {formatStat(roomState.latestOutcome.yourTotal)}
                        </div>
                        {roomState.latestOutcome.yourFinisherProc && (
                          <div className="text-xs text-amber-300 font-bold flex items-center gap-1">
                            <Flame className="w-3.5 h-3.5" />
                            <span>{roomState.latestOutcome.yourFinisherProc.finisher}!</span>
                          </div>
                        )}
                      </div>

                      <div className="text-center space-y-3">
                        <div
                          className={`text-3xl font-black ${
                            roomState.latestOutcome.winner === 'you'
                              ? 'text-emerald-400'
                              : roomState.latestOutcome.winner === 'opponent'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {roomState.latestOutcome.winner === 'you'
                            ? 'فزت بالجولة!'
                            : roomState.latestOutcome.winner === 'opponent'
                              ? 'فاز صديقك!'
                              : 'تعادل!'}
                        </div>
                        <button
                          type="button"
                          onClick={handleNextOnlineRound}
                          className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                        >
                          {roomState.you.score >= 2 ||
                          roomState.opponent.score >= 2 ||
                          roomState.currentRoundIdx >= 2
                            ? 'النتيجة النهائية'
                            : 'الجولة التالية'}
                        </button>
                      </div>

                      <div className="flex flex-col items-center gap-2">
                        <div className="flex gap-2">
                          {roomState.latestOutcome.opponentCards.map((c) => (
                            <SuperCard
                              key={c.instanceId}
                              card={c}
                              size="sm"
                              highlightStats={roomState.latestOutcome!.stipulation.stats}
                            />
                          ))}
                        </div>
                        <div className="font-stats text-2xl font-black text-red-400">
                          {formatStat(roomState.latestOutcome.opponentTotal)}
                        </div>
                        {roomState.latestOutcome.opponentFinisherProc && (
                          <div className="text-xs text-red-300 font-bold flex items-center gap-1">
                            <Flame className="w-3.5 h-3.5" />
                            <span>{roomState.latestOutcome.opponentFinisherProc.finisher}!</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* MATCH OVER */}
                {roomState.phase === 'MATCH_OVER' && (
                  <div className="py-10 text-center space-y-5 bg-black/70 border border-white/10 rounded-2xl p-6">
                    <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
                    <h2 className="text-3xl font-black text-white">
                      {roomState.you.score >= roomState.opponent.score
                        ? 'فزت بالتحدي على صديقك!'
                        : 'تفوق صديقك في هذه المواجهة!'}
                    </h2>
                    <div className="text-sm text-slate-300">
                      مكافأتك: <strong className="text-amber-300">+{roomState.you.score >= roomState.opponent.score ? 180 : 75} رصيد</strong>{' '}
                      و <strong className="text-emerald-400">+{roomState.you.score >= roomState.opponent.score ? 2 : 1} سحبات</strong>
                    </div>
                    <div className="flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        disabled={roomState.you.rematchReady}
                        onClick={handleOnlineRematch}
                        className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-amber-300 text-slate-950 font-black text-sm cursor-pointer"
                      >
                        {roomState.you.rematchReady
                          ? 'بانتظار موافقة صديقك...'
                          : 'تحدي مرة أخرى (Rematch)'}
                      </button>
                      <button
                        type="button"
                        onClick={onGoToDraft}
                        className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm cursor-pointer"
                      >
                        اذهب للوحة السحب
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== LOCAL PASS & PLAY (2 PLAYERS) ==================== */}
        {subMode === 'local' && (
          <div className="space-y-5">
            {localPhase === 'SETUP' && (
              <div className="max-w-xl mx-auto py-8 text-center space-y-5 bg-black/60 border border-white/10 rounded-2xl p-6">
                <Smartphone className="w-12 h-12 text-amber-400 mx-auto" />
                <h2 className="text-2xl font-black text-white">تحدي لاعبين على نفس الجهاز</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  يختار اللاعب الأول بطاقته بسرية ثم تُخفى الشاشة لتمرير الجهاز للاعب الثاني بتشكيلة
                  متوازنة، وبعدها يبدأ الاصطدام المباشر!
                </p>
                <button
                  type="button"
                  onClick={startLocalMatch}
                  className="px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer inline-flex items-center gap-2"
                >
                  <Swords className="w-4 h-4" />
                  <span>ابدأ مباراة ثنائية محلية</span>
                </button>
              </div>
            )}

            {localPhase === 'P1_PICK' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-black/70 border border-amber-400/40 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-amber-400 font-bold">دور اللاعب ١ (أنت)</div>
                    <div className="text-lg font-black text-white">{localStips[localRound].title}</div>
                  </div>
                  <button
                    type="button"
                    disabled={p1Pick.length !== (localStips[localRound].isTagTeam ? 2 : 1)}
                    onClick={lockLocalP1}
                    className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    تثبيت وإخفاء الشاشة
                  </button>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  {playerDeck.map((c) => {
                    const used = p1Used.includes(c.instanceId);
                    const req = localStips[localRound].isTagTeam ? 2 : 1;
                    return (
                      <SuperCard
                        key={c.instanceId}
                        card={c}
                        size="md"
                        disabled={used}
                        selected={p1Pick.includes(c.instanceId)}
                        highlightStats={localStips[localRound].stats}
                        onClick={() => {
                          if (used) return;
                          setP1Pick((prev) =>
                            prev.includes(c.instanceId)
                              ? prev.filter((x) => x !== c.instanceId)
                              : req === 1
                                ? [c.instanceId]
                                : prev.length >= 2
                                  ? [prev[1], c.instanceId]
                                  : [...prev, c.instanceId]
                          );
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {localPhase === 'HANDOFF' && (
              <div className="max-w-lg mx-auto py-12 text-center space-y-5 bg-black/80 border border-amber-400/40 rounded-2xl p-6">
                <Shield className="w-12 h-12 text-amber-400 mx-auto" />
                <h2 className="text-2xl font-black text-white">مرّر الجهاز إلى اللاعب ٢</h2>
                <p className="text-xs text-slate-300">
                  تم حفظ اختيار اللاعب ١ بسرية. عندما يكون اللاعب ٢ جاهزاً اضغط للبدء.
                </p>
                <button
                  type="button"
                  onClick={() => setLocalPhase('P2_PICK')}
                  className="px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-sm cursor-pointer"
                >
                  أنا اللاعب ٢ — اعرض بطاقاتي
                </button>
              </div>
            )}

            {localPhase === 'P2_PICK' && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-black/70 border border-red-400/40 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-red-400 font-bold">دور اللاعب ٢ (صديقك)</div>
                    <div className="text-lg font-black text-white">{localStips[localRound].title}</div>
                  </div>
                  <button
                    type="button"
                    disabled={p2Pick.length !== (localStips[localRound].isTagTeam ? 2 : 1)}
                    onClick={lockLocalP2}
                    className="px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs cursor-pointer"
                  >
                    كشف البطاقات والاصطدام!
                  </button>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                  {friendPresetDeck.map((c) => {
                    const used = p2Used.includes(c.instanceId);
                    const req = localStips[localRound].isTagTeam ? 2 : 1;
                    return (
                      <SuperCard
                        key={c.instanceId}
                        card={c}
                        size="md"
                        disabled={used}
                        selected={p2Pick.includes(c.instanceId)}
                        highlightStats={localStips[localRound].stats}
                        onClick={() => {
                          if (used) return;
                          setP2Pick((prev) =>
                            prev.includes(c.instanceId)
                              ? prev.filter((x) => x !== c.instanceId)
                              : req === 1
                                ? [c.instanceId]
                                : prev.length >= 2
                                  ? [prev[1], c.instanceId]
                                  : [...prev, c.instanceId]
                          );
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {localPhase === 'CLASH' && localResult && (
              <div className="p-6 rounded-2xl bg-black/80 border border-amber-400/40 space-y-5">
                <div className="grid md:grid-cols-3 gap-4 items-center text-center">
                  <div className="flex flex-col items-center gap-2">
                    <div className="text-xs text-amber-300 font-bold">اللاعب ١ ({p1Score})</div>
                    <div className="flex gap-2">
                      {localResult.p1Cards.map((c) => (
                        <SuperCard key={c.instanceId} card={c} size="sm" highlightStats={localStips[localRound].stats} />
                      ))}
                    </div>
                    <div className="font-stats text-2xl font-black text-amber-400">{formatStat(localResult.p1Total)}</div>
                  </div>
                  <div className="space-y-3">
                    <div className="text-2xl font-black text-white">
                      {localResult.winner === 'p1' ? 'فوز اللاعب ١!' : localResult.winner === 'p2' ? 'فوز اللاعب ٢!' : 'تعادل!'}
                    </div>
                    <button
                      type="button"
                      onClick={nextLocalRound}
                      className="px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-sm cursor-pointer"
                    >
                      {p1Score >= 2 || p2Score >= 2 || localRound >= 2 ? 'النتيجة النهائية' : 'الجولة التالية'}
                    </button>
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    <div className="text-xs text-red-300 font-bold">اللاعب ٢ ({p2Score})</div>
                    <div className="flex gap-2">
                      {localResult.p2Cards.map((c) => (
                        <SuperCard key={c.instanceId} card={c} size="sm" highlightStats={localStips[localRound].stats} />
                      ))}
                    </div>
                    <div className="font-stats text-2xl font-black text-red-400">{formatStat(localResult.p2Total)}</div>
                  </div>
                </div>
              </div>
            )}

            {localPhase === 'DONE' && (
              <div className="max-w-md mx-auto py-8 text-center space-y-4 bg-black/75 border border-white/10 rounded-2xl p-6">
                <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
                <h2 className="text-2xl font-black text-white">
                  {p1Score >= p2Score ? 'اللاعب ١ هو بطل الحلبة!' : 'اللاعب ٢ هو بطل الحلبة!'}
                </h2>
                <button
                  type="button"
                  onClick={startLocalMatch}
                  className="px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-sm cursor-pointer"
                >
                  مباراة جديدة
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
