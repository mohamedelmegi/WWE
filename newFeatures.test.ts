import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MITB_REWARD_SLOTS } from '../data/mitbEvent';
import { UCL_REWARD_SLOTS } from '../data/uclEvent';
import {
  TIER_CONFIG,
  TIER_ORDER,
  WRESTLER_ARTWORK_VARIANTS,
  WRESTLER_TEMPLATES,
  getWrestlerArtworkOptions,
} from '../data/wrestlers';
import {
  createCard,
  createInitialSaveState,
  generateDraftBoard,
  generateMitbOpponents,
  generateRtgOpponent,
  getCardFeedXpValue,
  getCardOverall,
} from './gameLogic';
import {
  calculateRumbleBoutPoints,
  formatRumbleCountdown,
  formatRumbleRankRewardShort,
  getCurrentRumbleWeekId,
  getEffectiveRumbleStats,
  getNextMondayResetTimestamp,
  getRumbleOppStaminaAfterWin,
  getRumbleStaminaAfterBout,
  getWeeklyRumbleRewardTier,
  rankRumbleLeaderboard,
  RUMBLE_SQUAD_SIZE,
} from './rumbleLogic';

test('HOARD (S13) and IMMORTAL (S14) tiers exist at top of TIER_ORDER with strictly increasing power', () => {
  assert.ok(TIER_ORDER.includes('hoard'));
  assert.ok(TIER_ORDER.includes('immortal'));
  assert.equal(TIER_ORDER[TIER_ORDER.length - 2], 'hoard');
  assert.equal(TIER_ORDER[TIER_ORDER.length - 1], 'immortal');
  assert.equal(TIER_CONFIG.hoard.seasonTag, 'S13');
  assert.equal(TIER_CONFIG.immortal.seasonTag, 'S14');

  const rrCard = createCard('roman_reigns', 'royalrumble26', 10);
  const hoardCard = createCard('roman_reigns', 'hoard', 10);
  const immortalCard = createCard('roman_reigns', 'immortal', 10);
  assert.ok(getCardOverall(hoardCard) > getCardOverall(rrCard));
  assert.ok(getCardOverall(immortalCard) > getCardOverall(hoardCard));
});

test('MITB John Cena 3rd slot and UCL Alexa Bliss slot + Cryo portrait/stats are properly configured', () => {
  assert.equal(MITB_REWARD_SLOTS.length, 3);
  const cena = MITB_REWARD_SLOTS.find((s) => s.id === 'mitb_john_cena');
  assert.ok(cena);
  assert.equal(cena.tier, 'hoard');
  assert.equal(cena.costCoins, 150);
  assert.equal(cena.maxPurchases, 3);
  assert.equal(cena.isConfigured, true);

  const ucl1 = UCL_REWARD_SLOTS.find((s) => s.id === 'ucl_slot_1');
  assert.ok(ucl1);
  assert.equal(ucl1.isConfigured, true);
  assert.equal(ucl1.templateId, 'alexa_bliss');
  assert.equal(ucl1.tier, 'hoard');
  assert.equal(ucl1.costPoints, 1000);

  const alexaTpl = WRESTLER_TEMPLATES.find((w) => w.id === 'alexa_bliss');
  assert.ok(alexaTpl);
  assert.equal(alexaTpl.finisher, 'ABIGAIL DDT');
  assert.ok(alexaTpl.baseStats.pow >= 150 && alexaTpl.baseStats.cha >= 160);
  assert.ok(alexaTpl.imageUrl.includes('alexa_bliss_cryo'));
  const rel = alexaTpl.imageUrl.replace(/^\//, '');
  const existsInRootOrPublic =
    fs.existsSync(path.join(process.cwd(), rel)) ||
    fs.existsSync(path.join(process.cwd(), 'public', rel));
  assert.equal(existsInRootOrPublic, true);
});

test('Boosted XP and Graded currency defaults are applied in createInitialSaveState', () => {
  const initial = createInitialSaveState();
  assert.ok(initial.xpBank >= 900);
  assert.equal(initial.graded, 0);
  assert.ok(initial.rumble);
  assert.equal(initial.rumble.squadIds.length, RUMBLE_SQUAD_SIZE);

  const sampleBrawler = createCard('ethan_page', 'brawler', 0);
  assert.ok(getCardFeedXpValue(sampleBrawler) >= 85);
});

test('Royal Rumble stamina decay, +3 streak bonus, Monday countdown, and Top-5 + consolation rewards behave accurately', () => {
  assert.equal(RUMBLE_SQUAD_SIZE, 12);
  assert.equal(getRumbleStaminaAfterBout(100, true), 84);
  assert.equal(getRumbleStaminaAfterBout(100, false), 76);

  const card = createCard('roman_reigns', 'behemoth', 5);
  const fullStats = getEffectiveRumbleStats(card, 100);
  const tiredStats = getEffectiveRumbleStats(card, 20);
  assert.ok(fullStats.pow > tiredStats.pow);

  const bout1 = calculateRumbleBoutPoints({ boutNumber: 1, didWin: true, consecutiveWins: 1 });
  assert.equal(bout1.streakBonus, 0);
  const bout2 = calculateRumbleBoutPoints({ boutNumber: 2, didWin: true, consecutiveWins: 2 });
  assert.equal(bout2.streakBonus, 3);
  assert.equal(bout2.totalPoints, bout2.basePoints + 3);

  const mondayMorning = new Date(Date.UTC(2026, 11, 14, 12, 0, 0));
  const weekId = getCurrentRumbleWeekId(mondayMorning);
  assert.match(weekId, /^\d{4}-W\d{2}$/);
  const nextMondayTs = getNextMondayResetTimestamp(mondayMorning);
  assert.equal(new Date(nextMondayTs).getUTCDay(), 1);
  assert.ok(nextMondayTs > mondayMorning.getTime());
  assert.match(formatRumbleCountdown(nextMondayTs - mondayMorning.getTime()), /\d+ي|\d+س/);

  const ranked = rankRumbleLeaderboard([
    { weekId, uid: 'u_zero', playerName: 'Zero', avatarTemplateId: 'roman_reigns', points: 0, wins: 5, bestStreak: 4, rewardClaimed: false },
    { weekId, uid: 'u_low', playerName: 'Low', avatarTemplateId: 'cm_punk', points: 12, wins: 1, bestStreak: 1, rewardClaimed: false },
    { weekId, uid: 'u_top', playerName: 'Top', avatarTemplateId: 'cody_rhodes', points: 45, wins: 4, bestStreak: 3, rewardClaimed: false },
  ]);
  assert.deepEqual(ranked.map((r) => r.uid), ['u_top', 'u_low', 'u_zero']);

  assert.equal(getWeeklyRumbleRewardTier(1, 45, false)?.gradedAmount, 200);
  assert.equal(getWeeklyRumbleRewardTier(2, 20, false)?.gradedAmount, 150);
  assert.equal(getWeeklyRumbleRewardTier(3, 10, false)?.gradedAmount, 100);
  assert.equal(getWeeklyRumbleRewardTier(4, 10, false)?.gradedAmount, 35);
  assert.equal(getWeeklyRumbleRewardTier(5, 10, false)?.gradedAmount, 20);
  const rank6 = getWeeklyRumbleRewardTier(6, 10, false);
  assert.ok(rank6);
  assert.equal(rank6.gradedAmount, 0);
  assert.equal(rank6.bonusCredits, 120);
  assert.equal(getWeeklyRumbleRewardTier(1, 0, false), null);
  assert.equal(getWeeklyRumbleRewardTier(1, 45, true), null);
});

test('Teams activity/ranks, TBG 5-card locks, Global Chat persistence, and no-progress-reset guardrails are in place', () => {
  const storeRaw = JSON.parse(fs.readFileSync(path.join(process.cwd(), '.tbg-store.json'), 'utf8'));
  const arabTeam = storeRaw.teams?.find((t: { id: string }) => t.id === 'TM-ARAB1');
  assert.ok(arabTeam);
  assert.deepEqual(arabTeam.members, []);

  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes('tbg:toggle_co_leader'));
  assert.ok(serverSrc.includes('tbg:start_battle'));
  assert.ok(serverSrc.includes('يجب أن تكون منضماً لفريق أولاً'));
  assert.ok(serverSrc.includes('dealRandomFiveTbgCards'));
  assert.ok(serverSrc.includes('usedCardIds'));
  assert.ok(serverSrc.includes('attackedTargetKeys'));
  assert.ok(serverSrc.includes('/api/global-chat/voice'));
  assert.ok(serverSrc.includes('/api/rumble-leaderboard'));
  assert.ok(serverSrc.includes('getTeamActivityStatus'));

  const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(appSrc.includes('handleResetProgress'), false);
  assert.equal(appSrc.includes('إعادة البدء'), false);
  assert.ok(appSrc.includes('GlobalChatWidget'));
  assert.ok(appSrc.includes('handleChangeCardArtwork'));
});

test('Oba Femi & Bronson Reed templates, portrait swapping, high Draft XP drops, MITB John Cena belt portrait, and Rumble/Team updates', () => {
  const oba = WRESTLER_TEMPLATES.find((w) => w.id === 'oba_femi');
  const bronson = WRESTLER_TEMPLATES.find((w) => w.id === 'bronson_reed');
  assert.ok(oba && oba.finisher === 'FALL FROM GRACE');
  assert.ok(bronson && bronson.finisher === 'TSUNAMI');
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/wrestlers/oba_femi_hoard.jpg')));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/wrestlers/bronson_reed_hoard.jpg')));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/wrestlers/cody_rhodes_hoard.jpg')));
  assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/wrestlers/john_cena_hoard.jpg')));

  assert.ok(WRESTLER_ARTWORK_VARIANTS.john_cena.length >= 2);
  const codyOpts = getWrestlerArtworkOptions('cody_rhodes');
  assert.ok(codyOpts.some((o) => o.imageUrl.includes('cody_rhodes_hoard')));

  const cardWithArt = createCard('alexa_bliss', 'hoard', 5, false, false, '/assets/wrestlers/alexa_bliss_cryo.jpg');
  assert.equal(cardWithArt.customImageUrl, '/assets/wrestlers/alexa_bliss_cryo.jpg');

  const cenaMitb = MITB_REWARD_SLOTS.find((s) => s.id === 'mitb_john_cena');
  assert.equal(cenaMitb?.customImageUrl, '/assets/wrestlers/john_cena_hoard.jpg');

  let foundHighXp = false;
  for (let i = 0; i < 6; i++) {
    const board = generateDraftBoard(2);
    const xpTiles = board.filter((t) => t.rewardType === 'xp_pack');
    if (xpTiles.length > 0) {
      assert.ok(xpTiles.every((t) => (t.xpAmount ?? 0) >= 1500));
      foundHighXp = true;
      break;
    }
  }
  assert.equal(foundHighXp, true);

  assert.equal(getRumbleOppStaminaAfterWin(100), 78);
  assert.ok(formatRumbleRankRewardShort(1, 50).includes('200'));
  assert.ok(formatRumbleRankRewardShort(6, 20).includes('120'));

  const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes('oba_femi'));
  assert.ok(serverSrc.includes('bronson_reed'));
  assert.ok(serverSrc.includes('voiceUrl'));
  assert.ok(serverSrc.includes('rosterPreview'));
});

test('RTG opponents are generated strictly from stage target tier and preceding tiers according to match difficulty', () => {
  const dummyDeck = [
    createCard('roman_reigns', 'hoard', 10),
    createCard('cody_rhodes', 'hoard', 10),
    createCard('seth_rollins', 'royalrumble26', 10),
    createCard('jey_uso', 'royalrumble26', 10),
  ];

  // Stage 12: CM Punk (royalrumble26)
  // +1 match: strictly below royalrumble26
  const rtgPlus1 = generateRtgOpponent(dummyDeck, 1, 11);
  assert.equal(rtgPlus1.cards.length, 4);
  for (const c of rtgPlus1.cards) {
    const cardIdx = TIER_ORDER.indexOf(c.tier);
    const stageIdx = TIER_ORDER.indexOf('royalrumble26');
    assert.ok(cardIdx < stageIdx, `Card tier ${c.tier} must be strictly below royalrumble26`);
  }

  // +3 match: from tier before or two tiers below (wrestlemania or halloffame)
  const rtgPlus3 = generateRtgOpponent(dummyDeck, 3, 11);
  assert.equal(rtgPlus3.cards.length, 4);
  for (const c of rtgPlus3.cards) {
    assert.ok(
      c.tier === 'halloffame' || c.tier === 'wrestlemania',
      `+3 opponent card tier should be halloffame or wrestlemania, got ${c.tier}`
    );
  }

  // +5 match: mix of target stage tier (royalrumble26) and preceding tier (halloffame)
  const rtgPlus5 = generateRtgOpponent(dummyDeck, 5, 11);
  assert.equal(rtgPlus5.cards.length, 4);
  const tiersPlus5 = rtgPlus5.cards.map((c) => c.tier);
  assert.ok(tiersPlus5.includes('royalrumble26') || tiersPlus5.includes('halloffame'));
  assert.ok(tiersPlus5.every((t) => t === 'royalrumble26' || t === 'halloffame'));

  // Stage 13: Bronson Reed (hoard)
  const rtgStage13 = generateRtgOpponent(dummyDeck, 5, 12);
  const stage13Tiers = rtgStage13.cards.map((c) => c.tier);
  assert.ok(stage13Tiers.every((t) => t === 'hoard' || t === 'royalrumble26'));
});

test('MITB opponents do not exceed player maximum squad tier and hard mode is fairly balanced', () => {
  const midTierSquad = [
    createCard('randy_orton', 'biomech', 5),
    createCard('cody_rhodes', 'biomech', 4),
    createCard('eddie_guerrero', 'biomech', 6),
    createCard('bron_breakker', 'biomech', 5),
    createCard('jey_uso', 'swarm', 8),
    createCard('seth_rollins', 'swarm', 7),
  ];

  const mitbNormal = generateMitbOpponents(midTierSquad, 'normal');
  assert.equal(mitbNormal.cards.length, 6);
  for (const c of mitbNormal.cards) {
    const oppTierIdx = TIER_ORDER.indexOf(c.tier);
    const maxSquadIdx = TIER_ORDER.indexOf('biomech');
    assert.ok(oppTierIdx <= maxSquadIdx, `Opponent tier ${c.tier} must not exceed biomech`);
  }

  const mitbHard = generateMitbOpponents(midTierSquad, 'hard');
  assert.equal(mitbHard.cards.length, 6);
  for (const c of mitbHard.cards) {
    const oppTierIdx = TIER_ORDER.indexOf(c.tier);
    const maxSquadIdx = TIER_ORDER.indexOf('biomech');
    assert.ok(oppTierIdx <= maxSquadIdx, `Hard mode opponent tier ${c.tier} must not exceed biomech`);
  }

  // Ensure apex card overall is balanced and does not create an impossible wall
  const squadAvg = midTierSquad.reduce((acc, c) => acc + getCardOverall(c), 0) / midTierSquad.length;
  const maxOppOverall = Math.max(...mitbHard.cards.map((c) => getCardOverall(c)));
  assert.ok(maxOppOverall <= squadAvg * 1.08, `Apex overall ${maxOppOverall} should be close to player avg ${squadAvg}`);
});

