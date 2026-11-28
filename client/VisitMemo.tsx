/**
 * L3 — GEB
 * Input: 進行中の滞在と保存 API。
 * Output: 滞在に添える置き手紙の入力欄、保存結果と失敗の表示。
 * Pos: [L2](L2.md) チェックイン中に置き手紙を残す入力部品。
 * Effects/Dependencies: 本人の滞在の置き手紙を API に保存し、更新後の滞在を親に渡す。
 */
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { MEMO_LIMIT, type Visit } from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import { Action, Card, color, Field, Notice } from './ui';

export function VisitMemo({ api, visit, onSaved }: {
  api: EnishiApi; visit: Visit; onSaved: (visit: Visit) => void;
}) {
  const [text, setText] = useState(visit.memo ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = text.trim() !== (visit.memo ?? '');

  async function save() {
    if (busy || !dirty) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const updated = await api.saveMemo(visit.id, text);
      setText(updated.memo ?? '');
      setSaved(true);
      onSaved(updated);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Field
        label="置き手紙（任意）"
        placeholder="例：限定カレーの列が階段まで続いてた"
        value={text}
        onChangeText={(value) => { setText(value); setSaved(false); }}
        maxLength={MEMO_LIMIT}
        multiline
      />
      <Text style={styles.hint}>
        縁を結んだ相手にだけ、この滞在と重なったすれ違いの置き手紙として表示されます。時刻は時間帯までしか伝わりません。
      </Text>
      {!!error && <Notice text={error} />}
      {saved && !dirty && <Notice text="置き手紙を残しました。" success />}
      <Action
        label={visit.memo ? '置き手紙を更新' : '置き手紙を残す'}
        icon="email-outline" tone="secondary" busy={busy} disabled={!dirty}
        onPress={() => { void save(); }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  hint: { color: color.secondary, fontSize: 12, lineHeight: 19 },
});
