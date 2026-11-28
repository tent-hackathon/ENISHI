/**
 * L3 — GEB
 * Input: 地点の選択、位置情報の権限、滞在 API。
 * Output: 地図と一覧による地点選択、範囲判定後のチェックイン・チェックアウト結果と滞在時間、滞在中の置き手紙の入力。
 * Pos: [L2](L2.md) 端末での前景測位と滞在画面。
 * Effects/Dependencies: OS の位置情報またはブラウザー測位を使い、現在地をチェックイン API に送る。
 */
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MAX_VISIT_HOURS, type Place, type Visit } from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import PlaceMap from './PlaceMap';
import { Action, Card, color, formatClock, Heading, Icon, Label, Loading, Notice, placeIcons, ui } from './ui';
import { VisitMemo } from './VisitMemo';

const locationTimeout = 20_000;
const locationRefreshInterval = 1_000;
const maxPositionAge = 3_000;
const requiredAccuracy = 25;
const cannotLocate = '現在地を取得できませんでした。位置情報が有効なことを確認し、もう一度お試しください。';

function getFreshNativePosition(signal: AbortSignal) {
  return new Promise<Location.LocationObjectCoords>((resolve, reject) => {
    let subscription: Location.LocationSubscription | undefined;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let finished = false;

    function stop() {
      if (finished) return false;
      finished = true;
      clearTimeout(timer);
      if (pollTimer !== undefined) clearTimeout(pollTimer);
      signal.removeEventListener('abort', fail);
      subscription?.remove();
      return true;
    }

    function fail() {
      if (stop()) reject(new Error(cannotLocate));
    }

    function accept(position: Location.LocationObject | null) {
      if (!position) return;
      const age = Date.now() - position.timestamp;
      const accuracy = position.coords.accuracy;
      if (age >= 0 && age <= maxPositionAge && accuracy != null
          && accuracy >= 0 && accuracy <= requiredAccuracy && stop()) {
        resolve(position.coords);
      }
    }

    async function readLastKnownPosition() {
      if (finished) return;
      try {
        accept(await Location.getLastKnownPositionAsync({ maxAge: maxPositionAge, requiredAccuracy }));
      } catch {
        // A transient read failure can clear before the check-in deadline.
      }
      if (!finished) pollTimer = setTimeout(() => { void readLastKnownPosition(); }, locationRefreshInterval);
    }

    const timer = setTimeout(fail, locationTimeout);
    if (signal.aborted) {
      fail();
      return;
    }
    signal.addEventListener('abort', fail, { once: true });

    // A foreground watch can return a fix on providers that stall on a single request.
    void Location.watchPositionAsync({
      accuracy: Location.Accuracy.Highest,
      timeInterval: locationRefreshInterval,
      distanceInterval: 0,
      mayShowUserSettingsDialog: false,
    }, accept).then(watch => {
      if (finished) watch.remove();
      else subscription = watch;
    }, () => { /* Keep reading OS fixes until the check-in deadline. */ });

    // The first OS fix may arrive after permission is granted.
    void readLastKnownPosition();
  });
}

async function locate(signal: AbortSignal) {
  if (Platform.OS === 'web') {
    if (!globalThis.navigator?.geolocation) {
      throw new Error('現在地を取得できませんでした。位置情報を利用できる接続を確認してください。');
    }
    return new Promise<GeolocationCoordinates>((resolve, reject) => {
      globalThis.navigator.geolocation.getCurrentPosition(
        position => resolve(position.coords),
        reason => reject(new Error(reason.code === 1
          ? '位置情報の利用を許可してください。ブラウザーの設定から変更できます。'
          : cannotLocate)),
        { enableHighAccuracy: true, maximumAge: 0, timeout: locationTimeout },
      );
    });
  }
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new Error('位置情報の利用を許可してください。端末またはブラウザーの設定から変更できます。');
  }
  return getFreshNativePosition(signal);
}

function Duration({ start }: { start: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return <Text style={styles.duration}>{parts.map(part => String(part).padStart(2, '0')).join(':')}</Text>;
}

export function PlacesScreen({ api }: { api: EnishiApi }) {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [active, setActive] = useState<Visit | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const pending = useRef<{ placeId: string; id: string } | null>(null);
  const positioning = useRef<AbortController | null>(null);

  useEffect(() => () => positioning.current?.abort(), []);

  useEffect(() => {
    let current = true;
    void Promise.all([api.places(), api.activeVisit()]).then(([nextPlaces, visit]) => {
      if (!current) return;
      setPlaces(nextPlaces);
      setActive(visit);
      setSelectedId(previous => visit?.placeId ?? previous ?? null);
    }).catch(reason => {
      if (current) setError(errorText(reason));
    });
    return () => { current = false; };
  }, [api, reload]);

  const selected = places?.find(place => place.id === selectedId);
  const activePlace = places?.find(place => place.id === active?.placeId);

  async function selectPlace(id: string) {
    if (busy || active || !places?.some(place => place.id === id)) return;
    setSelectedId(id);
    setError('');
    setNotice('');
  }

  async function toggleVisit(discard = false) {
    if (busy || (!active && !selected)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (active) {
        const ended = await api.checkOut(active.id, discard);
        setActive(null);
        setConfirmDiscard(false);
        setNotice(ended.discarded ? '滞在を終了しました。この滞在はすれ違いに含まれません。' : 'チェックアウトしました。');
      } else if (selected) {
        const locationRequest = new AbortController();
        positioning.current = locationRequest;
        const coords = await locate(locationRequest.signal);
        if (locationRequest.signal.aborted) return;
        const id = pending.current?.placeId === selected.id ? pending.current.id : Crypto.randomUUID();
        pending.current = { id, placeId: selected.id };
        const visit = await api.checkIn({
          id, placeId: selected.id, latitude: coords.latitude, longitude: coords.longitude,
        });
        pending.current = null;
        if (!visit.checkedOutAt) setActive(visit);
      }
    } catch (failure) {
      if (positioning.current?.signal.aborted) return;
      if (failure instanceof Error && failure.message === 'ACTIVE_VISIT') {
        try { setActive(await api.activeVisit()); } catch { /* The original error is shown below. */ }
      }
      setError(errorText(failure));
    } finally {
      positioning.current = null;
      setBusy(false);
    }
  }

  return (
    <View style={ui.stack}>
      <Heading title="チェックイン" detail="松ヶ崎キャンパスで、今いる場所を選んでください。" />
      {places !== null && places.length > 0 && (
        <PlaceMap
          places={places} selectedId={selectedId} activeId={active?.placeId ?? null}
          disabled={busy} palette={color} onSelect={selectPlace}
          dom={{ style: { height: 340, backgroundColor: color.soft }, scrollEnabled: false }}
        />
      )}
      {active ? <View style={styles.locationPanel}>
        <View pointerEvents="none" style={styles.ringLarge} />
        <View pointerEvents="none" style={styles.ringSmall} />
        <View style={styles.panelLead}>
          <View style={styles.heroIcon}><Icon name={active ? 'timer-outline' : 'map-marker-outline'} size={30} /></View>
          <View style={[ui.flex, ui.compact]}>
            <Text style={styles.panelLabel}>{active ? 'チェックイン中' : 'キャンパスの滞在を記録'}</Text>
            <Text style={styles.panelTitle}>{active ? (activePlace?.name ?? '選んだ場所') : '今いる場所から、はじめる。'}</Text>
          </View>
        </View>
        {active
          ? <View style={styles.timer}><Duration start={active.checkedInAt} /><Text style={styles.panelBody}>{formatClock(active.checkedInAt)} に開始</Text></View>
          : <Text style={styles.panelBody}>同じ場所で 5 分以上滞在が重なると、すれ違いとして記録されます。</Text>}
      </View> : <Text style={styles.mapDescription}>ピンや一覧から場所を選べます。同じ場所で 5 分以上滞在が重なると、すれ違いとして記録されます。</Text>}
      {!!error && <Notice text={error} />}
      {!!notice && <Notice text={notice} success />}
      {!places && !error && <Loading />}
      {!places && !!error && (
        <Action label="再読み込み" tone="secondary" onPress={() => { setError(''); setReload(value => value + 1); }} />
      )}
      {!!places && active && <VisitMemo key={active.id} api={api} visit={active} onSaved={setActive} />}
      {!!places && (active ? (
        <Card>
          <Text style={ui.body}>場所を離れるときにチェックアウトしてください。{MAX_VISIT_HOURS} 時間を超えた滞在は集計されません。</Text>
          {confirmDiscard ? <>
            <Text style={ui.body}>すでに場所を離れていた場合は、この滞在を集計から外せます。</Text>
            <Action label="集計せずに終了する" busy={busy} onPress={() => { void toggleVisit(true); }} />
            <Action label="戻る" tone="secondary" disabled={busy} onPress={() => setConfirmDiscard(false)} />
          </> : <>
            <Action label="チェックアウト" icon="logout-variant" busy={busy} onPress={() => { void toggleVisit(); }} />
            <Action label="チェックアウトを忘れた場合" tone="secondary" disabled={busy} onPress={() => setConfirmDiscard(true)} />
          </>}
        </Card>
      ) : (
        <Card>
          <Text style={ui.subtitle}>チェックインできる場所</Text>
          {places.length === 0 && <Text style={ui.body}>チェックインできる場所はまだありません。</Text>}
          {places.map(place => {
            const isSelected = place.id === selectedId;
            return (
              <Pressable
                accessibilityRole="radio" accessibilityLabel={place.name}
                aria-checked={isSelected}
                accessibilityState={{ checked: isSelected, disabled: busy }} disabled={busy} key={place.id}
                onPress={() => { void selectPlace(place.id); }}
                style={({ pressed }) => [
                  styles.placeRow, isSelected && styles.placeSelected, pressed && { opacity: 0.8 },
                ]}
              >
                <View style={styles.placeIcon}><Icon name={placeIcons[place.kind]} size={22} /></View>
                <View style={[ui.flex, ui.compact]}>
                  <Text style={styles.placeTitle}>{place.name}</Text>
                  <Text style={styles.placeBody}>{place.description}</Text>
                </View>
                <Icon name={isSelected ? 'radiobox-marked' : 'radiobox-blank'} size={22} tint={isSelected ? color.rose : color.secondary} />
              </Pressable>
            );
          })}
          {selected && <Label>チェックイン範囲 半径 {selected.radiusMeters} m</Label>}
          <Action label={busy ? '現在地を確認しています' : 'チェックインする'} icon="map-marker-check-outline" busy={busy} disabled={!selected} onPress={() => { void toggleVisit(); }} />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mapDescription: { color: color.secondary, fontSize: 13, lineHeight: 21 },
  locationPanel: {
    borderRadius: 22, borderColor: '#E7C9D1', borderWidth: 1, backgroundColor: color.soft,
    overflow: 'hidden', minHeight: 168, gap: 13, padding: 20, justifyContent: 'center',
  },
  ringLarge: {
    width: 280, height: 280, borderRadius: 140, borderWidth: 1, borderColor: '#E0B3BE',
    position: 'absolute', right: -108, top: -75,
  },
  ringSmall: {
    width: 208, height: 208, borderRadius: 104, borderWidth: 1, borderColor: '#E0B3BE',
    position: 'absolute', right: -94, top: -44,
  },
  panelLead: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  heroIcon: { borderRadius: 17, backgroundColor: color.paper, width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  panelLabel: { color: color.rose, fontWeight: '700', fontSize: 12 },
  panelTitle: { color: color.deep, fontSize: 22, lineHeight: 31, fontWeight: '800' },
  panelBody: { color: color.secondary, fontSize: 13, lineHeight: 21, maxWidth: 390 },
  timer: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  duration: { color: color.deep, fontSize: 29, fontWeight: '700', fontVariant: ['tabular-nums'] },
  placeRow: {
    borderWidth: 1, borderColor: color.line, borderRadius: 15, flexDirection: 'row',
    alignItems: 'center', padding: 12, gap: 11, minHeight: 64, backgroundColor: color.paper,
  },
  placeSelected: { borderColor: color.rose, backgroundColor: color.soft },
  placeIcon: {
    width: 39, height: 39, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#F4E3E7',
  },
  placeTitle: { color: color.ink, fontSize: 15, fontWeight: '700' },
  placeBody: { color: color.secondary, fontSize: 12 },
});
