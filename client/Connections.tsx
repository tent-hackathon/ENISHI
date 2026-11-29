/**
 * L3 — GEB
 * Input: 候補・会話・足跡 API、本人のプロフィール、会話を開くコールバック。
 * Output: 候補と会話の一覧、同意後の待機表示、縁がつながった瞬間の演出と会話への遷移。
 * Pos: [L2](L2.md) 双方の意思がそろうまでの画面遷移。
 * Effects/Dependencies: 閲覧可能な一覧を定期取得し、本人の同意・許可取り消しを API に送る。詳細と積極度はその一覧から表示し、成立時の足跡を取得する。
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CANDIDATE_ENCOUNTERS, datingIntentionText, type Candidate, type Conversation, type OwnProfile, type PublicProfile,
} from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import { MatchMoment } from './Footprints';
import {
  Action, Avatar, Card, color, EmptyState, FadeIn, formatDateTime, Heading, Icon, Label, Loading, Notice, Swap, ui,
} from './ui';

export interface OpenChat {
  id: string;
  profile: PublicProfile;
  /** Opens the notes sheet as soon as the conversation appears. */
  showFootprints?: boolean;
}

interface Moment {
  conversationId: string;
  partner: PublicProfile;
}

function useLiveList<T>(fetchData: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    let fetching = false;
    async function load() {
      if (fetching) return;
      fetching = true;
      try {
        const data = await fetchData();
        if (mounted) {
          setItems(data);
          setError('');
        }
      } catch (reason) {
        if (mounted) setError(errorText(reason));
      } finally {
        fetching = false;
      }
    }
    void load();
    const timer = setInterval(() => { void load(); }, 4_000);
    return () => { mounted = false; clearInterval(timer); };
  }, [fetchData, refreshKey]);

  return { items, error, refresh: () => setRefreshKey(value => value + 1) };
}

/**
 * 一覧を最初に表示するときだけ、項目を少しずつずらして浮かび上がらせる遅延（ミリ秒）を返す。
 * 定期取得で同じ項目が再描画されても動かさず、新しく増えた項目はすぐに浮かび上がる。
 */
function useStagger(items: unknown[] | null) {
  const first = useRef(true);
  const staggering = first.current;
  useEffect(() => { if (items) first.current = false; }, [items]);
  return (index: number) => staggering ? Math.min(index, 6) * 60 : 0;
}

export function CandidatesScreen({ api, me, openChat }: {
  api: EnishiApi; me: OwnProfile; openChat: (chat: OpenChat) => void;
}) {
  const { items, error, refresh } = useLiveList<Candidate>(api.candidates);
  const delayFor = useStagger(items);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [moment, setMoment] = useState<Moment | null>(null);
  const celebrated = useRef(new Set<string>());
  const seen = useRef<Map<string, string | null> | null>(null);

  function celebrate(conversationId: string, partner: PublicProfile) {
    if (celebrated.current.has(conversationId)) return;
    celebrated.current.add(conversationId);
    setMoment({ conversationId, partner });
  }

  // The person who agreed first sees the moment when polling finds the new conversation.
  useEffect(() => {
    if (!items) return;
    const previous = seen.current;
    seen.current = new Map(items.map(item => [item.personId, item.conversationId]));
    if (!previous) return;
    const joined = items.find(item => item.conversationId && previous.has(item.personId) && !previous.get(item.personId));
    if (joined?.conversationId) celebrate(joined.conversationId, joined.profile);
  }, [items]);

  function leaveMoment(showFootprints: boolean) {
    if (!moment) return;
    setMoment(null);
    openChat({ id: moment.conversationId, profile: moment.partner, showFootprints });
  }

  async function consent(candidate: Candidate) {
    if (pending) return;
    setPending(candidate.personId);
    setActionError('');
    try {
      const { conversationId } = await api.consent(candidate.personId);
      if (conversationId) {
        celebrate(conversationId, candidate.profile);
        return;
      }
      refresh();
    } catch (reason) {
      setActionError(errorText(reason));
    } finally {
      setPending(null);
    }
  }

  async function withdraw(candidate: Candidate) {
    if (pending) return;
    setPending(candidate.personId);
    setActionError('');
    try {
      await api.withdrawConsent(candidate.personId);
    } catch (reason) {
      setActionError(errorText(reason));
    } finally {
      refresh();
      setPending(null);
    }
  }

  return (
    <View style={ui.stack}>
      <Heading title="すれ違い" detail={`すれ違いが ${CANDIDATE_ENCOUNTERS} 回になると相手のプロフィールが表示されます。`} />
      {!!(actionError || error) && <Notice text={actionError || error} />}
      {!items && !error && <Loading />}
      {items?.length === 0 && <EmptyState icon="infinity" title="まだ候補はいません" detail="別の場所ですれ違った回数も、同じ相手なら合計されます。" />}
      {items?.map((candidate, index) => {
        const state = candidate.conversationId ? 'joined' : candidate.myConsent ? 'waiting' : 'open';
        return (
          <FadeIn key={candidate.personId} delay={delayFor(index)}>
            <Card>
              <View style={ui.row}>
                <Avatar nickname={candidate.profile.nickname} placeKind={candidate.profile.frequentPlaceKind} size={49} />
                <View style={[ui.flex, ui.compact]}>
                  <Text style={ui.subtitle}>{candidate.profile.nickname}</Text>
                  <Label>{candidate.encounterCount} 回すれ違いました</Label>
                </View>
              </View>
              {!!candidate.profile.bio && <Text style={ui.body}>{candidate.profile.bio}</Text>}
              {"datingIntentionLevel" in candidate.profile && <Text style={ui.body}>恋愛への積極度：{datingIntentionText(candidate.profile.datingIntentionLevel)}</Text>}
              {(me.oppositeGenderOnly || 'datingIntentionLevel' in candidate.profile) && <>
                <Action label={detailId === candidate.personId ? '詳細を閉じる' : 'プロフィール詳細'} tone="secondary"
                  onPress={() => setDetailId(detailId === candidate.personId ? null : candidate.personId)} />
                {detailId === candidate.personId && <View style={ui.compact}>
                  <Text style={ui.subtitle}>{candidate.profile.nickname}のプロフィール</Text>
                  <Text style={ui.body}>{candidate.profile.bio || '自己紹介は未設定です。'}</Text>
                  {'datingIntentionLevel' in candidate.profile && <Text style={ui.body}>恋愛への積極度：{datingIntentionText(candidate.profile.datingIntentionLevel)}</Text>}
                  {candidate.canWithdraw && <Text style={ui.body}>{candidate.myConsent ? '候補表示を許可しています。' : 'まだ相手には表示されていません。'}</Text>}
                </View>}
              </>}
              {/* 同意の状態が変わったら、ボタンと案内を入れ替えるように切り替える。 */}
              <Swap swapKey={state}>
                {state === 'joined' ? (
                  <View style={ui.compact}>
                    <Label success>縁がつながりました</Label>
                    <Action
                      label="トークを開く" icon="chat-outline"
                      onPress={() => openChat({ id: candidate.conversationId!, profile: candidate.profile })}
                    />
                  </View>
                ) : state === 'waiting' ? (
                  <View style={ui.compact}>
                    <Notice text="相手の同意を待っています。両方が同意するとトークできます。" success icon="infinity" pulse />
                    {candidate.canWithdraw && <Action label="許可を取り消す" tone="secondary" busy={pending === candidate.personId}
                      disabled={pending !== null} onPress={() => { void withdraw(candidate); }} />}
                  </View>
                ) : (
                  <Action label={candidate.canWithdraw ? '話してみたい' : '縁を結ぶ'} icon="infinity" busy={pending === candidate.personId}
                    disabled={pending !== null} onPress={() => { void consent(candidate); }} />
                )}
              </Swap>
            </Card>
          </FadeIn>
        );
      })}
      <Action label="更新" icon="refresh" tone="secondary" onPress={refresh} />
      {moment && (
        <MatchMoment
          key={moment.conversationId} api={api} id={moment.conversationId} me={me} partner={moment.partner}
          onOpenChat={() => leaveMoment(false)} onOpenFootprints={() => leaveMoment(true)}
        />
      )}
    </View>
  );
}

export function ConversationsScreen({ api, openChat }: { api: EnishiApi; openChat: (chat: OpenChat) => void }) {
  const { items, error, refresh } = useLiveList<Conversation>(api.conversations);
  const delayFor = useStagger(items);
  return (
    <View style={ui.stack}>
      <Heading title="トーク" detail="縁を結んだ相手とメッセージをやり取りできます。" />
      {!!error && <Notice text={error} />}
      {!items && !error && <Loading />}
      {items?.length === 0 && <EmptyState icon="chat-outline" title="トークはまだありません" detail="お互いが「縁を結ぶ」を押すと、二人だけのトークが開きます。" />}
      {!!items?.length && (
        <Card>
          {items.map((item, index) => (
            <FadeIn key={item.id} delay={delayFor(index)}>
              <Pressable
                accessibilityRole="button" accessibilityLabel={`${item.profile.nickname}とのトーク`}
                style={({ pressed }) => [styles.conversation, pressed && { opacity: 0.65 }]}
                onPress={() => openChat({ id: item.id, profile: item.profile })}
              >
                <Avatar nickname={item.profile.nickname} placeKind={item.profile.frequentPlaceKind} />
                <View style={[ui.flex, ui.compact]}>
                  <Text style={ui.subtitle}>{item.profile.nickname}</Text>
                  {"datingIntentionLevel" in item.profile && <Text style={ui.body}>恋愛への積極度：{datingIntentionText(item.profile.datingIntentionLevel)}</Text>}
                  <Text numberOfLines={1} style={ui.body}>{item.lastMessage ?? '最初のメッセージを送る'}</Text>
                </View>
                {!!item.lastMessageAt && <Text style={styles.time}>{formatDateTime(item.lastMessageAt)}</Text>}
                <Icon name="chevron-right" size={19} />
              </Pressable>
            </FadeIn>
          ))}
        </Card>
      )}
      <Action label="更新" icon="refresh" tone="secondary" onPress={refresh} />
    </View>
  );
}

const styles = StyleSheet.create({
  conversation: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 55, paddingVertical: 4 },
  time: { color: color.secondary, fontSize: 11 },
});
