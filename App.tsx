import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { ArrowRight, Check, CheckCircle2, Home, LogIn, LogOut, MessageCircle, Pencil, Swords, User, Volume2, VolumeX } from 'lucide-react';
import { CardShop } from './components/CardShop';
import { ChampionsLeaguePenalty } from './components/ChampionsLeaguePenalty';
import { CustomTeamHub } from './components/CustomTeamHub';
import { DraftBoard } from './components/DraftBoard';
import { ExhibitionArena } from './components/ExhibitionArena';
import { FriendsArena } from './components/FriendsArena';
import { GlobalChatWidget } from './components/GlobalChatWidget';
import { MineTheBank } from './components/MineTheBank';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RoadToGlory } from './components/RoadToGlory';
import { RosterAndProLab } from './components/RosterAndProLab';
import { RoyalRumble, type ServerRumbleLeaderboardPayload } from './components/RoyalRumble';
import { SuperCardMainMenu } from './components/SuperCardMainMenu';
import { TeamBattleground } from './components/TeamBattleground';
import { RTG_STAGES } from './data/rtgEvent';
import { TIER_CONFIG, TIER_ORDER } from './data/wrestlers';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import { loadCloudUserProfile, saveCloudUserProfile } from './services/cloudSync';
import { CustomTeamData, DraftTile, GlobalChatMessage, MitbRewardSlot, PlayerCard, SaveState, UclRewardSlot } from './types/game';
import { getPersistentClientId } from './utils/clientIdentity';
import {
  applyXpToCard,
  createCard,
  createDefaultRtgState,
  createDefaultRumbleState,
  generateDraftBoard,
  getCardFeedXpValue,
  getCardOverall,
  getDeckAverageTier,
  getTemplate,
  loadSaveState,
  persistSaveState,
} from './utils/gameLogic';
import { getCurrentRumbleWeekId } from './utils/rumbleLogic';
import { soundEngine } from './utils/sound';

type ActiveTab = 'home' | 'arena' | 'rumble' | 'ucl' | 'mitb' | 'rtg' | 'tbg' | 'teams' | 'friends' | 'draft' | 'roster' | 'shop';

function getInitialTeamParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const t = params.get('team');
  return t ? t.trim().toUpperCase() : null;
}

function getInitialRoomParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const r = params.get('room');
  return r ? r.trim().toUpperCase() : null;
}

function getInitialUclParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const u = params.get('ucl');
  return u ? u.trim().toUpperCase() : null;
}

export default function App() {
  const [initialTeamCode] = useState<string | null>(() => getInitialTeamParam());
  const [initialRoomCode] = useState<string | null>(() => getInitialRoomParam());
  const [initialUclCode] = useState<string | null>(() => getInitialUclParam());
  const [save, setSave] = useState<SaveState>(() => loadSaveState());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    getInitialTeamParam() ? 'teams' : getInitialUclParam() ? 'ucl' : getInitialRoomParam() ? 'friends' : 'home'
  );
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(save.playerName);
  const [avatarInput, setAvatarInput] = useState<string | undefined>(save.avatarTemplateId);
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [globalChatOpen, setGlobalChatOpen] = useState(false);
  const [globalChatMessages, setGlobalChatMessages] = useState<GlobalChatMessage[]>([]);
  const [serverLeaderboard, setServerLeaderboard] = useState<ServerRumbleLeaderboardPayload | null>(null);
  const hydratedCloudUidRef = useRef<string | null>(null);
  const globalWsRef = useRef<WebSocket | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const clientId = useMemo(() => getPersistentClientId(authUser?.uid ?? null), [authUser?.uid]);

  useEffect(() => {
    soundEngine.enabled = save.soundEnabled;
    persistSaveState(save);
    if (typeof document !== 'undefined' && save.gameTitle) {
      document.title = `${save.gameTitle} | لعبة بطاقات المصارعة`;
    }
  }, [save]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        hydratedCloudUidRef.current = null;
        return;
      }
      try {
        const cloudProfile = await loadCloudUserProfile(user.uid);
        if (cloudProfile && cloudProfile.gameState && Array.isArray(cloudProfile.gameState.roster) && cloudProfile.gameState.roster.length >= 4) {
          const cloudState = cloudProfile.gameState as Partial<SaveState>;
          setSave((prev) => {
            const cloudRoster = cloudState.roster as PlayerCard[];
            const cloudWins = cloudState.wins ?? 0;
            const cloudMatches = cloudState.matchesPlayed ?? 0;
            const shouldPreferCloud =
              cloudMatches >= prev.matchesPlayed ||
              cloudWins >= prev.wins ||
              cloudRoster.length > prev.roster.length ||
              prev.matchesPlayed === 0;
            if (!shouldPreferCloud) {
              return {
                ...prev,
                hasEnteredSetup: true,
              };
            }
            const nextName =
              (cloudState.playerName || cloudProfile.playerName || prev.playerName || user.displayName || 'بطل الحلبة')
                .trim()
                .slice(0, 24) || 'بطل الحلبة';
            setNameInput(nextName);
            setAvatarInput(cloudState.avatarTemplateId || prev.avatarTemplateId);
            return {
              ...prev,
              ...cloudState,
              playerName: nextName,
              graded: typeof cloudState.graded === 'number' ? cloudState.graded : (cloudProfile.graded ?? prev.graded ?? 0),
              rumble: cloudState.rumble ?? prev.rumble ?? createDefaultRumbleState(cloudRoster),
              hasEnteredSetup: true,
            };
          });
        } else if (user.emailVerified) {
          const current = saveRef.current;
          const fallbackName =
            current.playerName === 'بطل الحلبة' && user.displayName
              ? user.displayName.trim().slice(0, 24)
              : current.playerName;
          const initialMerged: SaveState = {
            ...current,
            playerName: fallbackName,
            hasEnteredSetup: true,
          };
          setSave(initialMerged);
          setNameInput(fallbackName);
          await saveCloudUserProfile(user.uid, initialMerged);
        }
        hydratedCloudUidRef.current = user.uid;
        setAuthNotice(null);
      } catch {
        hydratedCloudUidRef.current = user.uid;
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified) return;
    if (hydratedCloudUidRef.current !== authUser.uid) return;
    const timer = window.setTimeout(() => {
      void saveCloudUserProfile(authUser.uid, save).catch(() => {});
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [authUser, save]);

  useEffect(() => {
    let active = true;
    fetch('/api/global-chat')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.messages)) {
          setGlobalChatMessages(data.messages);
        }
      })
      .catch(() => undefined);

    fetch('/api/rumble-leaderboard')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.players)) {
          setServerLeaderboard(data as ServerRumbleLeaderboardPayload);
        }
      })
      .catch(() => undefined);

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let reconnectTimer: number | null = null;
    let ws: WebSocket | null = null;
    let closedByEffect = false;

    const connectWs = () => {
      if (closedByEffect) return;
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      globalWsRef.current = ws;

      ws.onopen = () => {
        const s = saveRef.current;
        ws?.send(
          JSON.stringify({
            type: 'player:sync',
            clientId,
            uid: authUser?.uid ?? null,
            playerName: s.playerName,
            avatarTemplateId: s.avatarTemplateId || 'roman_reigns',
            weeklyPoints: s.rumble?.weeklyPoints ?? 0,
            weeklyWins: s.rumble?.weeklyWins ?? 0,
            weeklyBestStreak: s.rumble?.weeklyBestStreak ?? 0,
          })
        );
      };

      ws.onmessage = (evt) => {
        try {
          const packet = JSON.parse(evt.data);
          if (packet.type === 'global:leaderboard' && Array.isArray(packet.players)) {
            setServerLeaderboard({
              weekId: packet.weekId,
              weekEndsAt: packet.weekEndsAt,
              players: packet.players,
              teams: Array.isArray(packet.teams) ? packet.teams : [],
            });
          } else if (packet.type === 'global:chat_history' && Array.isArray(packet.messages)) {
            setGlobalChatMessages(packet.messages);
          } else if (packet.type === 'global:chat_new' && packet.message) {
            setGlobalChatMessages((prev) =>
              prev.some((m) => m.id === packet.message.id) ? prev : [...prev, packet.message]
            );
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };
    };

    connectWs();

    return () => {
      closedByEffect = true;
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [clientId, authUser?.uid]);

  useEffect(() => {
    const ws = globalWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'player:sync',
        clientId,
        uid: authUser?.uid ?? null,
        playerName: save.playerName,
        avatarTemplateId: save.avatarTemplateId || 'roman_reigns',
        weeklyPoints: save.rumble?.weeklyPoints ?? 0,
        weeklyWins: save.rumble?.weeklyWins ?? 0,
        weeklyBestStreak: save.rumble?.weeklyBestStreak ?? 0,
      })
    );
  }, [
    clientId,
    authUser?.uid,
    save.playerName,
    save.avatarTemplateId,
    save.rumble?.weeklyPoints,
    save.rumble?.weeklyWins,
    save.rumble?.weeklyBestStreak,
  ]);

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch {
      setAuthNotice('تعذر ربط حساب Gmail الآن — يمكنك المحاولة مجدداً.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOutUser();
    } finally {
      setAuthLoading(false);
    }
  };

  const playerDeck = useMemo(
    () =>
      save.deckIds
        .map((id) => save.roster.find((c) => c.instanceId === id))
        .filter((c): c is PlayerCard => Boolean(c)),
    [save.deckIds, save.roster]
  );

  const deckTier = useMemo(() => getDeckAverageTier(playerDeck), [playerDeck]);

  const rosterAvatarOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ templateId: string; nameAr: string; imageUrl: string }> = [];
    for (const card of save.roster) {
      if (seen.has(card.templateId)) continue;
      seen.add(card.templateId);
      const tpl = getTemplate(card.templateId);
      options.push({
        templateId: card.templateId,
        nameAr: tpl.nameAr,
        imageUrl: tpl.imageUrl,
      });
    }
    return options;
  }, [save.roster]);

  const activeAvatarTemplate = useMemo(
    () => (save.avatarTemplateId ? getTemplate(save.avatarTemplateId) : null),
    [save.avatarTemplateId]
  );

  const handleMatchFinished = (
    didWin: boolean,
    creditsEarned: number,
    picksEarned: number,
    playedCardIds: string[],
    meta?: { isDraw?: boolean; hitTenBonus?: boolean; nextMilestone?: number; redChargesEarned?: number }
  ) => {
    const isDraw = Boolean(meta?.isDraw);
    const xpReward = didWin ? 50 : isDraw ? 35 : 25;
    const redEarned = meta?.redChargesEarned ?? (didWin ? 2 : 1);
    setSave((prev) => {
      const nextStreak = isDraw ? prev.streak : didWin ? prev.streak + 1 : 0;
      const nextRoster = prev.roster.map((card) =>
        playedCardIds.includes(card.instanceId) ? applyXpToCard(card, xpReward) : card
      );
      return {
        ...prev,
        roster: nextRoster,
        credits: prev.credits + creditsEarned,
        wins: prev.wins + (didWin ? 1 : 0),
        losses: prev.losses + (!didWin && !isDraw ? 1 : 0),
        matchesPlayed: prev.matchesPlayed + 1,
        streak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        draftPicks: prev.draftPicks + picksEarned,
        tbgCharges: (prev.tbgCharges ?? 0) + redEarned,
        winMilestoneStreak: meta?.nextMilestone ?? (isDraw ? prev.winMilestoneStreak : didWin ? (prev.winMilestoneStreak + 1) % 3 : 0),
      };
    });
  };

  const handlePickTile = (tileId: number): DraftTile | null => {
    const target = save.draftBoard.find((t) => t.id === tileId);
    if (!target || target.revealed || save.draftPicks <= 0) return null;

    setSave((prev) => {
      const tile = prev.draftBoard.find((t) => t.id === tileId);
      if (!tile || tile.revealed || prev.draftPicks <= 0) return prev;

      const nextPicks = prev.draftPicks - 1;
      const redEarned = tile.rewardType === 'card' || tile.rewardType === 'reset_shard' ? 2 : 1;
      let nextRoster = [...prev.roster];
      let nextOwnedSupports = [...prev.ownedSupports];
      let nextCredits = prev.credits;
      let nextXpBank = prev.xpBank;
      let nextBoardLevel = prev.draftBoardLevel;
      let nextBoard = prev.draftBoard.map((t) =>
        t.id === tileId ? { ...t, revealed: true } : t
      );

      if (tile.rewardType === 'card' && tile.card) {
        nextRoster.push(tile.card);
      } else if (tile.rewardType === 'support' && tile.supportId) {
        if (!nextOwnedSupports.includes(tile.supportId)) {
          nextOwnedSupports.push(tile.supportId);
        } else {
          nextCredits += 90;
        }
      } else if (tile.rewardType === 'credits' && tile.creditsAmount) {
        nextCredits += tile.creditsAmount;
      } else if (tile.rewardType === 'xp_pack' && tile.xpAmount) {
        nextXpBank += tile.xpAmount;
      } else if (tile.rewardType === 'reset_shard') {
        nextCredits += tile.creditsAmount ?? 120;
        const deckTierBoost = Math.max(1, TIER_ORDER.indexOf(deckTier) + 1);
        nextBoardLevel = Math.max(nextBoardLevel + 1, deckTierBoost);
        nextBoard = generateDraftBoard(nextBoardLevel);
      }

      // If all 20 tiles were revealed without hitting reset, auto-refresh board
      if (nextBoard.every((t) => t.revealed)) {
        const deckTierBoost = Math.max(1, TIER_ORDER.indexOf(deckTier) + 1);
        nextBoardLevel = Math.max(nextBoardLevel + 1, deckTierBoost);
        nextBoard = generateDraftBoard(nextBoardLevel);
      }

      return {
        ...prev,
        roster: nextRoster,
        ownedSupports: nextOwnedSupports,
        credits: nextCredits,
        xpBank: nextXpBank,
        draftPicks: nextPicks,
        draftBoard: nextBoard,
        draftBoardLevel: nextBoardLevel,
        tbgCharges: (prev.tbgCharges ?? 0) + redEarned,
      };
    });

    return { ...target, revealed: true };
  };

  const handleToggleDeckCard = (instanceId: string) => {
    setSave((prev) => {
      if (prev.deckIds.includes(instanceId)) {
        return {
          ...prev,
          deckIds: prev.deckIds.filter((id) => id !== instanceId),
        };
      }
      if (prev.deckIds.length >= 4) {
        return {
          ...prev,
          deckIds: [...prev.deckIds.slice(1), instanceId],
        };
      }
      return {
        ...prev,
        deckIds: [...prev.deckIds, instanceId],
      };
    });
  };

  const handleAutoBestDeck = () => {
    setSave((prev) => {
      const top4 = [...prev.roster]
        .sort((a, b) => getCardOverall(b) - getCardOverall(a))
        .slice(0, 4)
        .map((c) => c.instanceId);
      return { ...prev, deckIds: top4 };
    });
  };

  const handleToggleSupportSlot = (supportId: string) => {
    setSave((prev) => {
      if (prev.supportIds.includes(supportId)) {
        return {
          ...prev,
          supportIds: prev.supportIds.filter((id) => id !== supportId),
        };
      }
      if (prev.supportIds.length >= 2) {
        return {
          ...prev,
          supportIds: [prev.supportIds[1], supportId],
        };
      }
      return {
        ...prev,
        supportIds: [...prev.supportIds, supportId],
      };
    });
  };

  const handleTrainWithXpBank = (targetId: string, amount: number | 'max' = 80) => {
    setSave((prev) => {
      if (prev.xpBank < 40) return prev;
      const targetCard = prev.roster.find((c) => c.instanceId === targetId);
      if (!targetCard) return prev;
      const tierCfg = TIER_CONFIG[targetCard.tier];
      if (targetCard.level >= tierCfg.maxLevel) return prev;

      let spend = 0;
      if (amount === 'max') {
        let sim = { ...targetCard };
        let pool = prev.xpBank;
        while (sim.level < tierCfg.maxLevel && pool > 0) {
          const step = Math.min(pool, 200);
          sim = applyXpToCard(sim, step);
          spend += step;
          pool -= step;
          if (sim.level >= tierCfg.maxLevel) break;
        }
      } else {
        spend = Math.min(amount, prev.xpBank);
      }

      if (spend <= 0) return prev;
      const nextRoster = prev.roster.map((c) =>
        c.instanceId === targetId ? applyXpToCard(c, spend) : c
      );
      return {
        ...prev,
        xpBank: Math.max(0, prev.xpBank - spend),
        roster: nextRoster,
      };
    });
  };

  const handleChangeCardArtwork = (instanceId: string, customImageUrl?: string) => {
    setSave((prev) => ({
      ...prev,
      roster: prev.roster.map((c) =>
        c.instanceId === instanceId ? { ...c, customImageUrl } : c
      ),
    }));
  };

  const handleTrainWithSacrifice = (targetId: string, fodderIds: string[]) => {
    setSave((prev) => {
      const gainedXp = fodderIds.reduce((sum, id) => {
        const card = prev.roster.find((c) => c.instanceId === id);
        return sum + (card ? getCardFeedXpValue(card) : 0);
      }, 0);

      const nextRoster = prev.roster
        .filter((c) => !fodderIds.includes(c.instanceId))
        .map((c) => (c.instanceId === targetId ? applyXpToCard(c, gainedXp) : c));

      return {
        ...prev,
        roster: nextRoster,
      };
    });
  };

  const handleCombinePro = (cardIdA: string, cardIdB: string) => {
    setSave((prev) => {
      const cardA = prev.roster.find((c) => c.instanceId === cardIdA);
      const cardB = prev.roster.find((c) => c.instanceId === cardIdB);
      if (!cardA || !cardB) return prev;

      const maxLvl = TIER_CONFIG[cardA.tier].maxLevel;
      const isPerfect = cardA.level >= maxLvl && cardB.level >= maxLvl;
      const proCard = createCard(
        cardA.templateId,
        cardA.tier,
        1,
        true,
        isPerfect,
        cardA.customImageUrl || cardB.customImageUrl
      );

      const remaining = prev.roster.filter(
        (c) => c.instanceId !== cardIdA && c.instanceId !== cardIdB
      );
      const nextRoster = [proCard, ...remaining];

      const wasInDeck = prev.deckIds.includes(cardIdA) || prev.deckIds.includes(cardIdB);
      let nextDeckIds = prev.deckIds.filter((id) => id !== cardIdA && id !== cardIdB);
      if (wasInDeck) {
        nextDeckIds = [proCard.instanceId, ...nextDeckIds];
      }
      // Ensure deck keeps up to 4 cards if available
      if (nextDeckIds.length < 4) {
        const candidates = [...nextRoster]
          .filter((c) => !nextDeckIds.includes(c.instanceId))
          .sort((a, b) => getCardOverall(b) - getCardOverall(a));
        while (nextDeckIds.length < 4 && candidates.length > 0) {
          const next = candidates.shift();
          if (next) nextDeckIds.push(next.instanceId);
        }
      }

      return {
        ...prev,
        roster: nextRoster,
        deckIds: nextDeckIds.slice(0, 4),
        proCombinesCount: prev.proCombinesCount + 1,
      };
    });
  };

  const handleBuyPack = (cost: number, newCards: PlayerCard[]) => {
    setSave((prev) => {
      if (prev.credits < cost) return prev;
      return {
        ...prev,
        credits: prev.credits - cost,
        roster: [...newCards, ...prev.roster],
      };
    });
  };

  const handleBuyGradedPack = (costGraded: number, newCards: PlayerCard[]) => {
    setSave((prev) => {
      if ((prev.graded ?? 0) < costGraded) return prev;
      return {
        ...prev,
        graded: (prev.graded ?? 0) - costGraded,
        roster: [...newCards, ...prev.roster],
      };
    });
  };

  const handleRtgMatchComplete = ({
    didWin,
    isDraw = false,
    nextMilestone,
    redChargesEarned,
    pointsEarned,
    usedTitleMatchTicket,
    boostCost,
    creditsEarned,
    picksEarned,
    playedCardIds,
  }: {
    didWin: boolean;
    isDraw?: boolean;
    nextMilestone?: number;
    redChargesEarned?: number;
    pointsEarned: number;
    usedTitleMatchTicket: boolean;
    boostCost: number;
    creditsEarned: number;
    picksEarned: number;
    playedCardIds: string[];
  }): PlayerCard[] => {
    let stageIdx = save.rtg.currentStageIndex;
    let pts = save.rtg.currentPoints + pointsEarned;
    const claimed = [...save.rtg.claimedStages];
    const unlockedCards: PlayerCard[] = [];
    let completedRuns = save.rtg.completedRuns;

    while (stageIdx < RTG_STAGES.length) {
      const stage = RTG_STAGES[stageIdx];
      if (!stage || pts < stage.pointsRequired) break;
      pts -= stage.pointsRequired;
      if (!claimed.includes(stage.stageNumber)) {
        claimed.push(stage.stageNumber);
        unlockedCards.push(
          createCard(
            stage.templateId,
            stage.tier,
            stage.level,
            Boolean(stage.isPro),
            Boolean(stage.isPerfectPro)
          )
        );
      }
      stageIdx += 1;
    }

    if (claimed.length >= RTG_STAGES.length) {
      stageIdx = RTG_STAGES.length - 1;
      pts = 0;
      if (unlockedCards.length > 0 && save.rtg.claimedStages.length < RTG_STAGES.length) {
        completedRuns += 1;
      }
    }

    const nextRtg = {
      currentStageIndex: stageIdx,
      currentPoints: pts,
      claimedStages: claimed,
      completedRuns,
      titleMatches: Math.max(0, save.rtg.titleMatches - (usedTitleMatchTicket ? 1 : 0)),
      totalPointsEarned: save.rtg.totalPointsEarned + pointsEarned,
    };

    const xpReward = didWin ? 50 : isDraw ? 35 : 25;
    const redEarned = redChargesEarned ?? (didWin ? 2 : 1);
    setSave((prev) => {
      const nextStreak = isDraw ? prev.streak : didWin ? prev.streak + 1 : 0;
      const upgradedRoster = prev.roster.map((card) =>
        playedCardIds.includes(card.instanceId) ? applyXpToCard(card, xpReward) : card
      );
      return {
        ...prev,
        roster: [...unlockedCards, ...upgradedRoster],
        credits: Math.max(0, prev.credits - boostCost + creditsEarned),
        wins: prev.wins + (didWin ? 1 : 0),
        losses: prev.losses + (!didWin && !isDraw ? 1 : 0),
        matchesPlayed: prev.matchesPlayed + 1,
        streak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        draftPicks: prev.draftPicks + picksEarned,
        tbgCharges: (prev.tbgCharges ?? 0) + redEarned,
        winMilestoneStreak: nextMilestone ?? prev.winMilestoneStreak,
        rtg: nextRtg,
      };
    });

    return unlockedCards;
  };

  const handleEquipNewCardToDeck = (cardInstanceId: string) => {
    setSave((prev) => {
      if (prev.deckIds.includes(cardInstanceId)) return prev;
      if (!prev.roster.some((c) => c.instanceId === cardInstanceId)) return prev;

      if (prev.deckIds.length < 4) {
        return {
          ...prev,
          deckIds: [...prev.deckIds, cardInstanceId],
        };
      }

      const deckCards = prev.deckIds
        .map((id) => prev.roster.find((c) => c.instanceId === id))
        .filter((c): c is PlayerCard => Boolean(c));
      if (deckCards.length === 0) {
        return { ...prev, deckIds: [cardInstanceId] };
      }
      const weakest = [...deckCards].sort((a, b) => getCardOverall(a) - getCardOverall(b))[0];
      return {
        ...prev,
        deckIds: prev.deckIds.map((id) => (id === weakest.instanceId ? cardInstanceId : id)),
      };
    });
  };

  const handleRestartRtg = () => {
    setSave((prev) => ({
      ...prev,
      rtg: {
        ...createDefaultRtgState(),
        completedRuns: prev.rtg.completedRuns,
        titleMatches: prev.rtg.titleMatches,
        totalPointsEarned: prev.rtg.totalPointsEarned,
      },
    }));
  };

  const handleClaimMitbCashIn = (creditsAmount: number, titleTickets: number) => {
    setSave((prev) => {
      if (prev.matchesPlayed - prev.mitbLastClaimMatch < 3) return prev;
      return {
        ...prev,
        credits: prev.credits + creditsAmount,
        mitbLastClaimMatch: prev.matchesPlayed,
        rtg: {
          ...prev.rtg,
          titleMatches: prev.rtg.titleMatches + titleTickets,
        },
      };
    });
  };

  const handleClaimContract = (
    contractId: string,
    creditsAmount: number,
    titleTickets: number
  ) => {
    setSave((prev) => {
      if (prev.claimedContracts.includes(contractId)) return prev;
      return {
        ...prev,
        credits: prev.credits + creditsAmount,
        claimedContracts: [...prev.claimedContracts, contractId],
        rtg: {
          ...prev.rtg,
          titleMatches: prev.rtg.titleMatches + titleTickets,
        },
      };
    });
  };

  const handleClaimRepeatableWins = () => {
    setSave((prev) => {
      if (prev.wins - prev.repeatableWinsClaimedAt < 3) return prev;
      return {
        ...prev,
        credits: prev.credits + 220,
        repeatableWinsClaimedAt: prev.repeatableWinsClaimedAt + 3,
        rtg: {
          ...prev.rtg,
          titleMatches: prev.rtg.titleMatches + 2,
        },
      };
    });
  };

  const handleSellCardForCredits = (instanceId: string, sellValue: number) => {
    setSave((prev) => {
      if (prev.deckIds.includes(instanceId)) return prev;
      if (!prev.roster.some((c) => c.instanceId === instanceId)) return prev;
      return {
        ...prev,
        roster: prev.roster.filter((c) => c.instanceId !== instanceId),
        credits: prev.credits + sellValue,
      };
    });
  };

  const handleUpdateMitbSquad = (squadIds: string[]) => {
    setSave((prev) => ({
      ...prev,
      mitb: {
        ...prev.mitb,
        squadIds: squadIds.slice(0, 7),
      },
    }));
  };

  const handleMitbRunComplete = ({
    didWinBriefcase,
    isDraw = false,
    nextMilestone,
    redChargesEarned,
    coinsEarned,
    creditsEarned,
    picksEarned,
    playedCardIds,
  }: {
    didWinBriefcase: boolean;
    isDraw?: boolean;
    nextMilestone?: number;
    redChargesEarned?: number;
    coinsEarned: number;
    creditsEarned: number;
    picksEarned: number;
    playedCardIds: string[];
  }) => {
    const xpReward = didWinBriefcase ? 60 : 30;
    const redEarned = redChargesEarned ?? (didWinBriefcase ? 2 : 1);
    setSave((prev) => {
      const nextStreak = isDraw ? prev.streak : didWinBriefcase ? prev.streak + 1 : 0;
      const upgradedRoster = prev.roster.map((card) =>
        playedCardIds.includes(card.instanceId) ? applyXpToCard(card, xpReward) : card
      );
      return {
        ...prev,
        roster: upgradedRoster,
        credits: prev.credits + creditsEarned,
        wins: prev.wins + (didWinBriefcase ? 1 : 0),
        losses: prev.losses + (!didWinBriefcase && !isDraw ? 1 : 0),
        matchesPlayed: prev.matchesPlayed + 1,
        streak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        draftPicks: prev.draftPicks + picksEarned,
        tbgCharges: (prev.tbgCharges ?? 0) + redEarned,
        winMilestoneStreak: nextMilestone ?? prev.winMilestoneStreak,
        mitb: {
          ...prev.mitb,
          coins: prev.mitb.coins + coinsEarned,
          briefcasesWon: prev.mitb.briefcasesWon + (didWinBriefcase ? 1 : 0),
          runsPlayed: prev.mitb.runsPlayed + 1,
        },
      };
    });
  };

  const handleSpendRedCharge = (): boolean => {
    if (save.tbgCharges <= 0) return false;
    setSave((prev) => {
      if ((prev.tbgCharges ?? 0) <= 0) return prev;
      return {
        ...prev,
        tbgCharges: prev.tbgCharges - 1,
      };
    });
    return true;
  };

  const handleClaimTbgReward = ({
    wonBattle,
    rewardCards,
    creditsEarned,
    picksEarned,
  }: {
    wonBattle: boolean;
    rewardCards: PlayerCard[];
    creditsEarned: number;
    picksEarned: number;
  }) => {
    setSave((prev) => ({
      ...prev,
      roster: [...rewardCards, ...prev.roster],
      credits: prev.credits + creditsEarned,
      draftPicks: prev.draftPicks + picksEarned,
      wins: prev.wins + (wonBattle ? 1 : 0),
    }));
  };

  const handleSendGlobalChat = (payload: {
    text: string;
    voiceUrl?: string;
    voiceDurationSec?: number;
  }): boolean => {
    const ws = globalWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(
      JSON.stringify({
        type: 'global:chat_send',
        clientId,
        uid: authUser?.uid ?? null,
        playerName: save.playerName,
        playerAvatar: save.avatarTemplateId || 'roman_reigns',
        text: payload.text,
        voiceUrl: payload.voiceUrl,
        voiceDurationSec: payload.voiceDurationSec,
      })
    );
    return true;
  };

  const handleSyncServerRumbleScore = (params: {
    points: number;
    wins: number;
    bestStreak: number;
  }) => {
    const ws = globalWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'rumble:submit_score',
        clientId,
        uid: authUser?.uid ?? null,
        playerName: save.playerName,
        avatarTemplateId: save.avatarTemplateId || 'roman_reigns',
        points: params.points,
        wins: params.wins,
        bestStreak: params.bestStreak,
      })
    );
  };

  const handleClaimServerRumbleReward = (weekId: string) => {
    const ws = globalWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'rumble:claim_reward',
        clientId,
        weekId,
      })
    );
  };

  const handleClaimMitbRewardSlot = (slot: MitbRewardSlot, newCard: PlayerCard) => {
    setSave((prev) => {
      if (Date.now() >= slot.expiresAt) return prev;
      const currentBought = prev.mitb.purchaseCounts?.[slot.id] ?? 0;
      if (currentBought >= slot.maxPurchases) return prev;
      if (prev.mitb.coins < slot.costCoins) return prev;
      const nextCount = currentBought + 1;
      return {
        ...prev,
        roster: [newCard, ...prev.roster],
        mitb: {
          ...prev.mitb,
          coins: prev.mitb.coins - slot.costCoins,
          purchaseCounts: {
            ...(prev.mitb.purchaseCounts ?? {}),
            [slot.id]: nextCount,
          },
          claimedRewardIds:
            nextCount >= slot.maxPurchases
              ? Array.from(new Set([...prev.mitb.claimedRewardIds, slot.id]))
              : prev.mitb.claimedRewardIds,
        },
      };
    });
  };

  const handleUclMatchComplete = ({
    didWin,
    pointsEarned,
    goalsScored,
    savesMade,
  }: {
    didWin: boolean;
    pointsEarned: number;
    goalsScored: number;
    savesMade: number;
  }) => {
    setSave((prev) => ({
      ...prev,
      ucl: {
        ...prev.ucl,
        points: prev.ucl.points + pointsEarned,
        matchesWon: prev.ucl.matchesWon + (didWin ? 1 : 0),
        matchesPlayed: prev.ucl.matchesPlayed + 1,
        goalsScored: prev.ucl.goalsScored + goalsScored,
        savesMade: prev.ucl.savesMade + savesMade,
      },
    }));
  };

  const handleClaimUclRewardSlot = (slot: UclRewardSlot, newCard: PlayerCard) => {
    setSave((prev) => {
      if (!slot.isConfigured) return prev;
      const currentBought = prev.ucl.purchaseCounts?.[slot.id] ?? 0;
      if (currentBought >= slot.maxPurchases) return prev;
      if (prev.ucl.points < slot.costPoints) return prev;
      const nextCount = currentBought + 1;
      return {
        ...prev,
        roster: [newCard, ...prev.roster],
        ucl: {
          ...prev.ucl,
          points: prev.ucl.points - slot.costPoints,
          purchaseCounts: {
            ...(prev.ucl.purchaseCounts ?? {}),
            [slot.id]: nextCount,
          },
          claimedRewardIds:
            nextCount >= slot.maxPurchases
              ? Array.from(new Set([...prev.ucl.claimedRewardIds, slot.id]))
              : prev.ucl.claimedRewardIds,
        },
      };
    });
  };

  const handleUpdateRumbleSquad = (squadIds: string[]) => {
    setSave((prev) => {
      const currentRumble = prev.rumble ?? createDefaultRumbleState(prev.roster);
      return {
        ...prev,
        rumble: {
          ...currentRumble,
          squadIds: squadIds.slice(0, 12),
        },
      };
    });
  };

  const handleRumbleRunComplete = ({
    pointsEarned,
    winsEarned,
    runBestStreak,
    creditsEarned,
    gradedEarned,
    picksEarned,
  }: {
    pointsEarned: number;
    winsEarned: number;
    runBestStreak: number;
    creditsEarned: number;
    gradedEarned: number;
    picksEarned: number;
  }) => {
    const currentWeekId = getCurrentRumbleWeekId();
    setSave((prev) => {
      const prevRumble = prev.rumble ?? createDefaultRumbleState(prev.roster);
      const isSameWeek = prevRumble.lastWeekId === currentWeekId;
      const nextWeeklyPoints = (isSameWeek ? prevRumble.weeklyPoints : 0) + pointsEarned;
      const nextWeeklyWins = (isSameWeek ? prevRumble.weeklyWins : 0) + winsEarned;
      const nextWeeklyStreak = Math.max(
        isSameWeek ? prevRumble.weeklyBestStreak : 0,
        runBestStreak
      );
      return {
        ...prev,
        credits: prev.credits + creditsEarned,
        graded: (prev.graded ?? 0) + gradedEarned,
        draftPicks: prev.draftPicks + picksEarned,
        wins: prev.wins + winsEarned,
        matchesPlayed: prev.matchesPlayed + 1,
        rumble: {
          ...prevRumble,
          runsPlayed: prevRumble.runsPlayed + 1,
          wins: prevRumble.wins + winsEarned,
          bestStreak: Math.max(prevRumble.bestStreak, runBestStreak),
          weeklyPoints: nextWeeklyPoints,
          weeklyWins: nextWeeklyWins,
          weeklyBestStreak: nextWeeklyStreak,
          lastWeekId: currentWeekId,
        },
      };
    });
  };

  const handleClaimWeeklyRumbleReward = ({
    weekId,
    gradedAmount,
    creditsAmount,
    rewardCard,
  }: {
    weekId: string;
    gradedAmount: number;
    creditsAmount: number;
    rewardCard: PlayerCard;
  }) => {
    setSave((prev) => {
      const prevRumble = prev.rumble ?? createDefaultRumbleState(prev.roster);
      if (prevRumble.claimedRewardWeekIds.includes(weekId)) return prev;
      return {
        ...prev,
        roster: [rewardCard, ...prev.roster],
        graded: (prev.graded ?? 0) + gradedAmount,
        credits: prev.credits + creditsAmount,
        rumble: {
          ...prevRumble,
          claimedRewardWeekIds: [...prevRumble.claimedRewardWeekIds, weekId],
        },
      };
    });
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'home', label: 'المنيو الرئيسي' },
    { id: 'teams', label: 'التيمات' },
    { id: 'rumble', label: 'رويال رامبل' },
    { id: 'mitb', label: 'Money in the Bank' },
    { id: 'ucl', label: 'التشامبيونز ليج' },
    { id: 'tbg', label: 'تيم باتل جراوند' },
    { id: 'roster', label: 'تشكيلتي' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#0B0E14]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-[1240px] mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              soundEngine.playClick();
              setActiveTab('home');
            }}
            className="text-lg md:text-xl font-black tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {save.gameTitle || 'سوبر كارد الحلبة'}
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-xs lg:text-sm font-bold">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveTab(item.id);
                  }}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-amber-400 border-amber-400'
                      : 'text-slate-400 border-transparent hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('arena');
              }}
              className={`px-4 py-2 rounded-lg font-black text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'arena'
                  ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-300/60'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              <Swords className="w-4 h-4" />
              <span>حلبة العرض</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav className="md:hidden flex items-center gap-3 overflow-x-auto border-t border-white/10 px-3 py-2 bg-[#0E131D]">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab(item.id);
                }}
                className={`px-2 py-1 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-amber-400' : 'text-slate-400'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Workspace Summary Toolbar */}
      <div className="border-b border-white/5 bg-[#101521]">
        <div className="max-w-[1240px] mx-auto px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setNameInput(save.playerName);
                setAvatarInput(save.avatarTemplateId);
                setEditingName(true);
              }}
              className="flex items-center gap-2 text-white hover:text-amber-300 transition-colors cursor-pointer"
              title="تعديل اسمك وصورتك الشخصية"
            >
              {activeAvatarTemplate ? (
                <img
                  src={activeAvatarTemplate.imageUrl}
                  alt={activeAvatarTemplate.nameAr}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover object-top border border-amber-400/75 bg-slate-900 shrink-0"
                />
              ) : (
                <User className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <strong className="font-black">{save.playerName}</strong>
              <Pencil className="w-3 h-3 text-slate-400" />
            </button>
            <span aria-hidden="true">·</span>
            <span>
              المستوى:{' '}
              <strong className="font-condensed tracking-wide" style={{ color: TIER_CONFIG[deckTier].textHex }}>
                {TIER_CONFIG[deckTier].nameEn}
              </strong>{' '}
              ({TIER_CONFIG[deckTier].nameAr})
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الرصيد: <strong className="font-stats text-amber-300">{save.credits}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الجريدد: <strong className="font-stats text-cyan-300">{save.graded ?? 0}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              نقاط التشامبيونز: <strong className="font-stats text-sky-300">{save.ucl.points}/1000</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              كوينز الحقيبة: <strong className="font-stats text-emerald-300">{save.mitb.coins}/100</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              جارج حمراء: <strong className="font-stats text-red-400">{save.tbgCharges}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              بونص ١٠ سحبات: <strong className="font-stats text-amber-300">{save.winMilestoneStreak}/3</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              طاقة التدريب: <strong className="font-stats text-emerald-300">{save.xpBank} XP</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              البطاقات: <strong className="font-stats text-slate-200">{save.roster.length}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {authUser ? (
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-emerald-300 font-bold"
                  title={authUser.email || ''}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="max-w-[140px] truncate">{authUser.email || authUser.displayName || 'حساب Gmail محفوظ'}</span>
                </span>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleGoogleSignOut}
                  className="flex items-center gap-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تبديل الحساب</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleSignIn}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{authLoading ? 'جاري الربط...' : 'حفظ بالـ Gmail'}</span>
              </button>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setGlobalChatOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-indigo-200 font-black transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-cyan-300" />
              <span>الشات العام</span>
              <span className="font-stats px-1.5 rounded bg-black/45 text-cyan-300">
                {globalChatMessages.length}
              </span>
            </button>
            <span aria-hidden="true">·</span>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() =>
                setSave((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
              }
              className="flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {save.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{save.soundEnabled ? 'الصوت مفعل' : 'الصوت مكتوم'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1240px] w-full mx-auto px-4 md:px-6 py-5 md:py-7 space-y-5">
        {activeTab !== 'home' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#101522] px-3.5 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('home');
              }}
              className="flex items-center gap-1.5 font-black text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <Home className="w-3.5 h-3.5" />
              <span>العودة للمنيو الرئيسي</span>
            </button>

            <div className="flex flex-wrap items-center gap-3 text-slate-400 font-bold">
              {(
                [
                  { id: 'teams', label: 'التيمات' },
                  { id: 'rumble', label: 'رويال رامبل' },
                  { id: 'rtg', label: 'Road to Glory' },
                  { id: 'friends', label: 'تحدي الأصدقاء' },
                  { id: 'draft', label: `لوحة السحب (${save.draftPicks})` },
                  { id: 'shop', label: 'المتجر' },
                ] as Array<{ id: ActiveTab; label: string }>
              ).map((quick) => (
                <button
                  key={quick.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveTab(quick.id);
                  }}
                  className={`cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === quick.id ? 'text-amber-300' : 'hover:text-white'
                  }`}
                >
                  {quick.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'home' && (
          <SuperCardMainMenu
            save={save}
            playerDeck={playerDeck}
            deckTier={deckTier}
            authUserEmail={authUser?.email ?? null}
            authLoading={authLoading}
            onGoogleSignIn={handleGoogleSignIn}
            onOpenGlobalChat={() => setGlobalChatOpen(true)}
            globalChatCount={globalChatMessages.length}
            onNavigate={(tab) => setActiveTab(tab)}
            onOpenProfileModal={() => {
              setNameInput(save.playerName);
              setAvatarInput(save.avatarTemplateId);
              setEditingName(true);
            }}
            onToggleSound={() =>
              setSave((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
            }
          />
        )}

        {activeTab === 'rumble' && (
          <RoyalRumble
            rumble={save.rumble ?? createDefaultRumbleState(save.roster)}
            roster={save.roster}
            playerName={save.playerName}
            playerAvatar={save.avatarTemplateId}
            authUid={authUser?.uid ?? null}
            serverLeaderboard={serverLeaderboard}
            onSyncServerRumbleScore={handleSyncServerRumbleScore}
            onClaimServerRumbleReward={handleClaimServerRumbleReward}
            onRequestSignIn={handleGoogleSignIn}
            onGoToTeams={() => setActiveTab('teams')}
            onUpdateSquad={handleUpdateRumbleSquad}
            onRunComplete={handleRumbleRunComplete}
            onClaimWeeklyReward={handleClaimWeeklyRumbleReward}
          />
        )}

        {activeTab === 'arena' && (
          <ExhibitionArena
            playerDeck={playerDeck}
            playerSupportIds={save.supportIds}
            wins={save.wins}
            losses={save.losses}
            streak={save.streak}
            winMilestoneStreak={save.winMilestoneStreak}
            onMatchFinished={handleMatchFinished}
            onGoToDraft={() => setActiveTab('draft')}
            onGoToDeck={() => setActiveTab('roster')}
          />
        )}

        {activeTab === 'ucl' && (
          <ChampionsLeaguePenalty
            ucl={save.ucl}
            roster={save.roster}
            playerName={save.playerName}
            playerAvatar={save.avatarTemplateId}
            initialUclCode={initialUclCode}
            onMatchComplete={handleUclMatchComplete}
            onClaimRewardSlot={handleClaimUclRewardSlot}
          />
        )}

        {activeTab === 'mitb' && (
          <MineTheBank
            mitb={save.mitb}
            roster={save.roster}
            playerSupportIds={save.supportIds}
            winMilestoneStreak={save.winMilestoneStreak}
            onUpdateSquad={handleUpdateMitbSquad}
            onRunComplete={handleMitbRunComplete}
            onClaimRewardSlot={handleClaimMitbRewardSlot}
            onGoToRoster={() => setActiveTab('roster')}
          />
        )}

        {activeTab === 'rtg' && (
          <RoadToGlory
            rtg={save.rtg}
            playerDeck={playerDeck}
            playerSupportIds={save.supportIds}
            credits={save.credits}
            winMilestoneStreak={save.winMilestoneStreak}
            onRtgMatchComplete={handleRtgMatchComplete}
            onEquipNewCardToDeck={handleEquipNewCardToDeck}
            onRestartRtg={handleRestartRtg}
            onGoToDeck={() => setActiveTab('roster')}
          />
        )}

        {activeTab === 'teams' && (
          <CustomTeamHub
            save={save}
            roster={save.roster}
            initialTeamCode={initialTeamCode}
            authUid={authUser?.uid ?? null}
            onUpdateTeam={(updatedTeam) => {
              setSave((prev) => ({
                ...prev,
                customTeam: updatedTeam,
              }));
            }}
            onFeedTeamXp={(amount) => {
              setSave((prev) => ({
                ...prev,
                xpBank: Math.max(0, prev.xpBank - amount),
              }));
            }}
            onGoToBattleground={() => setActiveTab('tbg')}
            onGoBack={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'tbg' && (
          <TeamBattleground
            playerName={save.playerName}
            playerAvatar={save.avatarTemplateId}
            authUid={authUser?.uid ?? null}
            roster={save.roster}
            customTeam={save.customTeam}
            onChangePlayerName={(cleanName) =>
              setSave((prev) => ({ ...prev, playerName: cleanName }))
            }
            tbgCharges={save.tbgCharges}
            onSpendRedCharge={handleSpendRedCharge}
            onClaimBattleReward={handleClaimTbgReward}
            onGoToDraft={() => setActiveTab('draft')}
            onGoToRtg={() => setActiveTab('rtg')}
            onGoToTeams={() => setActiveTab('teams')}
          />
        )}

        {activeTab === 'friends' && (
          <FriendsArena
            playerName={save.playerName}
            playerDeck={playerDeck}
            playerSupportIds={save.supportIds}
            initialRoomCode={initialRoomCode}
            winMilestoneStreak={save.winMilestoneStreak}
            onPvpMatchFinished={(didWin, creditsEarned, picksEarned, meta) =>
              handleMatchFinished(
                didWin,
                creditsEarned,
                picksEarned,
                playerDeck.map((c) => c.instanceId),
                meta
              )
            }
            onGoToDraft={() => setActiveTab('draft')}
          />
        )}

        {activeTab === 'draft' && (
          <DraftBoard
            board={save.draftBoard}
            boardLevel={save.draftBoardLevel}
            picksRemaining={save.draftPicks}
            tbgCharges={save.tbgCharges}
            onPickTile={handlePickTile}
            onGoToArena={() => setActiveTab('arena')}
          />
        )}

        {activeTab === 'roster' && (
          <RosterAndProLab
            roster={save.roster}
            deckIds={save.deckIds}
            supportIds={save.supportIds}
            ownedSupports={save.ownedSupports}
            xpBank={save.xpBank}
            onToggleDeckCard={handleToggleDeckCard}
            onAutoBestDeck={handleAutoBestDeck}
            onToggleSupportSlot={handleToggleSupportSlot}
            onTrainWithXpBank={handleTrainWithXpBank}
            onTrainWithSacrifice={handleTrainWithSacrifice}
            onCombinePro={handleCombinePro}
            onChangeCardArtwork={handleChangeCardArtwork}
          />
        )}

        {activeTab === 'shop' && (
          <CardShop
            save={save}
            onBuyPack={handleBuyPack}
            onBuyGradedPack={handleBuyGradedPack}
            onClaimMitbCashIn={handleClaimMitbCashIn}
            onClaimContract={handleClaimContract}
            onClaimRepeatableWins={handleClaimRepeatableWins}
            onSellCardForCredits={handleSellCardForCredits}
          />
        )}
      </main>
      {(editingName || save.hasEnteredSetup === false) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              soundEngine.playBell();
              const cleanPlayer = nameInput.trim().slice(0, 24) || 'بطل الحلبة';
              setSave((prev) => ({
                ...prev,
                playerName: cleanPlayer,
                avatarTemplateId: avatarInput,
                hasEnteredSetup: true,
              }));
              setEditingName(false);
            }}
            className="w-full max-w-lg rounded-2xl bg-[#121723] border border-amber-400/45 p-6 shadow-2xl space-y-5 my-auto"
          >
            <div>
              <div className="text-xs font-black text-amber-400">مرحباً بك في الحلبة!</div>
              <h2 className="text-xl font-black text-white mt-0.5">
                اسمك الشخصي، صورتك، وحفظ الحساب بالـ Gmail
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                اربط حساب Gmail الخاص بك لحفظ بطاقاتك واسمك وتقدمك دائماً بدون إعادة من البداية أبداً عند العودة.
              </p>
            </div>

            <div className="rounded-xl border border-cyan-400/35 bg-[#0C1524] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              {authUser ? (
                <div className="flex items-center gap-2 text-xs text-emerald-300 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>تم حفظ التقدم على حساب: {authUser.email || authUser.displayName}</span>
                </div>
              ) : (
                <>
                  <div className="text-xs text-cyan-200 font-bold">
                    ربط Gmail لحفظ البيانات والاسم والتشكيلة سحابياً
                  </div>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={handleGoogleSignIn}
                    className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{authLoading ? 'جاري الربط...' : 'تسجيل الدخول بـ Gmail'}</span>
                  </button>
                </>
              )}
              {authNotice && (
                <div className="w-full text-[11px] text-amber-300 font-bold">{authNotice}</div>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  اسمك في اللعبة (يظهر للجميع في كل الأوضاع)
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={24}
                  placeholder="مثال: بطل الحلبة"
                  className="w-full bg-[#0B0E14] border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-slate-300">
                    صورة الملف الشخصي (من مصارعي تشكيلتك)
                  </label>
                  <button
                    type="button"
                    onClick={() => setAvatarInput(undefined)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer ${
                      !avatarInput
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/15 bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    بدون صورة
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
                  {rosterAvatarOptions.map((opt) => {
                    const selected = avatarInput === opt.templateId;
                    return (
                      <button
                        key={opt.templateId}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setAvatarInput(opt.templateId);
                        }}
                        className={`relative rounded-xl border p-2 flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer ${
                          selected
                            ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/50'
                            : 'border-white/10 bg-[#0B0E14] hover:border-white/30'
                        }`}
                      >
                        <img
                          src={opt.imageUrl}
                          alt={opt.nameAr}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover object-top border border-white/20 bg-slate-900"
                        />
                        <span className="text-[11px] font-bold text-white line-clamp-1">
                          {opt.nameAr}
                        </span>
                        {selected && (
                          <span className="absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {save.hasEnteredSetup !== false && (
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-bold text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              )}
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
              >
                حفظ والدخول للعبة
              </button>
            </div>
          </form>
        </div>
      )}

      <GlobalChatWidget
        open={globalChatOpen}
        onClose={() => setGlobalChatOpen(false)}
        playerName={save.playerName}
        playerAvatar={save.avatarTemplateId}
        authUid={authUser?.uid ?? null}
        messages={globalChatMessages}
        onSendMessage={handleSendGlobalChat}
      />

      <OfflineIndicator />
    </div>
  );
}
