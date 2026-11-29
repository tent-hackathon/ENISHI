/**
 * L3 — GEB
 * Input: 本人の保存済みプロフィールと編集中の値。
 * Output: 入力欄の初期値、変更したマッチング設定を含むプロフィール更新要求。
 * Pos: [L2](L2.md) プロフィール編集時の入力と API への差分。
 * Effects/Dependencies: 共有型を使用する。通信・永続化は行わない。
 */
import type { Profile } from '../shared/contracts';

export function profileFormValues(profile: Profile | null) {
  return {
    nickname: profile?.nickname ?? '',
    bio: profile?.bio ?? '',
    gender: profile?.gender ?? null,
    oppositeGenderOnly: profile?.oppositeGenderOnly ?? false,
    femaleLedMatching: profile?.femaleLedMatching ?? true,
    datingIntentionLevel: profile?.datingIntentionLevel ?? null,
  };
}

export type ProfileForm = ReturnType<typeof profileFormValues>;

export function profileUpdate(saved: ProfileForm, draft: ProfileForm): Profile {
  const update: Profile = { nickname: draft.nickname, bio: draft.bio };
  if (draft.gender !== saved.gender) update.gender = draft.gender;
  if (draft.oppositeGenderOnly !== saved.oppositeGenderOnly) update.oppositeGenderOnly = draft.oppositeGenderOnly;
  if (draft.femaleLedMatching !== saved.femaleLedMatching) update.femaleLedMatching = draft.femaleLedMatching;
  if (draft.oppositeGenderOnly && draft.datingIntentionLevel !== saved.datingIntentionLevel) {
    update.datingIntentionLevel = draft.datingIntentionLevel;
  }
  return update;
}
