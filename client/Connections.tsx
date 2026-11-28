/**
 * L3 — GEB
 * Input: 候補・会話・足跡 API、本人のプロフィール、会話を開くコールバック。
 * Output: 候補と会話の一覧、同意後の待機表示、縁がつながった瞬間の演出と会話への遷移。
 * Pos: [L2](L2.md) 双方の意思がそろうまでの画面遷移。
 * Effects/Dependencies: 一覧を定期取得し、本人の同意を API に送る。会話ができた候補の足跡を演出画面で取得する。
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CANDIDATE_ENCOUNTERS, type Candidate, type Conversation, type Profile,
} from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import { MatchMoment } from './Footprints';
import { Action, Avatar, Card, color, EmptyState, formatDateTime, Heading, Icon, Label, Loading, Notice, ui } from './ui';

export interface OpenChat {
  id: string;
  profile: Profile;
  /** Opens the notes sheet as soon as the conversation appears. */
  showFootprints?: boolean;
}

interface Moment {
  conversationId: string;
  partner: Profile;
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

export function CandidatesScreen({ api, me, openChat }: {
  api: EnishiApi; me: Profile; openChat: (chat: OpenChat) => void;
}) {
  const { items, error, refresh } = useLiveList<Candidate>(api.candidates);
  const [pending, setPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [agreed, setAgreed] = useState<Record<string, true>>({});
  const [moment, setMoment] = useState<Moment | null>(null);
  const celebrated = useRef(new Set<string>());
  const seen = useRef<Map<string, string | null> | null>(null);

  function celebrate(conversationId: string, partner: Profile) {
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
      setAgreed(previous => ({ ...previous, [candidate.personId]: true }));
      refresh();
    } catch (reason) {
      setActionError(errorText(reason));
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={ui.stack}>
      <Heading title="すれ違い" detail={`すれ違うたびに、相手が許可した情報が少しずつ公開されます。${CANDIDATE_ENCOUNTERS} 回で縁を結べます。`} />
      {!!(actionError || error) && <Notice text={actionError || error} />}
      {!items && !error && <Loading />}
      {items?.length === 0 && <EmptyState icon="infinity" title="まだ候補はいません" detail="別の場所ですれ違った回数も、同じ相手なら合計されます。" />}
      {items?.map(candidate => (
        <Card key={candidate.personId}>
          <View style={ui.row}>
            <Avatar nickname={candidate.profile.nickname} size={49} />
            <View style={[ui.flex, ui.compact]}>
              <Text style={ui.subtitle}>{candidate.profile.nickname}</Text>
              <Label>{candidate.encounterCount} 回すれ違いました</Label>
            </View>
          </View>
          {!!candidate.profile.bio && <Text style={ui.body}>{candidate.profile.bio}</Text>}
          <Text style={ui.body}>{[1, 2, 3].map(stage => stage <= candidate.stage ? '●' : '○').join(' ─ ')}　{candidate.stage} / 3</Text>
          {candidate.remainingEncounters > 0 && <Label>次の公開段階まであと {candidate.remainingEncounters} 回（相手の公開設定によります）</Label>}
          {candidate.habits && <View style={ui.compact}>
            <Text style={ui.body}>よく使う場所：{candidate.habits.categories.map(kind => ({ culture: '文化・学習', dining: '飲食', gate: '出入口' })[kind] ?? kind).join('・') || '集計中'}</Text>
            <Text style={ui.body}>大まかな時間帯：{candidate.habits.periods.join('・') || '集計中'}</Text>
          </View>}
          {candidate.details && <View style={ui.compact}>
            <Label>直近30日間の利用傾向（日本時間）</Label>
            <Text style={ui.body}>スポット：{candidate.details.spots.map(spot => `${spot.name}（${spot.count}回）`).join('・') || '集計中'}</Text>
            <Text style={ui.body}>時間帯：{candidate.details.timeRanges.join('・') || '集計中'}</Text>
            <Text style={ui.body}>曜日：{candidate.details.weekdays.map(day => '日月火水木金土'[day]).join('・') || '集計中'}</Text>
          </View>}
          {candidate.conversationId ? (
            <View style={ui.compact}>
              <Label success>縁がつながりました</Label>
              <Action
                label="トークを開く" icon="chat-outline"
                onPress={() => openChat({ id: candidate.conversationId!, profile: candidate.profile })}
              />
            </View>
          ) : !candidate.canMatch ? (
            <Label>縁を結べるまであと {CANDIDATE_ENCOUNTERS - candidate.encounterCount} 回</Label>
          ) : candidate.myConsent || agreed[candidate.personId] ? (
            <Notice text="相手の同意を待っています。両方が同意するとトークできます。" success />
          ) : (
            <Action label="縁を結ぶ" icon="infinity" busy={pending === candidate.personId}
              disabled={pending !== null} onPress={() => { void consent(candidate); }} />
          )}
        </Card>
      ))}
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
  return (
    <View style={ui.stack}>
      <Heading title="トーク" detail="縁を結んだ相手とメッセージをやり取りできます。" />
      {!!error && <Notice text={error} />}
      {!items && !error && <Loading />}
      {items?.length === 0 && <EmptyState icon="chat-outline" title="トークはまだありません" detail="お互いが「縁を結ぶ」を押すと、二人だけのトークが開きます。" />}
      {!!items?.length && (
        <Card>
          {items.map(item => (
            <Pressable
              key={item.id} accessibilityRole="button" accessibilityLabel={`${item.profile.nickname}とのトーク`}
              style={({ pressed }) => [styles.conversation, pressed && { opacity: 0.65 }]}
              onPress={() => openChat({ id: item.id, profile: item.profile })}
            >
              <Avatar nickname={item.profile.nickname} />
              <View style={[ui.flex, ui.compact]}>
                <Text style={ui.subtitle}>{item.profile.nickname}</Text>
                <Text numberOfLines={1} style={ui.body}>{item.lastMessage ?? '最初のメッセージを送る'}</Text>
              </View>
              {!!item.lastMessageAt && <Text style={styles.time}>{formatDateTime(item.lastMessageAt)}</Text>}
              <Icon name="chevron-right" size={19} />
            </Pressable>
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
