/**
 * L3 — GEB
 * Input: 周辺施設の検索、地点の登録・選択、自動機能の設定、位置情報の権限、地点・滞在 API。
 * Output: 施設ピンと共有地点の選択、手動・自動チェックイン／チェックアウトの結果と滞在時間の表示。
 * Pos: [L2](L2.md) 端末での前景測位と滞在画面。
 * Effects/Dependencies: OS またはブラウザーで前景測位を行い、現在地と滞在操作を API に送る。
 */
import * as Crypto from 'expo-crypto';
import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { DEFAULT_PLACE_RADIUS_METERS, MAX_VISIT_HOURS, type NearbyFacility, type Place, type Visit } from '../shared/contracts';
import { ClientError, errorText, type EnishiApi } from './api';
import { AddPlaceScreen } from './AddPlace';
import PlaceMap from './PlaceMap';
import {
  Action,
  Card,
  color,
  formatClock,
  Heading,
  Icon,
  Label,
  Loading,
  Notice,
  placeIcons,
  ui,
} from './ui';

const locationTimeout = 20_000;
const locationRefreshInterval = 1_000;
const automaticLocationInterval = 10_000;
const maxPositionAge = 3_000;
// A fix is usable when its uncertainty is no larger than the check-in radius.
const requiredAccuracy = DEFAULT_PLACE_RADIUS_METERS;
const cannotLocate = '現在地を取得できませんでした。位置情報が有効なことを確認し、もう一度お試しください。';

type Coordinates = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

type Position = {
  coords: Coordinates;
  timestamp: number;
};

function isValidPosition(position: Position) {
  const age = Date.now() - position.timestamp;
  const { latitude, longitude, accuracy } = position.coords;

  return Number.isFinite(position.timestamp)
    && age >= 0
    && age <= maxPositionAge
    && Number.isFinite(latitude)
    && latitude >= -90
    && latitude <= 90
    && Number.isFinite(longitude)
    && longitude >= -180
    && longitude <= 180
    && accuracy != null
    && Number.isFinite(accuracy)
    && accuracy >= 0
    && accuracy <= requiredAccuracy;
}

function distanceMeters(
  from: Pick<Coordinates, 'latitude' | 'longitude'>,
  to: Pick<Place, 'latitude' | 'longitude'>,
) {
  const radians = Math.PI / 180;
  const fromLatitude = from.latitude * radians;
  const toLatitude = to.latitude * radians;
  const halfLatDifference = (toLatitude - fromLatitude) / 2;
  const halfLongDifference = (to.longitude - from.longitude) * radians / 2;
  const haversine = Math.sin(halfLatDifference) ** 2
    + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(halfLongDifference) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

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
      if (position && isValidPosition(position) && stop()) {
        resolve(position.coords);
      }
    }

    async function readLastKnownPosition() {
      if (finished) return;
      try {
        accept(await Location.getLastKnownPositionAsync({
          maxAge: maxPositionAge,
          requiredAccuracy,
        }));
      } catch {
        // 一時的な取得失敗は制限時間まで再試行する。
      }
      if (!finished) {
        pollTimer = setTimeout(() => {
          void readLastKnownPosition();
        }, locationRefreshInterval);
      }
    }

    const timer = setTimeout(fail, locationTimeout);
    if (signal.aborted) {
      fail();
      return;
    }
    signal.addEventListener('abort', fail, { once: true });

    void Location.watchPositionAsync({
      accuracy: Location.Accuracy.Highest,
      timeInterval: locationRefreshInterval,
      distanceInterval: 0,
      mayShowUserSettingsDialog: false,
    }, accept).then(watch => {
      if (finished) watch.remove();
      else subscription = watch;
    }, () => {
      // 制限時間までは OS の直近の測位も確認する。
    });

    void readLastKnownPosition();
  });
}

async function locate(signal: AbortSignal) {
  if (Platform.OS === 'web') {
    if (!globalThis.navigator?.geolocation) {
      throw new Error('現在地を取得できませんでした。位置情報を利用できる接続を確認してください。');
    }

    return new Promise<GeolocationCoordinates>((resolve, reject) => {
      let finished = false;

      function stop() {
        if (finished) return false;
        finished = true;
        signal.removeEventListener('abort', abort);
        return true;
      }

      function abort() {
        if (stop()) reject(new Error(cannotLocate));
      }

      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener('abort', abort, { once: true });

      globalThis.navigator.geolocation.getCurrentPosition(
        position => {
          if (!stop()) return;
          if (isValidPosition(position)) resolve(position.coords);
          else reject(new Error(cannotLocate));
        },
        reason => {
          if (!stop()) return;
          reject(new Error(reason.code === 1
            ? '位置情報の利用を許可してください。ブラウザーの設定から変更できます。'
            : cannotLocate));
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: locationTimeout },
      );
    });
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (signal.aborted) throw new Error(cannotLocate);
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
  const parts = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];

  return (
    <Text style={styles.duration}>
      {parts.map(part => String(part).padStart(2, '0')).join(':')}
    </Text>
  );
}

export function PlacesScreen({ api }: { api: EnishiApi }) {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [active, setActive] = useState<Visit | null>(null);
  const [busy, setBusy] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nearby, setNearby] = useState<NearbyFacility[]>([]);
  const [searchCenter, setSearchCenter] = useState<Pick<Place, 'latitude' | 'longitude'> | null>(null);
  const [searching, setSearching] = useState<'location' | 'places' | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [nearbyError, setNearbyError] = useState('');
  const [searchDone, setSearchDone] = useState(false);
  const [showList, setShowList] = useState(false);

  const pending = useRef<{ placeId: string; id: string } | null>(null);
  const positioning = useRef<AbortController | null>(null);
  const operationLocked = useRef(false);
  const mounted = useRef(false);
  const automaticEnabled = useRef(false);
  const discardOpen = useRef(false);
  const activeRef = useRef<Visit | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const placesRef = useRef<Place[] | null>(null);
  const counters = useRef({ inside: 0, outside: 0 });
  const watchGeneration = useRef(0);
  const facilityBusy = useRef(false);
  const refreshInProgress = useRef(false);
  const nearbyRef = useRef<NearbyFacility[]>([]);
  const initialSearch = useRef(false);
  const viewport = useRef<Pick<Place, 'latitude' | 'longitude'> | null>(null);

  function resetCounters() {
    counters.current.inside = 0;
    counters.current.outside = 0;
  }

  function updateActive(visit: Visit | null) {
    activeRef.current = visit;
    resetCounters();
    if (!mounted.current) return;
    setActive(visit);
    if (visit) {
      pending.current = null;
      selectedIdRef.current = visit.placeId;
      setSelectedId(visit.placeId);
    } else {
      discardOpen.current = false;
      setConfirmDiscard(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') resetCounters();
      setForeground(state === 'active');
    });
    setForeground(AppState.currentState === 'active');
    return () => {
      mounted.current = false;
      subscription?.remove();
      positioning.current?.abort();
    };
  }, []);

  useEffect(() => {
    let current = true;

    void Promise.all([api.places(), api.activeVisit()]).then(([nextPlaces, visit]) => {
      if (!current) return;
      placesRef.current = nextPlaces;
      setPlaces(nextPlaces);
      updateActive(visit);
      if (!initialSearch.current && !visit) {
        initialSearch.current = true;
        void searchNearby(nextPlaces[0] ?? { latitude: 35.050063, longitude: 135.783589 });
      }
    }).catch(reason => {
      if (current) setLoadError(errorText(reason));
    });

    return () => {
      current = false;
    };
  }, [api, reload]);

  const selected = places?.find(place => place.id === selectedId);
  const activePlace = places?.find(place => place.id === active?.placeId);
  const listPlaces = useMemo(() => {
    const result = new Map<string, Place>((places ?? []).map(place => [place.id, place]));
    for (const place of nearby) if (!result.has(place.id)) result.set(place.id, place);
    return [...result.values()];
  }, [places, nearby]);
  const mapPlaces = useMemo(() => listPlaces.filter(place =>
    !searchCenter || place.id === selectedId || place.id === active?.placeId
    || distanceMeters(place, searchCenter) <= 1500
  ), [listPlaces, searchCenter, selectedId, active?.placeId]);
  const browsingBusy = searching !== null || selecting;
  const selectionDisabled = busy || browsingBusy || refreshing;

  async function searchNearby(center?: Pick<Place, 'latitude' | 'longitude'>) {
    if (operationLocked.current || facilityBusy.current || activeRef.current || !placesRef.current) return;
    facilityBusy.current = true;
    setSearching(center ? 'places' : 'location');
    setNearbyError('');
    setError('');
    setNotice('');
    resetCounters();
    selectedIdRef.current = null;
    setSelectedId(null);
    const controller = new AbortController();
    positioning.current = controller;
    try {
      const target = center ?? await locate(controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      const point = { latitude: target.latitude, longitude: target.longitude };
      viewport.current = point;
      setSearchCenter(point);
      setSearching('places');
      nearbyRef.current = [];
      setNearby([]);
      const result = await api.nearbyPlaces(point.latitude, point.longitude);
      if (!mounted.current || controller.signal.aborted) return;
      nearbyRef.current = result.places;
      setNearby(result.places);
      setSearchDone(true);
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) setNearbyError(errorText(reason));
    } finally {
      facilityBusy.current = false;
      if (positioning.current === controller) positioning.current = null;
      if (mounted.current) setSearching(null);
    }
  }

  async function selectPlace(id: string) {
    if (operationLocked.current || facilityBusy.current || refreshInProgress.current || activeRef.current) {
      return;
    }

    let nextSelectedId = id;
    if (!placesRef.current?.some(place => place.id === id)) {
      const facility = nearbyRef.current.find(place => place.id === id);
      if (!facility) return;
      facilityBusy.current = true;
      selectedIdRef.current = null;
      setSelectedId(null);
      resetCounters();
      setSelecting(true);
      setNearbyError('');
      try {
        const place = await api.importFacility(facility.providerId);
        if (!mounted.current || activeRef.current) return;
        const next = [...(placesRef.current ?? []).filter(item => item.id !== place.id), place];
        placesRef.current = next;
        setPlaces(next);
        nextSelectedId = place.id;
        if (place.id !== id) {
          nearbyRef.current = nearbyRef.current.map(item => item.id === id ? { ...item, ...place } : item);
          setNearby(nearbyRef.current);
        }
      } catch (reason) {
        if (mounted.current) setNearbyError(errorText(reason));
        return;
      } finally {
        facilityBusy.current = false;
        if (mounted.current) setSelecting(false);
      }
    }

    if (selectedIdRef.current !== nextSelectedId) resetCounters();
    selectedIdRef.current = nextSelectedId;
    setSelectedId(nextSelectedId);
    setError('');
    setNotice('');
  }

  async function refreshPlaces() {
    if (operationLocked.current || refreshInProgress.current || facilityBusy.current) return;
    refreshInProgress.current = true;
    setRefreshing(true);
    setError('');
    setNotice('');
    try {
      const next = await api.places();
      if (!mounted.current) return;
      placesRef.current = next;
      setPlaces(next);
      setNotice('スポット一覧を更新しました。');
    } catch (reason) {
      if (mounted.current) setError(errorText(reason));
    } finally {
      refreshInProgress.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }

  function placeCreated(place: Place) {
    if (!mounted.current) return;
    const current = placesRef.current ?? [];
    const next = current.some(item => item.id === place.id) ? current : [...current, place];
    placesRef.current = next;
    setPlaces(next);
    if (!activeRef.current) {
      resetCounters();
      selectedIdRef.current = place.id;
      setSelectedId(place.id);
    }
    setAdding(false);
    setNotice(`「${place.name}」を登録しました。`);
  }

  async function performVisitOperation(options: {
    automatic: boolean;
    discard?: boolean;
    coords?: Pick<Coordinates, 'latitude' | 'longitude'>;
    placeId?: string;
  }) {
    if (operationLocked.current || facilityBusy.current || !placesRef.current) return;

    const currentVisit = activeRef.current;
    const place = placesRef.current?.find(item => item.id === selectedIdRef.current);

    if (!currentVisit && !place) return;
    if (options.automatic) {
      if (!automaticEnabled.current || discardOpen.current || AppState.currentState !== 'active') return;
      if (currentVisit) {
        if (options.placeId !== currentVisit.placeId) return;
      } else if (!options.coords || options.placeId !== place?.id) {
        return;
      }
    }

    operationLocked.current = true;
    resetCounters();
    if (mounted.current) {
      setBusy(true);
      setError('');
      setNotice('');
    }

    let locationRequest: AbortController | null = null;
    let writeStarted = false;

    try {
      if (currentVisit) {
        writeStarted = true;
        const ended = await api.checkOut(
          currentVisit.id,
          options.automatic ? false : options.discard ?? false,
        );

        updateActive(null);
        if (mounted.current) {
          setNotice(options.automatic
            ? '場所を離れたため、自動でチェックアウトしました。'
            : ended.discarded
              ? '滞在を終了しました。この滞在はすれ違いに含まれません。'
              : 'チェックアウトしました。');
        }
      } else if (place) {
        let coords = options.coords;

        if (!coords) {
          locationRequest = new AbortController();
          positioning.current = locationRequest;
          coords = await locate(locationRequest.signal);
          if (locationRequest.signal.aborted) return;
        }

        const id = pending.current?.placeId === place.id
          ? pending.current.id
          : Crypto.randomUUID();
        pending.current = { id, placeId: place.id };

        writeStarted = true;
        const visit = await api.checkIn({
          id,
          placeId: place.id,
          latitude: coords.latitude,
          longitude: coords.longitude,
        });

        pending.current = null;
        if (!visit.checkedOutAt) {
          updateActive(visit);
          if (options.automatic && mounted.current) {
            setNotice(`${place.name}に自動でチェックインしました。`);
          }
        }
      }
    } catch (failure) {
      if (locationRequest?.signal.aborted) return;

      if (writeStarted && (!(failure instanceof ClientError)
          || failure.code === 'ACTIVE_VISIT' || failure.code === 'SERVER_ERROR'
          || failure.code === 'VISIT_NOT_FOUND')) {
        try {
          const visit = await api.activeVisit();
          updateActive(visit);
          if ((!currentVisit && visit) || (currentVisit && !visit)) {
            if (mounted.current) setNotice('最新の滞在状態を取得しました。');
            return;
          }
        } catch (reason) {
          if (mounted.current) {
            placesRef.current = null;
            setPlaces(null);
            updateActive(null);
            setLoadError(`滞在状態を確認できません。再読み込みしてください。 ${errorText(reason)}`);
          }
          return;
        }
      }

      if (mounted.current) setError(errorText(failure));
    } finally {
      if (positioning.current === locationRequest) positioning.current = null;
      operationLocked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (!automatic || !foreground || adding) return;

    let stopped = false;
    let nativeSubscription: Location.LocationSubscription | undefined;
    let webWatchId: number | undefined;
    let lastAcceptedAt = 0;
    const generation = ++watchGeneration.current;

    automaticEnabled.current = true;
    resetCounters();

    function isCurrentWatch() {
      return !stopped
        && automaticEnabled.current
        && watchGeneration.current === generation;
    }

    function handlePosition(position: Position) {
      if (!isCurrentWatch() || discardOpen.current || AppState.currentState !== 'active') return;

      // 無効な測位は連続回数を変えず、判定間隔にも数えない。
      if (!isValidPosition(position)) return;

      const now = Date.now();
      if (lastAcceptedAt !== 0 && now - lastAcceptedAt < automaticLocationInterval) {
        return;
      }
      lastAcceptedAt = now;

      if (operationLocked.current) {
        resetCounters();
        return;
      }

      const currentVisit = activeRef.current;
      const targetId = currentVisit?.placeId ?? selectedIdRef.current;
      const target = placesRef.current?.find(place => place.id === targetId);

      if (!target) {
        resetCounters();
        return;
      }

      const distance = distanceMeters(position.coords, target);

      if (currentVisit) {
        counters.current.inside = 0;
        if (distance > target.radiusMeters * 1.5) {
          counters.current.outside += 1;
          if (counters.current.outside >= 3) {
            resetCounters();
            void performVisitOperation({
              automatic: true,
              placeId: target.id,
            });
          }
        } else {
          counters.current.outside = 0;
        }
      } else {
        counters.current.outside = 0;
        if (distance <= target.radiusMeters) {
          counters.current.inside += 1;
          if (counters.current.inside >= 2) {
            resetCounters();
            void performVisitOperation({
              automatic: true,
              placeId: target.id,
              coords: {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
              },
            });
          }
        } else {
          counters.current.inside = 0;
        }
      }
    }

    function handleWatchError(message: string) {
      if (!isCurrentWatch()) return;
      resetCounters();
      automaticEnabled.current = false;
      setAutomatic(false);
      setError(message);
    }

    async function startWatch() {
      if (Platform.OS === 'web') {
        if (!globalThis.navigator?.geolocation) {
          handleWatchError(
            '現在地を取得できませんでした。位置情報を利用できる接続を確認してください。',
          );
          return;
        }

        webWatchId = globalThis.navigator.geolocation.watchPosition(
          handlePosition,
          reason => {
            handleWatchError(reason.code === 1
              ? '位置情報の利用を許可してください。ブラウザーの設定から変更できます。'
              : cannotLocate);
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: locationTimeout,
          },
        );

        if (!isCurrentWatch() && webWatchId !== undefined) {
          globalThis.navigator.geolocation.clearWatch(webWatchId);
        }
        return;
      }

      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!isCurrentWatch()) return;

        if (!permission.granted) {
          handleWatchError(
            '位置情報の利用を許可してください。端末の設定から変更できます。',
          );
          return;
        }

        const subscription = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.Highest,
          timeInterval: automaticLocationInterval,
          distanceInterval: 0,
          mayShowUserSettingsDialog: false,
        }, handlePosition, () => handleWatchError(cannotLocate));

        if (!isCurrentWatch()) subscription.remove();
        else nativeSubscription = subscription;
      } catch {
        handleWatchError(cannotLocate);
      }
    }

    void startWatch();

    return () => {
      stopped = true;
      automaticEnabled.current = false;
      watchGeneration.current += 1;
      resetCounters();
      nativeSubscription?.remove();

      if (webWatchId !== undefined) {
        globalThis.navigator?.geolocation?.clearWatch(webWatchId);
      }
    };
  }, [automatic, api, foreground, adding]);

  function showDiscardConfirmation(open: boolean) {
    if (operationLocked.current) return;
    discardOpen.current = open;
    resetCounters();
    setConfirmDiscard(open);
  }

  function setAutomaticEnabled(value: boolean) {
    // effect のクリーンアップを待たず、同じイベント中の測位も無効にする。
    automaticEnabled.current = value;
    resetCounters();
    setAutomatic(value);
    setError('');
    setNotice('');
  }

  const checkInPanel = (
        <Card>
          <Text style={ui.subtitle}>{selected?.name ?? 'ピンから場所を選んでください'}</Text>
          {selected?.description ? <Text style={styles.placeBody}>{selected.description}</Text> : null}
          {selected && <Label>チェックイン範囲 半径 {selected.radiusMeters} m</Label>}
          <Action label={busy ? '現在地を確認しています' : 'チェックインする'} icon="map-marker-check-outline"
            busy={busy} disabled={!selected || browsingBusy} onPress={() => void performVisitOperation({ automatic: false })} />
          <Action label={showList ? '一覧を閉じる' : `一覧から選ぶ（${listPlaces.length}件）`} icon="format-list-bulleted"
            tone="secondary" disabled={busy || browsingBusy} onPress={() => setShowList(value => !value)} />
          {listPlaces.length === 0 && (
            <Text style={ui.body}>チェックインできる場所はまだありません。</Text>
          )}
          {showList && listPlaces.map(place => {
            const isSelected = place.id === selectedId;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={place.name}
                aria-checked={isSelected}
                accessibilityState={{ checked: isSelected, disabled: selectionDisabled }}
                disabled={selectionDisabled}
                key={place.id}
                onPress={() => selectPlace(place.id)}
                style={({ pressed }) => [
                  styles.placeRow,
                  isSelected && styles.placeSelected,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={styles.placeIcon}>
                  <Icon name={placeIcons[place.kind]} size={22} />
                </View>
                <View style={[ui.flex, ui.compact]}>
                  <Text style={styles.placeTitle}>{place.name}</Text>
                  {!!place.description && <Text style={styles.placeBody}>{place.description}</Text>}
                </View>
                <Icon
                  name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                  size={22}
                  tint={isSelected ? color.rose : color.secondary}
                />
              </Pressable>
            );
          })}
          <Text style={styles.placeBody}>同じ場所で5分以上滞在が重なると、すれ違いとして記録されます。</Text>
        </Card>
  );

  if (adding && places) {
    return <AddPlaceScreen api={api} places={places} onCreated={placeCreated} onCancel={() => setAdding(false)} />;
  }

  return (
    <View style={ui.stack}>
      <Heading title="チェックイン" detail="地図のピンから、今いる場所を選んでください。" />

      {(nearby.length > 0 || (showList && !active ? listPlaces : mapPlaces).some(place => place.id.startsWith('geo-'))) && (
        <View style={styles.attribution}>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.geoapify.com/')}
            style={styles.creditLink}><Text style={styles.creditText}>Powered by Geoapify</Text></Pressable>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
            style={styles.creditLink}><Text style={styles.creditText}>© OpenStreetMap contributors</Text></Pressable>
        </View>
      )}
      {places !== null && (
        <PlaceMap
          places={mapPlaces}
          selectedId={selectedId}
          activeId={active?.placeId ?? null}
          disabled={selectionDisabled}
          palette={color}
          onSelect={selectPlace}
          focusPoint={searchCenter ?? undefined}
          onCenterChange={(latitude, longitude) => { viewport.current = { latitude, longitude }; }}
        />
      )}
      {places !== null && selected && !active && checkInPanel}
      {places !== null && !active && (
        <View style={styles.placeActions}>
          <Action label={searching === 'places' ? '施設を検索しています' : 'この周辺を検索'} icon="map-search-outline"
            tone="secondary" busy={searching === 'places'} disabled={busy || browsingBusy}
            onPress={() => void searchNearby(viewport.current ?? searchCenter ?? places[0] ?? { latitude: 35.050063, longitude: 135.783589 })} />
          <Action label={searching === 'location' ? '現在地を確認しています' : '現在地の周辺'} icon="crosshairs-gps"
            tone="secondary" busy={searching === 'location'} disabled={busy || browsingBusy}
            onPress={() => void searchNearby()} />
        </View>
      )}
      {!!nearbyError && <Notice text={nearbyError} />}
      {selecting && <Text accessibilityRole="status" style={ui.body}>施設を選択しています…</Text>}
      {searchDone && nearby.length === 0 && !searching && !nearbyError && (
        <Text style={ui.body}>この周辺に施設は見つかりませんでした。地図を動かして検索するか、スポットを追加してください。</Text>
      )}

      {active ? (
        <View style={styles.locationPanel}>
          <View pointerEvents="none" style={styles.ringLarge} />
          <View pointerEvents="none" style={styles.ringSmall} />
          <View style={styles.panelLead}>
            <View style={styles.heroIcon}>
              <Icon name="timer-outline" size={30} />
            </View>
            <View style={[ui.flex, ui.compact]}>
              <Text style={styles.panelLabel}>チェックイン中</Text>
              <Text style={styles.panelTitle}>
                {activePlace?.name ?? '選んだ場所'}
              </Text>
            </View>
          </View>
          <View style={styles.timer}>
            <Duration start={active.checkedInAt} />
            <Text style={styles.panelBody}>
              {formatClock(active.checkedInAt)} に開始
            </Text>
          </View>
        </View>
      ) : (
        <Text style={styles.mapDescription}>
          重なるピンは拡大するか一覧から選べます。チェックインは、選んだ地点から{DEFAULT_PLACE_RADIUS_METERS} m以内です。
        </Text>
      )}

      {!!error && <Notice text={error} />}
      {!!notice && <Notice text={notice} success />}
      {!!loadError && <Notice text={loadError} />}
      {!places && !loadError && <Loading />}
      {!!loadError && (
        <Action
          label="再読み込み"
          tone="secondary"
          onPress={() => {
            setLoadError('');
            setReload(value => value + 1);
          }}
        />
      )}

      {!!places && (active ? (
        <Card>
          <Text style={ui.body}>
            場所を離れるときにチェックアウトしてください。{MAX_VISIT_HOURS} 時間を超えた滞在は集計されません。
          </Text>
          {confirmDiscard ? (
            <>
              <Text style={ui.body}>
                すでに場所を離れていた場合は、この滞在を集計から外せます。
              </Text>
              <Action
                label="集計せずに終了する"
                busy={busy}
                onPress={() => {
                  void performVisitOperation({ automatic: false, discard: true });
                }}
              />
              <Action
                label="戻る"
                tone="secondary"
                disabled={busy}
                onPress={() => showDiscardConfirmation(false)}
              />
            </>
          ) : (
            <>
              <Action
                label="チェックアウト"
                icon="logout-variant"
                busy={busy}
                onPress={() => {
                  void performVisitOperation({ automatic: false });
                }}
              />
              <Action
                label="チェックアウトを忘れた場合"
                tone="secondary"
                disabled={busy}
                onPress={() => showDiscardConfirmation(true)}
              />
            </>
          )}
        </Card>
      ) : (!selected && checkInPanel))}
      {!!places && (
        <View style={styles.placeActions}>
          <Action label="スポットを追加" icon="map-marker-plus-outline" tone="secondary" disabled={busy || refreshing || browsingBusy}
            onPress={() => {
              if (operationLocked.current || facilityBusy.current || refreshInProgress.current) return;
              automaticEnabled.current = false;
              resetCounters();
              setError('');
              setNotice('');
              setAdding(true);
            }}
          />
          <Action label="一覧を更新" icon="refresh" tone="secondary" busy={refreshing} disabled={busy || browsingBusy} onPress={() => void refreshPlaces()} />
        </View>
      )}

      <Card>
        <View style={styles.automaticRow}>
          <View style={[ui.flex, ui.compact]}>
            <Text style={ui.subtitle}>自動チェックイン・チェックアウト</Text>
            <Text style={ui.body}>
              この画面を開いている間、選んだ場所への出入りを確認します。
            </Text>
          </View>
          <Switch
            accessibilityLabel="自動チェックイン・チェックアウト"
            disabled={busy || browsingBusy}
            value={automatic}
            onValueChange={setAutomaticEnabled}
          />
        </View>
      </Card>

    </View>
  );
}

const styles = StyleSheet.create({
  attribution: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginVertical: -12 },
  creditLink: { minHeight: 44, justifyContent: 'center' },
  creditText: { color: color.secondary, fontSize: 10, textDecorationLine: 'underline' },
  placeActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  automaticRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mapDescription: {
    color: color.secondary,
    fontSize: 13,
    lineHeight: 21,
  },
  locationPanel: {
    borderRadius: 22,
    borderColor: '#E7C9D1',
    borderWidth: 1,
    backgroundColor: color.soft,
    overflow: 'hidden',
    minHeight: 168,
    gap: 13,
    padding: 20,
    justifyContent: 'center',
  },
  ringLarge: {
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 1,
    borderColor: '#E0B3BE',
    position: 'absolute',
    right: -108,
    top: -75,
  },
  ringSmall: {
    width: 208,
    height: 208,
    borderRadius: 104,
    borderWidth: 1,
    borderColor: '#E0B3BE',
    position: 'absolute',
    right: -94,
    top: -44,
  },
  panelLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  heroIcon: {
    borderRadius: 17,
    backgroundColor: color.paper,
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelLabel: {
    color: color.rose,
    fontWeight: '700',
    fontSize: 12,
  },
  panelTitle: {
    color: color.deep,
    fontSize: 22,
    lineHeight: 31,
    fontWeight: '800',
  },
  panelBody: {
    color: color.secondary,
    fontSize: 13,
    lineHeight: 21,
    maxWidth: 390,
  },
  timer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    flexWrap: 'wrap',
  },
  duration: {
    color: color.deep,
    fontSize: 29,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  placeRow: {
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 11,
    minHeight: 64,
    backgroundColor: color.paper,
  },
  placeSelected: {
    borderColor: color.rose,
    backgroundColor: color.soft,
  },
  placeIcon: {
    width: 39,
    height: 39,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4E3E7',
  },
  placeTitle: {
    color: color.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  placeBody: {
    color: color.secondary,
    fontSize: 12,
  },
});
