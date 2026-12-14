import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { SaveState } from '../types/game';

export interface CloudUserProfile {
  uid: string;
  playerName: string;
  avatarTemplateId: string;
  credits: number;
  graded: number;
  wins: number;
  gameState: Partial<SaveState>;
}

export interface CloudTeamRecord {
  teamId: string;
  name: string;
  motto: string;
  emblemTemplateId: string;
  ownerId: string;
  leaderId: string;
  maxSize: number;
  level: number;
  tier: string;
  powerOvr: number;
  memberCount: number;
  status: 'LOBBY' | 'QUEUED' | 'IN_BATTLE';
}

export interface CloudTeamMember {
  teamId: string;
  memberId: string;
  uid: string;
  name: string;
  avatarTemplateId: string;
  role: 'leader' | 'co_leader' | 'member';
}

export interface CloudTeamMessage {
  id: string;
  teamId: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind: 'chat' | 'system';
  createdAtMs: number;
}

export interface CloudRumbleEntry {
  weekId: string;
  uid: string;
  playerName: string;
  avatarTemplateId: string;
  points: number;
  wins: number;
  bestStreak: number;
  rewardClaimed: boolean;
}

function isVerifiedUser(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        result[k] = stripUndefined(v);
      }
    }
    return result as T;
  }
  return value;
}

export async function loadCloudUserProfile(uid: string): Promise<CloudUserProfile | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return null;
    return snap.data() as CloudUserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudUserProfile(uid: string, save: SaveState): Promise<void> {
  if (!isVerifiedUser() || auth.currentUser?.uid !== uid) return;
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const cleanSave = stripUndefined(save);
  const playerName = (cleanSave.playerName || 'بطل الحلبة').trim().slice(0, 32) || 'بطل الحلبة';
  const avatarTemplateId = (cleanSave.avatarTemplateId || 'roman_reigns').slice(0, 64);
  const credits = Math.min(100000000, Math.max(0, Math.round(cleanSave.credits || 0)));
  const graded = Math.min(10000000, Math.max(0, Math.round(cleanSave.graded || 0)));
  const wins = Math.min(10000000, Math.max(0, Math.round(cleanSave.wins || 0)));

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        playerName,
        avatarTemplateId,
        credits,
        graded,
        wins,
        gameState: cleanSave,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        playerName,
        avatarTemplateId,
        credits,
        graded,
        wins,
        gameState: cleanSave,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchTeamsFromCloud(): Promise<CloudTeamRecord[]> {
  if (!auth.currentUser) return [];
  const path = 'teams';
  try {
    const q = query(collection(db, 'teams'), where('maxSize', '<=', 10), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudTeamRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncTeamToCloud(params: {
  teamId: string;
  name: string;
  motto: string;
  emblemTemplateId: string;
  level: number;
  tier: string;
  powerOvr: number;
  memberCount: number;
  status: 'LOBBY' | 'QUEUED' | 'IN_BATTLE';
  leaderName: string;
  leaderAvatar: string;
}): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const uid = sanitizeId(auth.currentUser.uid);
  const safeTeamId = sanitizeId(params.teamId, 'TM_CLOUD');
  const teamRef = doc(db, 'teams', safeTeamId);
  const memberRef = doc(db, 'teams', safeTeamId, 'members', uid);
  const path = `teams/${safeTeamId}`;

  try {
    const existing = await getDoc(teamRef);
    const name = params.name.trim().slice(0, 40) || 'فريق الحلبة';
    const motto = params.motto.trim().slice(0, 80);
    const emblemTemplateId = params.emblemTemplateId.slice(0, 64) || 'roman_reigns';
    const level = Math.min(20, Math.max(1, Math.round(params.level || 1)));
    const tier = (params.tier || 'brawler').slice(0, 32);
    const powerOvr = Math.min(1000000000, Math.max(0, Math.round(params.powerOvr || 0)));

    if (!existing.exists()) {
      const batch = writeBatch(db);
      batch.set(teamRef, {
        teamId: safeTeamId,
        name,
        motto,
        emblemTemplateId,
        ownerId: uid,
        leaderId: uid,
        maxSize: 10,
        level,
        tier,
        powerOvr,
        memberCount: 1,
        status: params.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(memberRef, {
        teamId: safeTeamId,
        memberId: uid,
        uid,
        name: params.leaderName.trim().slice(0, 32) || 'بطل الحلبة',
        avatarTemplateId: (params.leaderAvatar || 'roman_reigns').slice(0, 64),
        role: 'leader',
        joinedAt: serverTimestamp(),
      });
      await batch.commit();
    } else if (existing.data().leaderId === uid) {
      await updateDoc(teamRef, {
        name,
        motto,
        emblemTemplateId,
        level,
        tier,
        powerOvr,
        memberCount: Math.min(10, Math.max(0, Math.round(params.memberCount || 1))),
        status: params.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function joinTeamInCloud(params: {
  teamId: string;
  playerName: string;
  avatarTemplateId: string;
}): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const uid = sanitizeId(auth.currentUser.uid);
  const safeTeamId = sanitizeId(params.teamId);
  const teamRef = doc(db, 'teams', safeTeamId);
  const memberRef = doc(db, 'teams', safeTeamId, 'members', uid);
  const path = `teams/${safeTeamId}/members/${uid}`;

  try {
    const [teamSnap, memberSnap] = await Promise.all([getDoc(teamRef), getDoc(memberRef)]);
    if (!teamSnap.exists() || memberSnap.exists()) return;

    const currentCount = Number(teamSnap.data().memberCount ?? 0);
    const nextCount = Math.min(10, currentCount + 1);
    const playerName = params.playerName.trim().slice(0, 32) || 'بطل الحلبة';
    const avatarTemplateId = (params.avatarTemplateId || 'roman_reigns').slice(0, 64);

    const msgId = sanitizeId(`join_${uid}_${Date.now()}`);
    const msgRef = doc(db, 'teams', safeTeamId, 'messages', msgId);

    const batch = writeBatch(db);
    batch.set(memberRef, {
      teamId: safeTeamId,
      memberId: uid,
      uid,
      name: playerName,
      avatarTemplateId,
      role: 'member',
      joinedAt: serverTimestamp(),
    });
    batch.update(teamRef, {
      memberCount: nextCount,
      updatedAt: serverTimestamp(),
    });
    batch.set(msgRef, {
      teamId: safeTeamId,
      senderUid: uid,
      senderName: playerName,
      senderAvatar: avatarTemplateId,
      text: `انضم ${playerName} إلى الفريق!`.slice(0, 240),
      kind: 'system',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function leaveTeamInCloud(teamId: string): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const uid = sanitizeId(auth.currentUser.uid);
  const safeTeamId = sanitizeId(teamId);
  const teamRef = doc(db, 'teams', safeTeamId);
  const memberRef = doc(db, 'teams', safeTeamId, 'members', uid);
  const path = `teams/${safeTeamId}/members/${uid}`;

  try {
    const [teamSnap, memberSnap] = await Promise.all([getDoc(teamRef), getDoc(memberRef)]);
    if (!memberSnap.exists()) return;
    await deleteDoc(memberRef);
    if (teamSnap.exists()) {
      const currentCount = Number(teamSnap.data().memberCount ?? 1);
      await updateDoc(teamRef, {
        memberCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function assignCoLeaderInCloud(
  teamId: string,
  targetUid: string,
  makeCoLeader: boolean
): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const safeTeamId = sanitizeId(teamId);
  const safeTarget = sanitizeId(targetUid);
  const path = `teams/${safeTeamId}/members/${safeTarget}`;
  try {
    await updateDoc(doc(db, 'teams', safeTeamId, 'members', safeTarget), {
      role: makeCoLeader ? 'co_leader' : 'member',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function transferTeamLeaderInCloud(teamId: string, newLeaderUid: string): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const currentUid = sanitizeId(auth.currentUser.uid);
  const safeTeamId = sanitizeId(teamId);
  const safeNewLeader = sanitizeId(newLeaderUid);
  const path = `teams/${safeTeamId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'teams', safeTeamId), {
      leaderId: safeNewLeader,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'teams', safeTeamId, 'members', safeNewLeader), { role: 'leader' });
    batch.update(doc(db, 'teams', safeTeamId, 'members', currentUid), { role: 'co_leader' });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendTeamMessageInCloud(params: {
  teamId: string;
  senderName: string;
  senderAvatar: string;
  text: string;
  kind?: 'chat' | 'system';
}): Promise<void> {
  if (!isVerifiedUser() || !auth.currentUser) return;
  const uid = sanitizeId(auth.currentUser.uid);
  const safeTeamId = sanitizeId(params.teamId);
  const msgId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `teams/${safeTeamId}/messages/${msgId}`;
  const cleanText = params.text.trim().slice(0, 240);
  if (!cleanText) return;

  try {
    await setDoc(doc(db, 'teams', safeTeamId, 'messages', msgId), {
      teamId: safeTeamId,
      senderUid: uid,
      senderName: params.senderName.trim().slice(0, 32) || 'بطل الحلبة',
      senderAvatar: (params.senderAvatar || 'roman_reigns').slice(0, 64),
      text: cleanText,
      kind: params.kind ?? 'chat',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchTeamMessagesFromCloud(teamId: string): Promise<CloudTeamMessage[]> {
  if (!auth.currentUser) return [];
  const safeTeamId = sanitizeId(teamId);
  const path = `teams/${safeTeamId}/messages`;
  try {
    const q = query(
      collection(db, 'teams', safeTeamId, 'messages'),
      where('teamId', '==', safeTeamId),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        teamId: String(data.teamId),
        senderUid: String(data.senderUid),
        senderName: String(data.senderName),
        senderAvatar: String(data.senderAvatar),
        text: String(data.text),
        kind: data.kind === 'system' ? 'system' : 'chat',
        createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchWeeklyLeaderboard(weekId: string): Promise<CloudRumbleEntry[]> {
  if (!auth.currentUser) return [];
  const safeWeekId = sanitizeId(weekId);
  const path = `rumbleWeeklyLeaderboard/${safeWeekId}/entries`;
  try {
    const q = query(
      collection(db, 'rumbleWeeklyLeaderboard', safeWeekId, 'entries'),
      where('weekId', '==', safeWeekId),
      where('points', '>=', 0),
      orderBy('points', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudRumbleEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitWeeklyRumbleScore(params: {
  weekId: string;
  uid: string;
  playerName: string;
  avatarTemplateId: string;
  points: number;
  wins: number;
  bestStreak: number;
}): Promise<void> {
  if (!isVerifiedUser() || auth.currentUser?.uid !== params.uid) return;
  const safeWeekId = sanitizeId(params.weekId);
  const safeUid = sanitizeId(params.uid);
  const path = `rumbleWeeklyLeaderboard/${safeWeekId}/entries/${safeUid}`;
  const ref = doc(db, 'rumbleWeeklyLeaderboard', safeWeekId, 'entries', safeUid);

  const playerName = params.playerName.trim().slice(0, 32) || 'بطل الحلبة';
  const avatarTemplateId = (params.avatarTemplateId || 'roman_reigns').slice(0, 64);
  const points = Math.min(1000000, Math.max(0, Math.round(params.points)));
  const wins = Math.min(100000, Math.max(0, Math.round(params.wins)));
  const bestStreak = Math.min(10000, Math.max(0, Math.round(params.bestStreak)));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        weekId: safeWeekId,
        uid: safeUid,
        playerName,
        avatarTemplateId,
        points,
        wins,
        bestStreak,
        rewardClaimed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = snap.data() as CloudRumbleEntry;
      await updateDoc(ref, {
        playerName,
        avatarTemplateId,
        points: Math.max(prev.points || 0, points),
        wins: Math.max(prev.wins || 0, wins),
        bestStreak: Math.max(prev.bestStreak || 0, bestStreak),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markWeeklyRewardClaimedInCloud(
  weekId: string,
  uid: string
): Promise<void> {
  if (!isVerifiedUser() || auth.currentUser?.uid !== uid) return;
  const safeWeekId = sanitizeId(weekId);
  const safeUid = sanitizeId(uid);
  const path = `rumbleWeeklyLeaderboard/${safeWeekId}/entries/${safeUid}`;
  const ref = doc(db, 'rumbleWeeklyLeaderboard', safeWeekId, 'entries', safeUid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().rewardClaimed === true) return;
    await updateDoc(ref, {
      rewardClaimed: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
