/**
 * L3 — GEB
 * Input: 公開地点、登録名・説明・種類、地図または手入力の座標、判定半径。
 * Output: 登録済みの地点をチェックイン画面に返す。失敗時は下書きを保持する。
 * Pos: [L2](L2.md) スポットの登録画面。
 * Effects/Dependencies: Expo DOM の地図と共有スキーマを使い、本人のセッションで登録 API を呼ぶ。
 */
import * as Crypto from 'expo-crypto';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  createPlaceInput, DEFAULT_PLACE_RADIUS_METERS, MAX_PLACE_RADIUS_METERS,
  MIN_PLACE_RADIUS_METERS, PLACE_DESCRIPTION_LIMIT, PLACE_NAME_LIMIT, type Place,
} from '../shared/contracts';
import { ClientError, errorText, type EnishiApi } from './api';
import PlaceMap from './PlaceMap';
import { Action, Card, color, Field, Heading, Icon, Notice, ui } from './ui';

const kinds: Record<Place['kind'], string> = { culture: '施設・文化', dining: '飲食', gate: '門・入口' };

function decimal(text: string) {
  const value = text.normalize('NFKC').trim().replace(/^−/, '-');
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) ? Number(value) : NaN;
}

export function AddPlaceScreen({ api, places, onCreated, onCancel }: {
  api: EnishiApi;
  places: Place[];
  onCreated: (place: Place) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<Place['kind']>('culture');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState(String(DEFAULT_PLACE_RADIUS_METERS));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const lastAttempt = useRef<{ fields: string; id: string } | null>(null);

  const lat = decimal(latitude);
  const lng = decimal(longitude);
  const radiusMeters = decimal(radius);
  const validPoint = createPlaceInput.shape.latitude.safeParse(lat).success
    && createPlaceInput.shape.longitude.safeParse(lng).success;
  const validRadius = createPlaceInput.shape.radiusMeters.safeParse(radiusMeters).success;

  async function pickPoint(lat: number, lng: number) {
    if (submitting.current) return;
    setLatitude(lat.toFixed(6));
    setLongitude(lng.toFixed(6));
    setError('');
  }

  async function save() {
    if (submitting.current) return;
    if (!createPlaceInput.shape.name.safeParse(name).success) {
      setError(`スポット名を1〜${PLACE_NAME_LIMIT}文字で入力してください。`);
      return;
    }
    if (!validPoint) {
      setError('地図で位置を選ぶか、緯度（−90〜90）と経度（−180〜180）を入力してください。');
      return;
    }
    if (!validRadius) {
      setError(`チェックイン半径を${MIN_PLACE_RADIUS_METERS}〜${MAX_PLACE_RADIUS_METERS} m の整数で入力してください。`);
      return;
    }
    if (!createPlaceInput.shape.description.safeParse(description).success) {
      setError(`説明を${PLACE_DESCRIPTION_LIMIT}文字以内で入力してください。`);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const fields = { name: name.trim(), description: description.trim(), kind, latitude: lat, longitude: lng, radiusMeters };
      const key = JSON.stringify(fields);
      if (lastAttempt.current?.fields !== key) lastAttempt.current = { fields: key, id: Crypto.randomUUID() };
      const place = await api.createPlace({ ...fields, id: lastAttempt.current.id });
      onCreated(place);
    } catch (reason) {
      if (reason instanceof ClientError && reason.code === 'PLACE_ID_CONFLICT') lastAttempt.current = null;
      setError(errorText(reason));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={ui.stack}>
      <Heading title="スポットを追加" detail="登録した名前・位置・説明は、ほかの利用者にも表示されます。" />
      <Card>
        <Field label="スポット名" placeholder="例：学生会館" value={name} onChangeText={setName} maxLength={PLACE_NAME_LIMIT} editable={!busy} />
        <Field label="説明（任意）" placeholder="例：正面玄関の近く" value={description} onChangeText={setDescription} maxLength={PLACE_DESCRIPTION_LIMIT} editable={!busy} />
        <Text style={styles.label}>種類</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="スポットの種類" style={styles.choices}>
          {(Object.keys(kinds) as Place['kind'][]).map(value => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={kinds[value]}
              accessibilityState={{ checked: value === kind, disabled: busy }}
              disabled={busy}
              onPress={() => setKind(value)}
              style={[styles.choice, value === kind && styles.selected]}
            >
              <Icon name={value === kind ? 'radiobox-marked' : 'radiobox-blank'} size={18} />
              <Text style={styles.label}>{kinds[value]}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      <Text style={ui.body}>地図をタップまたは長押しして位置を選んでください。緯度・経度も直接入力できます。</Text>
      <PlaceMap
        places={places} selectedId={null} activeId={null} disabled={busy} palette={color}
        onPick={pickPoint}
        draft={validPoint && validRadius ? { latitude: lat, longitude: lng, radiusMeters } : undefined}
        dom={{ style: { height: 340, backgroundColor: color.soft }, scrollEnabled: false }}
      />
      <Card>
        <View style={styles.coordinates}>
          <View style={styles.coordinate}>
            <Field label="緯度" placeholder="35.050000" value={latitude} onChangeText={setLatitude} inputMode="decimal" editable={!busy} />
          </View>
          <View style={styles.coordinate}>
            <Field label="経度" placeholder="135.780000" value={longitude} onChangeText={setLongitude} inputMode="decimal" editable={!busy} />
          </View>
        </View>
        <Field label={`チェックイン半径（m・${MIN_PLACE_RADIUS_METERS}〜${MAX_PLACE_RADIUS_METERS}）`} value={radius} onChangeText={setRadius} inputMode="numeric" editable={!busy} />
        {!!error && <Notice text={error} />}
        <Action label="スポットを登録する" icon="map-marker-plus-outline" busy={busy} onPress={() => void save()} />
        <Action label="キャンセル" tone="secondary" disabled={busy} onPress={onCancel} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontWeight: '700', color: color.ink, fontSize: 14 },
  choices: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10, borderWidth: 1, borderColor: color.line, borderRadius: 12 },
  selected: { backgroundColor: color.soft, borderColor: color.rose },
  coordinates: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  coordinate: { flexGrow: 1, flexBasis: 120, minWidth: 0 },
});
