/**
 * L3 — GEB
 * Input: 認証済み API、本人 ID。
 * Output: 置き手紙の入口。チェックイン中の場所と手紙の数を示し、AR を開く。読む・書いて結ぶ・返信・削除は AR の中で行う。
 * Pos: [L2](L2.md) 置き手紙の画面（AR だけ）。AR の表示は LetterLens。
 * Effects/Dependencies: API 通信、滞在権限の定期確認、前景復帰時の再取得。
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { MAX_VISIT_HOURS, type Letter, type Place, type Visit } from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import LetterLens from './LetterLens';
import { Action, Card, color, Heading, Loading, Notice, ui } from './ui';

const noVisit = 'スポットにチェックインすると、その場所の置き手紙を AR で探せます。';

export function LettersScreen({ api, userId }: { api: EnishiApi; userId: string }) {
  const [access, setAccess] = useState<{ visit: Visit; place: Place } | null>();
  const [accessError, setAccessError] = useState('');
  const [letters, setLetters] = useState<Letter[]>([]);
  const [lettersFor, setLettersFor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [lens, setLens] = useState(false);
  const [suspended, setSuspended] = useState(AppState.currentState !== 'active');
  const epoch = useRef(0);

  useEffect(() => {
    function foreground(active: boolean) {
      epoch.current++;
      setSuspended(!active);
      setLetters([]);
      setLettersFor(null);
      setAccess(undefined);
      if (active) { setNow(Date.now()); setRefresh(value => value + 1); }
    }
    const subscription = AppState.addEventListener('change', state => foreground(state === 'active'));
    return () => {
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

  // Letters are fetched again after changes in AR; the old list stays until the new one arrives,
  // so the threads in AR do not empty out for a moment.
  useEffect(() => {
    const generation = ++epoch.current;
    setError('');
    if (suspended || !placeId) {
      setLetters([]);
      setLettersFor(null);
      return;
    }
    void api.letters(placeId).then(result => {
      if (generation !== epoch.current) return;
      setLetters(result);
      setLettersFor(placeId);
    }).catch(reason => {
      if (generation === epoch.current) setError(errorText(reason));
    });
    return () => { epoch.current++; };
  }, [api, placeId, refresh, suspended]);

  const expired = (letter: Letter) => letter.expired || Date.parse(letter.expiresAt) <= now;
  const visibleLetters = letters.filter(letter => letter.placeId === placeId && !expired(letter));
  const loading = suspended || access === undefined || (!!placeId && lettersFor !== placeId && !error);
  const reload = () => setRefresh(value => value + 1);

  return (
    <View style={ui.stack}>
      <Heading title="置き手紙" detail="チェックインした場所でカメラをかざすと、頭上の赤い糸に結ばれた置き手紙が見つかります。" />
      {!!error && <Notice text={error} />}
      {!!accessError && <Notice text={accessError} />}
      {loading ? <Loading /> : place ? (
        <Card>
          <Text style={ui.subtitle}>{place.name}</Text>
          <Text style={ui.body}>
            {visibleLetters.length ? `${visibleLetters.length}通の置き手紙が結ばれています。` : 'まだ置き手紙はありません。最初の一通を結んでみましょう。'}
          </Text>
          <Action label="AR で置き手紙を開く" icon="camera-outline" onPress={() => setLens(true)} />
          <Text style={styles.note}>読む・書いて結ぶ・返信・自分の手紙の削除は、AR の中で行います。</Text>
        </Card>
      ) : <Notice text={noVisit} />}
      {lens && place && <LetterLens letters={visibleLetters} placeName={place.name} userId={userId}
        onPost={(content, arSlot) => api.postLetter(place.id, { content, arSlot })}
        loadDetail={id => api.letter(id)}
        onReply={(id, content) => api.replyLetter(id, { content })}
        onDelete={id => api.deleteLetter(id)}
        onChanged={reload}
        onClose={() => { setLens(false); reload(); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { color: color.secondary, fontSize: 13, lineHeight: 20 },
});
