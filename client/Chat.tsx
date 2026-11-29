/**
 * L3 — GEB
 * Input: 開いている会話、本人 ID、履歴ページ、新着の通知、会話相手との足跡。
 * Output: 時系列の履歴、送信結果、過去ページの追加表示、ヘッダー右端から開く二人の足跡。
 * Pos: [L2](L2.md) 会話画面での取得・送信・重複排除。
 * Effects/Dependencies: API の定期取得、Supabase 利用時の購読と解除、同一送信の要求 ID の再利用。足跡はシートを開くたびに取得する。
 */
import * as Crypto from 'expo-crypto';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { datingIntentionText, MESSAGE_LIMIT, type Message, type MessageInput } from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import { supabase } from './auth';
import type { OpenChat } from './Connections';
import { FootprintsSheet } from './Footprints';
import { Action, Avatar, color, EmptyState, FadeIn, formatDateTime, Icon, Loading, Notice, ui, useReducedMotion } from './ui';

function mergeMessages(items: Message[], additional: Message[]) {
  const entries = new Map(items.map(message => [message.id, message]));
  for (const message of additional) entries.set(message.id, message);
  return Array.from(entries.values()).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function ChatScreen({
  api, chat, userId, back,
}: { api: EnishiApi; chat: OpenChat; userId: string; back: () => void }) {
  const [partnerProfile, setPartnerProfile] = useState(chat.profile);
  const [history, setHistory] = useState<Message[] | null>(null);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [reload, setReload] = useState(0);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const atBottom = useRef(true);
  const pending = useRef<MessageInput | null>(null);
  // undefined means unopened, null means the last sync saw an empty conversation.
  const lastSyncedId = useRef<string | null | undefined>(undefined);
  // 開いた時点で最新だったメッセージの時刻。これより新しいものだけを動きで表示する。
  const arrivedAfter = useRef<string | undefined>(undefined);
  const scrolledOnce = useRef(false);
  const reduce = useReducedMotion();
  const id = chat.id;
  const [footprintsOpen, setFootprintsOpen] = useState(!!chat.showFootprints);

  useEffect(() => {
    let mounted = true;
    let loading = false;
    let queued = false;
    async function refresh() {
      if (!mounted) return;
      if (loading) {
        queued = true;
        return;
      }
      loading = true;
      try {
        const [newest, conversations] = await Promise.all([api.messages(id), api.conversations()]);
        const current = conversations.find(item => item.id === id);
        if (mounted && current) setPartnerProfile(current.profile);
        const anchor = lastSyncedId.current;
        const incoming = [...newest.messages];
        let page = newest;
        while (mounted && anchor !== undefined && page.olderCursor && !page.messages.some(m => m.id === anchor)) {
          page = await api.messages(id, page.olderCursor);
          incoming.push(...page.messages);
        }
        if (!mounted) return;
        if (arrivedAfter.current === undefined) arrivedAfter.current = newest.messages.at(-1)?.createdAt ?? '';
        setHistory(previous => mergeMessages(previous ?? [], incoming));
        if (anchor === undefined) setOlderCursor(newest.olderCursor);
        lastSyncedId.current = newest.messages.at(-1)?.id ?? null;
        setError('');
      } catch (reason) {
        if (mounted) setError(errorText(reason));
      } finally {
        loading = false;
        if (queued) {
          queued = false;
          void refresh();
        }
      }
    }

    const client = supabase;
    const channel = client?.channel(`enishi-chat-${id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'enishi_messages', filter: `conversation_id=eq.${id}`,
      }, () => { void refresh(); })
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
    void refresh();
    const timer = setInterval(() => { void refresh(); }, client ? 12_000 : 1_500);
    return () => {
      mounted = false;
      clearInterval(timer);
      if (client && channel) void client.removeChannel(channel);
    };
  }, [api, id, reload]);

  async function loadOlder() {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    atBottom.current = false;
    try {
      const page = await api.messages(id, olderCursor);
      setHistory(previous => mergeMessages(previous ?? [], page.messages));
      setOlderCursor(page.olderCursor);
      setError('');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    const input = pending.current?.body === body ? pending.current : { id: Crypto.randomUUID(), body };
    pending.current = input;
    setSending(true);
    setSendError('');
    try {
      const posted = await api.send(id, input);
      atBottom.current = true;
      setHistory(previous => mergeMessages(previous ?? [], [posted]));
      setText('');
      pending.current = null;
    } catch (reason) {
      setSendError(errorText(reason));
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={styles.chat}>
      <View style={styles.chatHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="トーク一覧へ戻る" onPress={back} style={styles.back}>
          <Icon name="arrow-left" size={23} />
        </Pressable>
        <Avatar nickname={partnerProfile.nickname} placeKind={partnerProfile.frequentPlaceKind} size={38} />
        <View style={ui.flex}>
          <Text accessibilityRole="header" style={ui.subtitle}>{partnerProfile.nickname}</Text>
          {"datingIntentionLevel" in partnerProfile && <Text style={ui.body}>恋愛への積極度：{datingIntentionText(partnerProfile.datingIntentionLevel)}</Text>}
          <Text style={styles.subtitle}>二人だけのトーク</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="二人の足跡を見る"
          onPress={() => setFootprintsOpen(true)}
          style={({ pressed }) => [styles.footprints, pressed && { opacity: 0.6 }]}
        >
          <Icon name="map-marker-outline" size={16} />
          <Text style={styles.footprintsLabel}>足跡</Text>
        </Pressable>
      </View>
      <ScrollView
        ref={scroller}
        style={ui.flex}
        contentContainerStyle={styles.history}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          // 開いた直後は最下部へすぐ移り、その後の新着ではなめらかにスクロールする。
          if (atBottom.current) scroller.current?.scrollToEnd({ animated: scrolledOnce.current && !reduce });
          if (history?.length) scrolledOnce.current = true;
        }}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          atBottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 75;
        }}
        scrollEventThrottle={50}
      >
        {!!error && <Notice text={error} />}
        {!!error && <Action label="再読み込み" tone="secondary" onPress={() => setReload(value => value + 1)} />}
        {!history && !error && <Loading />}
        {history?.length === 0 && <EmptyState icon="chat-processing-outline" title="トークが始まりました" detail="相手に最初のメッセージを送ってみましょう。" />}
        {!!olderCursor && <Action label="以前のメッセージを表示" tone="secondary" busy={loadingOlder} onPress={() => { void loadOlder(); }} />}
        {history?.map(message => {
          const mine = message.senderId === userId;
          const content = <>
            <Text selectable style={[styles.bubble, mine && styles.ownBubble]}>{message.body}</Text>
            <Text style={styles.timestamp}>{formatDateTime(message.createdAt)}</Text>
          </>;
          // 新着は送った側から浮かび上がる。開いたときの履歴と過去ページは動かさない。
          const fresh = arrivedAfter.current !== undefined && message.createdAt > arrivedAfter.current;
          return fresh
            ? <FadeIn key={message.id} dx={mine ? 14 : -14} dy={10} style={[styles.message, mine && styles.ownMessage]}>{content}</FadeIn>
            : <View key={message.id} style={[styles.message, mine && styles.ownMessage]}>{content}</View>;
        })}
      </ScrollView>
      <View style={styles.composer}>
        {!!sendError && <Notice text={sendError} />}
        <View style={ui.row}>
          <TextInput
            style={styles.input}
            accessibilityLabel="メッセージ"
            placeholder="メッセージを入力"
            placeholderTextColor={color.secondary}
            value={text} onChangeText={setText}
            editable={!sending} maxLength={MESSAGE_LIMIT} multiline
          />
          <Action label="送信" icon="send-outline" busy={sending} disabled={!history || !text.trim()} onPress={() => { void send(); }} />
        </View>
      </View>
      {footprintsOpen && <FootprintsSheet api={api} id={id} partner={partnerProfile} onClose={() => setFootprintsOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  chat: {
    flex: 1, minHeight: 0, overflow: 'hidden', width: '100%', borderRadius: 21,
    borderWidth: 1, borderColor: color.line, backgroundColor: color.white,
  },
  chatHeader: {
    padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11,
    borderBottomWidth: 1, borderBottomColor: color.line,
  },
  back: { width: 36, height: 42, alignItems: 'center', justifyContent: 'center' },
  footprints: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingLeft: 9, paddingRight: 6,
    borderWidth: 1, borderColor: color.line, borderRadius: 999, backgroundColor: color.soft,
  },
  footprintsLabel: { color: color.deep, fontSize: 12, fontWeight: '700' },
  subtitle: { color: color.secondary, fontSize: 11, marginTop: 2 },
  history: { flexGrow: 1, gap: 12, padding: 14 },
  message: { alignSelf: 'flex-start', alignItems: 'flex-start', gap: 3, maxWidth: '86%' },
  ownMessage: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubble: {
    backgroundColor: color.background, borderRadius: 15, borderBottomLeftRadius: 4,
    color: color.ink, fontSize: 15, lineHeight: 23, paddingVertical: 9, paddingHorizontal: 12,
    flexShrink: 1,
  },
  ownBubble: { backgroundColor: color.soft, borderBottomLeftRadius: 15, borderBottomRightRadius: 4 },
  timestamp: { color: color.secondary, fontSize: 10, paddingHorizontal: 2 },
  composer: { borderTopWidth: 1, borderTopColor: color.line, padding: 10, gap: 8, backgroundColor: color.paper },
  input: {
    flex: 1, minWidth: 0, maxHeight: 100, minHeight: 47, paddingHorizontal: 12, paddingVertical: 11,
    borderWidth: 1, borderColor: color.line, borderRadius: 13, backgroundColor: color.white,
    color: color.ink, fontSize: 16,
  },
});
