/**
 * L3 — GEB
 * Input: 認証済み API、本人 ID、投稿・返信・削除の操作。
 * Output: この場所／自分の置き手紙、投稿フォーム、詳細と削除確認。
 * Pos: [L2](L2.md) 置き手紙の Web・ネイティブ共通画面。
 * Effects/Dependencies: API 通信、滞在権限の定期確認、前景復帰時の再取得。送信中は再送を抑止する。
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { LETTER_LIMIT, MAX_VISIT_HOURS, letterInput, type Letter, type LetterDetail, type Place, type Visit } from '../shared/contracts';
import { ClientError, errorText, type EnishiApi } from './api';
import { Action, Card, color, EmptyState, Field, formatDateTime, Heading, Label, Loading, Notice, ui } from './ui';

const noVisit = 'スポットにチェックインすると、その場所の置き手紙を閲覧できます。';

export function LettersScreen({ api, userId }: { api: EnishiApi; userId: string }) {
  const [tab, setTab] = useState<'place' | 'mine'>('place');
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [content, setContent] = useState('');
  const [visit, setVisit] = useState<Visit | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [detail, setDetail] = useState<LetterDetail | null>(null);
  const [removing, setRemoving] = useState<Letter | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [suspended, setSuspended] = useState(false);
  const epoch = useRef(0);
  const sending = useRef(false);

  useEffect(() => {
    let alive = true;
    function foreground(active: boolean) {
      epoch.current++;
      setSuspended(!active);
      setLetters([]);
      setDetail(null);
      setVisit(null);
      setRemoving(null);
      if (active) setRefresh(value => value + 1);
    }
    const subscription = AppState.addEventListener('change', state => foreground(state === 'active'));
    const visibility = () => foreground(document.visibilityState === 'visible');
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', visibility);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    // Permission refresh only; letters/replies are loaded explicitly, not realtime.
    let checking = false;
    const permissionTimer = setInterval(async () => {
      if (checking) return;
      checking = true;
      const generation = epoch.current;
      try {
        const [active, enabled] = await Promise.all([api.activeVisit(), api.places()]);
        if (alive && generation === epoch.current) { setVisit(active); setPlaces(enabled); }
      } catch (reason) {
        if (alive && generation === epoch.current) { setVisit(null); setError(errorText(reason)); }
      } finally { checking = false; }
    }, 10000);
    return () => {
      alive = false;
      epoch.current++;
      clearInterval(timer);
      clearInterval(permissionTimer);
      subscription.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', visibility);
    };
  }, [api]);

  useEffect(() => {
    const generation = ++epoch.current;
    setLoading(true);
    setError('');
    setLetters([]);
    setDetail(null);
    if (suspended) return;
    void (async () => {
      const [active, enabled] = await Promise.all([api.activeVisit(), api.places()]);
      if (generation !== epoch.current) return;
      setVisit(active);
      setPlaces(enabled);
      const valid = active && !active.discarded && !active.checkedOutAt
        && Date.parse(active.checkedInAt) <= Date.now()
        && Date.now() <= Date.parse(active.checkedInAt) + MAX_VISIT_HOURS * 3600000
        && enabled.some(place => place.id === active.placeId);
      if (selected) {
        const result = await api.letter(selected);
        if (generation === epoch.current) setDetail(result);
      } else if (!composing) {
        const result = tab === 'mine' ? await api.myLetters() : valid ? await api.letters(active.placeId) : [];
        if (generation === epoch.current) setLetters(result);
      }
    })().catch(reason => {
      if (generation === epoch.current) setError(errorText(reason));
    }).finally(() => { if (generation === epoch.current) setLoading(false); });
    return () => { epoch.current++; };
  }, [api, tab, selected, composing, refresh, suspended]);

  const place = visit && !visit.discarded && !visit.checkedOutAt
    && Date.parse(visit.checkedInAt) <= now && now <= Date.parse(visit.checkedInAt) + MAX_VISIT_HOURS * 3600000
    ? places.find(item => item.id === visit.placeId) : undefined;
  const expired = (letter: Letter) => letter.expired || Date.parse(letter.expiresAt) <= now;
  const visibleDetail = detail && (detail.letter.userId === userId
    || (place?.id === detail.letter.placeId && !expired(detail.letter))) ? detail : null;
  const visibleLetters = tab === 'mine' ? letters : letters.filter(letter => letter.placeId === place?.id && !expired(letter));
  const canReply = visibleDetail?.canReply && !expired(visibleDetail.letter) && place?.id === visibleDetail.letter.placeId;

  function navigate(nextTab = tab, id: string | null = null, compose = false) {
    epoch.current++;
    setLetters([]);
    setDetail(null);
    setError('');
    setContent('');
    setRemoving(null);
    setTab(nextTab);
    setSelected(id);
    setComposing(compose);
  }

  async function mutate(operation: () => Promise<unknown>, done: () => void) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    const generation = epoch.current;
    try {
      await operation();
      if (generation === epoch.current) { setContent(''); done(); setRefresh(value => value + 1); }
    } catch (reason) {
      if (generation === epoch.current) {
        setError(errorText(reason));
        if (reason instanceof ClientError && ['LETTER_CHECK_IN_REQUIRED', 'LETTER_EXPIRED', 'LETTER_NOT_FOUND'].includes(reason.code)) {
          setLetters([]); setDetail(null); setVisit(null);
        }
      }
    } finally { sending.current = false; setBusy(false); setRemoving(null); }
  }

  const editor = (label: string, submit: () => void) => (
    <View style={ui.stack}>
      <Field label={label} value={content} onChangeText={setContent} multiline editable={!busy} />
      <Text style={ui.body}>{Array.from(content).length} / {LETTER_LIMIT}文字</Text>
      <Text style={ui.body}>個人情報や、日時・行き先など具体的な行動予定は書き込まないでください。置き手紙は投稿から7日間公開されます。</Text>
      <Action label={label === '返信内容' ? '返信を送信' : '投稿する'} busy={busy}
        disabled={!letterInput.safeParse({ content }).success} onPress={submit} />
    </View>
  );

  function letterCard(letter: Letter, full = false) {
    return (
      <Card key={letter.id}>
        <Text style={ui.subtitle}>{letter.nickname}</Text>
        <Text style={ui.body}>{letter.placeName} · {formatDateTime(letter.createdAt)}</Text>
        <Label success={!expired(letter)}>{expired(letter) ? '公開終了' : '公開中'}</Label>
        <Text style={styles.content}>{letter.content}</Text>
        <Text style={ui.body}>返信 {letter.replyCount}件</Text>
        {!full && <Action label="手紙と返信を読む" tone="secondary" disabled={busy} onPress={() => navigate(tab, letter.id)} />}
        {letter.userId === userId && <Action label="削除" tone="secondary" disabled={busy} onPress={() => setRemoving(letter)} />}
      </Card>
    );
  }

  return (
    <View style={ui.stack}>
      <Heading title="置き手紙" detail="同じ場所を訪れた人へ、ひとこと残してみませんか。" />
      <View style={styles.tabs}>
        <View style={ui.flex}><Action label="この場所の置き手紙" tone={tab === 'place' ? 'primary' : 'secondary'} disabled={busy} onPress={() => { navigate('place'); setRefresh(value => value + 1); }} /></View>
        <View style={ui.flex}><Action label="自分の置き手紙" tone={tab === 'mine' ? 'primary' : 'secondary'} disabled={busy} onPress={() => { navigate('mine'); setRefresh(value => value + 1); }} /></View>
      </View>
      {!!error && <Notice text={error} />}
      <Action label="再読み込み" tone="secondary" disabled={busy || loading} onPress={() => setRefresh(value => value + 1)} />
      {(selected || composing) && <Action label={composing ? 'キャンセル' : '一覧へ戻る'} tone="secondary" disabled={busy} onPress={() => navigate()} />}
      {loading || suspended ? <Loading /> : selected ? (
        visibleDetail ? <>
          {letterCard(visibleDetail.letter, true)}
          <Text style={ui.subtitle}>返信</Text>
          {visibleDetail.replies.length === 0 && <Text style={ui.body}>まだ返信はありません。</Text>}
          {visibleDetail.replies.map(reply => <Card key={reply.id}>
            <Text style={ui.subtitle}>{reply.nickname}</Text>
            <Text style={ui.body}>{formatDateTime(reply.createdAt)}</Text>
            <Text style={styles.content}>{reply.content}</Text>
          </Card>)}
          {canReply ? editor('返信内容', () => void mutate(() => api.replyLetter(selected, { content }), () => {}))
            : <Text style={ui.body}>{expired(visibleDetail.letter) ? '公開期間が終了したため返信できません。' : '返信するには、この場所にチェックインしてください。'}</Text>}
        </> : !error && <Notice text="この置き手紙を閲覧できません。チェックイン状態と公開期間を確認してください。" />
      ) : composing ? (
        place ? <Card><Text style={ui.subtitle}>{place.name}に残す</Text>
          {editor('置き手紙の本文', () => void mutate(() => api.postLetter(place.id, { content }), () => navigate('place')))}
        </Card> : <Notice text={noVisit} />
      ) : <>
        {tab === 'place' && (place ? <>
          <Text style={ui.subtitle}>{place.name}</Text>
          <Action label="置き手紙を書く" icon="pencil-outline" disabled={busy} onPress={() => navigate('place', null, true)} />
        </> : <Notice text={noVisit} />)}
        {visibleLetters.map(letter => letterCard(letter))}
        {!error && (tab === 'mine' || place) && visibleLetters.length === 0 && <EmptyState icon="email-outline" title="まだ置き手紙はありません"
          detail={tab === 'mine' ? '投稿した置き手紙と返信は、チェックアウト後もここで確認できます。' : 'この場所への最初の置き手紙を残してみましょう。'} />}
      </>}
      <Modal visible={!!removing && !suspended} transparent animationType="fade" onRequestClose={() => { if (!busy) setRemoving(null); }}>
        <View style={styles.overlay}><View style={styles.dialog}><Card>
          <Text accessibilityRole="header" style={ui.subtitle}>置き手紙を削除しますか？</Text>
          <Text style={ui.body}>返信もすべて削除されます。この操作は取り消せません。</Text>
          <Action label="削除する" busy={busy} onPress={() => removing && void mutate(() => api.deleteLetter(removing.id), () => navigate())} />
          <Action label="キャンセル" tone="secondary" disabled={busy} onPress={() => setRemoving(null)} />
        </Card></View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8 },
  content: { color: color.ink, fontSize: 16, lineHeight: 26 },
  overlay: { flex: 1, backgroundColor: '#00000066', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 420 },
});
