import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, { properties: Record<string, unknown>; required?: string[] }>;
  firestore: Record<string, unknown>;
};

test('firestore.rules includes default deny, verified email checks, and immutable chat protections', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;\s*\}/);
  assert.match(rulesText, /function isEmailVerified\(\)/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /match \/messages\/\{messageId\}[\s\S]*allow update:\s*if false;[\s\S]*allow delete:\s*if false;/);
});

test('firestore.rules enforces strict owner-only /users/{uid} and blocks deletes/lists', () => {
  assert.match(rulesText, /match \/users\/\{uid\}[\s\S]*allow get:\s*if isValidId\(uid\) && isOwner\(uid\);/);
  assert.match(rulesText, /match \/users\/\{uid\}[\s\S]*allow list:\s*if false;/);
  assert.match(rulesText, /match \/users\/\{uid\}[\s\S]*allow delete:\s*if false;/);
  assert.match(rulesText, /incoming\(\)\.uid == existing\(\)\.uid/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
});

test('firestore.rules enforces validation blueprints on every create and update (Anti-Update-Gap & Dirty Dozen)', () => {
  for (const helper of [
    'isValidUserProfile',
    'isValidTeamRecord',
    'isValidTeamMember',
    'isValidTeamMessage',
    'isValidRumbleEntry',
  ]) {
    assert.ok(rulesText.includes(`function ${helper}(`), `Missing ${helper}`);
  }
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
});

test('firestore.rules guards teams, members, and rumble weekly leaderboard against Dirty Dozen attacks', () => {
  // No email PII stored in public blueprints
  for (const entityKey of ['UserProfile', 'TeamRecord', 'TeamMemberRecord', 'TeamMessageRecord', 'RumbleLeaderboardEntry']) {
    const entity = blueprint.entities[entityKey];
    assert.ok(entity, `Missing entity ${entityKey}`);
    assert.equal('email' in entity.properties, false, `${entityKey} must not store PII email`);
  }

  // Team creation locks ownerId & leaderId to request.auth.uid
  assert.match(rulesText, /incoming\(\)\.ownerId == request\.auth\.uid/);
  assert.match(rulesText, /incoming\(\)\.leaderId == request\.auth\.uid/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);

  // Rumble rewardClaimed is one-way false -> true and cannot be forged on create
  assert.match(rulesText, /incoming\(\)\.rewardClaimed == false/);
  assert.match(rulesText, /existing\(\)\.rewardClaimed == false &&[\s\S]*incoming\(\)\.rewardClaimed == true/);

  // Bounded list rules (no blanket allow list: if isSignedIn();)
  assert.equal(/allow list:\s*if\s*isSignedIn\(\)\s*;/.test(rulesText), false);
});

test('firebase-blueprint.json matches all protected Firestore match paths', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/users/{uid}'));
  assert.ok(paths.includes('/teams/{teamId}'));
  assert.ok(paths.includes('/teams/{teamId}/members/{memberId}'));
  assert.ok(paths.includes('/teams/{teamId}/messages/{messageId}'));
  assert.ok(paths.includes('/rumbleWeeklyLeaderboard/{weekId}/entries/{uid}'));
});
