/**
 * L3 — GEB
 * Input: 新規・既存プロフィールと複数端末での編集内容。
 * Output: プロフィール更新時に送信する設定の回帰テスト。
 * Pos: [L2](L2.md) 保存済みのマッチング設定とフォームの整合性を検証する。
 * Effects/Dependencies: node:test とフォーム変換関数を使用する。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profileFormValues, profileUpdate } from './profile-form';

test('saving text from a stale form preserves newer matching preferences and uses the returned values on the next edit', () => {
  const opened = profileFormValues({
    nickname: 'はる', bio: '', gender: 'female', oppositeGenderOnly: true, femaleLedMatching: false, datingIntentionLevel: 1,
  });
  const onServer = { ...opened, femaleLedMatching: true, datingIntentionLevel: 3 };
  const update = profileUpdate(opened, { ...opened, nickname: 'はるか' });
  assert.deepEqual(update, { nickname: 'はるか', bio: '' });

  const saved = profileFormValues({ ...onServer, ...update });
  assert.equal(saved.femaleLedMatching, true);
  assert.equal(saved.datingIntentionLevel, 3);
  assert.deepEqual(profileUpdate(saved, { ...saved, femaleLedMatching: false }), {
    nickname: 'はるか', bio: '', femaleLedMatching: false,
  });
});

test('new profiles can explicitly set matching preferences, and legacy profiles keep the defaults', () => {
  const blank = profileFormValues(null);
  const textOnly = { nickname: 'あおい', bio: '' };
  assert.deepEqual(profileUpdate(blank, profileFormValues(textOnly)), textOnly);
  const choices = { ...textOnly, gender: 'female', oppositeGenderOnly: true, femaleLedMatching: false, datingIntentionLevel: 3 } as const;
  assert.deepEqual(profileUpdate(blank, profileFormValues(choices)), choices);
});

test('the visible intention can be cleared and hiding it leaves the stored value untouched', () => {
  const saved = profileFormValues({ nickname: 'あおい', bio: '', gender: 'female', oppositeGenderOnly: true, datingIntentionLevel: 2 });
  assert.deepEqual(profileUpdate(saved, { ...saved, datingIntentionLevel: null }), {
    nickname: 'あおい', bio: '', datingIntentionLevel: null,
  });
  assert.deepEqual(profileUpdate(saved, { ...saved, gender: null, oppositeGenderOnly: false, datingIntentionLevel: 4 }), {
    nickname: 'あおい', bio: '', gender: null, oppositeGenderOnly: false,
  });
});
