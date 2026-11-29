/**
 * L3 — GEB
 * Input: 認証済み API、本人 ID、投稿・返信・削除の操作。
 * Output: この場所／自分の置き手紙、投稿フォーム、詳細と削除確認。
 * Pos: [L2](L2.md) 置き手紙の Web・ネイティブ共通画面。AR 表示（検討中の試作）は LetterLens から開く。
 * Effects/Dependencies: API 通信、滞在権限の定期確認、前景復帰時の再取得。送信中は再送を抑止する。
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { LETTER_LIMIT, MAX_VISIT_HOURS, letterInput, type Letter, type LetterDetail, type Place, type Visit } from '../shared/contracts';
import { ClientError, errorText, type EnishiApi } from './api';
import LetterLens from './LetterLens';
import { Action, Card, color, EmptyState, Field, formatDateTime, Heading, Label, Loading, Notice, ui } from './ui';

const noVisit = 'スポットにチェックインすると、その場所の置き手紙を閲覧できます。';

export function LettersScreen({ api, userId }: { api: EnishiApi; userId: string }) {
  const [tab, setTab] = useState<'place' | 'mine'>('place');
  const [selected, setSelected] = useState<string | null>(null);
  const [draftPlace, setDraftPlace] = useState<Place | null>(null);
  const [content, setContent] = useState('');
  const [access, setAccess] = useState<{ visit: Visit; place: Place } | null>();
  const [accessError, setAccessError] = useState('');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [detail, setDetail] = useState<LetterDetail | null>(null);
  const [removing, setRemoving] = useState<Letter | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [lens, setLens] = useState(false);
  const [suspended, setSuspended] = useState(AppState.currentState !== 'active');
  const epoch = useRef(0);
  const sending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    function foreground(active: boolean) {
      epoch.current++;
      setSuspended(!active);
      setLetters([]);
      setDetail(null);
      setAccess(undefined);
      setRemoving(null);
      if (active) { setNow(Date.now()); setRefresh(value => value + 1); }
    }
    const subscription = AppState.addEventListener('change', state => foreground(state === 'active'));
    return () => {
      mounted.current = false;
      epoch.current++;
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (suspended) return;
    let current = true;
    let checking = false;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    async function checkAccess() {
      if (checking) return;
      checking = true;
      try {
        const [visit, enabled] = await Promise.all([api.activeVisit(), api.places()]);
        if (!current) return;
        const place = visit && !visit.discarded && !visit.checkedOutAt && enabled.find(item => item.id === visit.placeId);
        setAccess(visit && place ? { visit, place } : null);
        setAccessError('');
      } catch (reason) {
        if (current) { setAccess(null); setAccessError(errorText(reason)); }
      } finally { checking = false; }
    }
    void checkAccess();
    const permissionTimer = setInterval(checkAccess, 10000);
    return () => {
      current = false;
      clearInterval(timer);
      clearInterval(permissionTimer);
    };
  }, [api, refresh, suspended]);

  const start = access ? Date.parse(access.visit.checkedInAt) : NaN;
  const place = start <= now && now <= start + MAX_VISIT_HOURS * 3600000 ? access?.place : undefined;
  const placeId = place?.id;

  useEffect(() => {
    const generation = ++epoch.current;
    setLoading(true);
    setError('');
    setLetters([]);
    setDetail(null);
    if (suspended) return;
    void (async () => {
      if (selected) {
        const result = await api.letter(selected);
        if (generation === epoch.current) setDetail(result);
      } else if (!draftPlace) {
        const result = tab === 'mine' ? await api.myLetters() : placeId ? await api.letters(placeId) : [];
        if (generation === epoch.current) setLetters(result);
      }
    })().catch(reason => {
      if (generation === epoch.current) setError(errorText(reason));
    }).finally(() => { if (generation === epoch.current) setLoading(false); });
    return () => { epoch.current++; };
  }, [api, tab, selected, draftPlace, placeId, refresh, suspended]);

  const expired = (letter: Letter) => letter.expired || Date.parse(letter.expiresAt) <= now;
  const visibleDetail = detail && (detail.letter.userId === userId
    || (place?.id === detail.letter.placeId && !expired(detail.letter))) ? detail : null;
  const visibleLetters = tab === 'mine' ? letters : letters.filter(letter => letter.placeId === place?.id && !expired(letter));
  const canReply = visibleDetail?.canReply && !expired(visibleDetail.letter) && place?.id === visibleDetail.letter.placeId;

  function navigate(nextTab = tab, id: string | null = null, composeAt: Place | null = null) {
    epoch.current++;
    setLetters([]);
    setDetail(null);
    setError('');
    setContent('');
    setRemoving(null);
    setTab(nextTab);
    setSelected(id);
    setDraftPlace(composeAt);
  }

  async function mutate(operation: () => Promise<unknown>, done: () => void) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      await operation();
      if (mounted.current) { setContent(''); done(); setRefresh(value => value + 1); }
    } catch (reason) {
      if (mounted.current) {
        setError(errorText(reason));
        if (reason instanceof ClientError && ['LETTER_CHECK_IN_REQUIRED', 'LETTER_EXPIRED', 'LETTER_NOT_FOUND'].includes(reason.code)) {
          setLetters([]); setDetail(null);
          if (reason.code === 'LETTER_CHECK_IN_REQUIRED') setAccess(null);
        }
      }
    } finally {
      sending.current = false;
      if (mounted.current) { setBusy(false); setRemoving(null); }
    }
  }

  const editor = (label: string, submit: () => void) => (
    <View style={ui.stack}>
      <Field label={label} value={content} onChangeText={setContent} multiline editable={!busy} />
      <Text style={ui.body}>{Array.from(content).length} / {LETTER_LIMIT}文字</Text>
      <Text style={ui.body}>個人情報や、日時・行き先など具体的な行動予定は書き込まないでください。置き手紙は投稿から7日間公開されます。</Text>
      {label === '置き手紙の本文' && <Text style={ui.body}>
        同じ場所ですれ違い、縁を結んだ相手には、公開期間中の手紙が「二人の足跡」にも表示されます。二人とも書いた回は、AIが双方の原文を読み、共通点があれば一言添えます。削除した手紙は足跡から消えます。
      </Text>}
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
      {!!accessError && <Notice text={accessError} />}
      <Action label="再読み込み" tone="secondary" disabled={busy || loading} onPress={() => setRefresh(value => value + 1)} />
      {(selected || draftPlace) && <Action label={draftPlace ? 'キャンセル' : '一覧へ戻る'} tone="secondary" disabled={busy} onPress={() => navigate()} />}
      {loading || suspended || (access === undefined && tab === 'place') ? <Loading /> : selected ? (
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
      ) : draftPlace ? (
        draftPlace.id === placeId ? <Card><Text style={ui.subtitle}>{draftPlace.name}に残す</Text>
          {editor('置き手紙の本文', () => void mutate(() => api.postLetter(draftPlace.id, { content }), () => navigate('place')))}
        </Card> : <Notice text={`この下書きを投稿するには、${draftPlace.name}にチェックインしてください。`} />
      ) : <>
        {tab === 'place' && (place ? <>
          <Text style={ui.subtitle}>{place.name}</Text>
          <Action label="置き手紙を書く" icon="pencil-outline" disabled={busy} onPress={() => navigate('place', null, place)} />
          <Action label="AR で見る（試作）" icon="camera-outline" tone="secondary" disabled={busy} onPress={() => setLens(true)} />
          {lens && <LetterLens letters={visibleLetters} placeName={place.name}
            onPost={(content, arSlot) => api.postLetter(place.id, { content, arSlot })}
            onOpen={id => { setLens(false); navigate('place', id); }}
            onClose={() => { setLens(false); setRefresh(value => value + 1); }} />}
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
