/**
 * L3 — GEB
 * Input: 会話の足跡（すれ違った場所・日付・時間帯・二人の置き手紙）、地点一覧、二人のプロフィール。
 * Output: 縁がつながった瞬間の演出、置き手紙の一覧シート、すれ違った場所の略図。
 * Pos: [L2](L2.md) 双方同意の直後とトーク画面で、結縁前後のすれ違いを見せる。
 * Effects/Dependencies: 足跡を表示時・前景復帰時・公開期限に再取得する。AIの共通点は原文の版ごとに別途読み、演出の開始を待たせない。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, AppState, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text,
  useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Footprint, Place, Profile, PublicProfile, TimeBand } from '../shared/contracts';
import { errorText, type EnishiApi } from './api';
import { Action, Avatar, color, Expand, Icon, Label, Loading, Notice, placeIcons, ui, useReducedMotion } from './ui';

const useNativeDriver = Platform.OS !== 'web';
const bandLabels: Record<TimeBand, string> = {
  morning: '朝', midday: '昼ごろ', afternoon: '午後', evening: '夕方', night: '夜',
};
const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
// Resting offsets of the stacked notes; later notes land on top.
const pileRest = [
  { x: -8, y: 0, r: -3 }, { x: 7, y: 0, r: 2.5 }, { x: -2, y: 0, r: -1.5 }, { x: 5, y: 0, r: 2 },
];
const PILE_LIMIT = pileRest.length;
const FIRST_DROP_MS = 450;
const DROP_GAP_MS = 1500;
// Each note first hangs as a tied omikuji slip and comes undone (UNTIE_MS), then drops onto the pile (DROP_MS).
const UNTIE_MS = 1000;
const DROP_MS = 760;
const NOTE_MS = UNTIE_MS + DROP_MS;

export function footprintWhen(footprint: Footprint) {
  const [, month, day] = footprint.localDate.split('-').map(Number);
  const weekday = weekdays[new Date(`${footprint.localDate}T00:00:00Z`).getUTCDay()];
  return `${month}/${day}（${weekday}）${footprint.timeBand ? ` ${bandLabels[footprint.timeBand]}` : ''}`;
}

function countByPlace(footprints: Footprint[]) {
  const counts: Record<string, number> = {};
  for (const footprint of footprints) counts[footprint.placeId] = (counts[footprint.placeId] ?? 0) + 1;
  return counts;
}

function footprintKey(footprint: Footprint) {
  return `${footprint.placeId}-${footprint.localDate}`;
}

function withoutLetters(card: Footprint): Footprint {
  return { ...card, mine: [], theirs: [], summary: null, summaryVersion: undefined };
}

function visibleFootprint(card: Footprint): Footprint {
  return card.expiresAt && Date.parse(card.expiresAt) <= Date.now() ? withoutLetters(card) : card;
}

function useFootprints(api: EnishiApi, id: string, pileOnly = false) {
  const [cards, setCards] = useState<Footprint[] | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const summaries = useRef(new Map<string, string>());
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        setCards(null);
        summaries.current.clear();
      }
      setActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active) return;
    let current = true;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    setError('');
    async function load() {
      const [footprints, locations] = await Promise.all([api.footprints(id), api.places()]);
      if (!current) return;
      setPlaces(locations);
      const versionKey = (card: Footprint) => `${footprintKey(card)}:${card.summaryVersion}`;
      const versions = new Set(footprints.filter(card => card.summaryVersion).map(versionKey));
      for (const key of summaries.current.keys()) {
        if (!versions.has(key)) summaries.current.delete(key);
      }
      const cards = footprints.map(card => visibleFootprint(card.summary === undefined
        ? { ...card, summary: summaries.current.get(versionKey(card)) } : card));
      setCards(cards);
      const next = footprints.reduce((at, card) => card.expiresAt ? Math.min(at, Date.parse(card.expiresAt)) : at, Infinity);
      if (Number.isFinite(next)) {
        // A device clock slightly ahead of the server should hide the text without a tight retry loop.
        const delay = next - Date.now();
        expiry = setTimeout(() => {
          // Clear the previous snapshot even if the subsequent refresh fails.
          setCards(previous => previous?.map(withoutLetters) ?? null);
          setRevision(value => value + 1);
        }, delay > 0 ? delay + 1 : 60000 - Date.now() % 60000);
      }

      const previews = pileOnly ? cards.slice(-PILE_LIMIT) : cards;
      const pending = previews.filter(card => card.summary === undefined && card.summaryVersion
        && card.mine.length > 0 && card.theirs.length > 0);
      async function readSummaries() {
        while (current && pending.length) {
          const card = pending.shift()!;
          const version = card.summaryVersion!;
          if (!visibleFootprint(card).summaryVersion) continue;
          try {
            const { summary } = await api.footprintSummary(id, card, version);
            if (current && summary && visibleFootprint(card).summaryVersion) {
              summaries.current.set(versionKey(card), summary);
              setCards(previous => previous?.map(item => item.placeId === card.placeId
                && item.localDate === card.localDate && item.summaryVersion === version
                ? { ...item, summary } : item) ?? null);
            }
          } catch {
            // A later list refresh can retry if the server still marks this version eligible.
          }
        }
      }
      await Promise.all([readSummaries(), readSummaries()]);
    }
    void load().catch(reason => {
      if (current) setError(errorText(reason));
    });
    return () => { current = false; clearTimeout(expiry); };
  }, [active, api, id, pileOnly, revision]);

  return { footprints: active ? cards : null, places, error, retry: () => setRevision(value => value + 1) };
}

/** Users can add spots anywhere, so the sketch only covers the spots the pair crossed. */
function crossedPlaces(places: Place[], footprints: Footprint[] | null) {
  const ids = new Set(footprints?.map(footprint => footprint.placeId));
  return places.filter(place => ids.has(place.id));
}

/**
 * A to-scale sketch of the spots and their check-in radii, built from place coordinates.
 * The compact form animates each newly crossed spot and leaves the others as faint areas.
 */
export function FootprintMap({ places, counts, height, compact = false, animatePins = false }: {
  places: Place[]; counts: Record<string, number>; height: number; compact?: boolean; animatePins?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const spots = useMemo(() => {
    if (!width || places.length === 0) return [];
    const originLatitude = places.reduce((sum, place) => sum + place.latitude, 0) / places.length;
    const originLongitude = places.reduce((sum, place) => sum + place.longitude, 0) / places.length;
    const metersPerLongitude = 111_320 * Math.cos(originLatitude * Math.PI / 180);
    const points = places.map(place => ({
      place,
      x: (place.longitude - originLongitude) * metersPerLongitude,
      y: (originLatitude - place.latitude) * 110_950,
    }));
    const left = Math.min(...points.map(point => point.x - point.place.radiusMeters));
    const right = Math.max(...points.map(point => point.x + point.place.radiusMeters));
    const top = Math.min(...points.map(point => point.y - point.place.radiusMeters));
    const bottom = Math.max(...points.map(point => point.y + point.place.radiusMeters));
    const padding = 16;
    const scale = Math.min((width - padding * 2) / (right - left), (height - padding * 2) / (bottom - top));
    const offsetX = (width - (right - left) * scale) / 2;
    const offsetY = (height - (bottom - top) * scale) / 2;
    return points.map(point => ({
      place: point.place,
      cx: offsetX + (point.x - left) * scale,
      cy: offsetY + (point.y - top) * scale,
      radius: Math.max(point.place.radiusMeters * scale, 9),
    }));
  }, [width, height, places]);
  const summary = places.filter(place => counts[place.id]).map(place => `${place.name} ${counts[place.id]} 回`).join('、');

  return (
    <View
      style={[styles.map, { height }]}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      accessible accessibilityRole="image"
      accessibilityLabel={summary ? `すれ違った場所：${summary}` : 'すれ違った場所の略図'}
    >
      {spots.map(spot => (
        <MapSpot key={spot.place.id} {...spot} count={counts[spot.place.id] ?? 0} mapHeight={height} compact={compact} animatePins={animatePins} />
      ))}
    </View>
  );
}

function MapSpot({ place, cx, cy, radius, count, mapHeight, compact, animatePins }: {
  place: Place; cx: number; cy: number; radius: number; count: number; mapHeight: number; compact: boolean; animatePins: boolean;
}) {
  const lift = useRef(new Animated.Value(0)).current;
  const crossed = count > 0;
  useEffect(() => {
    if (!animatePins || count === 0) return;
    lift.setValue(0);
    Animated.timing(lift, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver }).start();
  }, [animatePins, count, lift]);
  const translateY = lift.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, -8, 0] });
  const labelTop = cy + 20 > mapHeight ? cy - 42 : cy + 2;
  const area = (
    <View
      pointerEvents="none"
      style={[styles.area, crossed && styles.areaCrossed, {
        left: cx - radius, top: cy - radius, width: radius * 2, height: radius * 2, borderRadius: radius,
      }]}
    />
  );
  if (compact && !crossed) return area;

  return (
    <>
      {area}
      <Animated.View pointerEvents="none" style={[styles.pin, { left: cx - 11, top: cy - 22, transform: [{ translateY }] }]}>
        <Icon name="map-marker" size={22} tint={crossed ? color.rose : color.muted} />
      </Animated.View>
      {crossed && <Text style={[styles.badge, { left: cx + 9, top: cy - 30 }]}>{count}回</Text>}
      <Text numberOfLines={1} style={[styles.mapLabel, crossed && styles.mapLabelCrossed, { left: cx - 60, top: labelTop }]}>
        {place.name}
      </Text>
    </>
  );
}

function NoteLines({ who, lines }: { who: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <View style={styles.line}>
      <Text style={styles.who}>{who}</Text>
      <View style={styles.lines}>
        {lines.map((line, index) => <Text selectable key={index} style={styles.said}>{line}</Text>)}
      </View>
    </View>
  );
}

function NoteCard({ footprint, place, partnerName, flat = false, expanded = false, onToggle }: {
  footprint: Footprint; place?: Place; partnerName: string; flat?: boolean; expanded?: boolean; onToggle?: () => void;
}) {
  const hasLetters = footprint.mine.length > 0 || footprint.theirs.length > 0;
  // 原文を閉じる動きが終わるまで、開いたときの構成を保つ。
  const [opened, setOpened] = useState(expanded);
  if (expanded && !opened) setOpened(true);
  const heading = (
    <>
      {!flat && <View style={styles.tape} />}
      <View style={styles.noteHead}>
        <View style={styles.notePlace}>
          <Icon name={place ? placeIcons[place.kind] : 'map-marker-outline'} size={16} />
          <Text numberOfLines={1} style={styles.notePlaceText}>{place?.name ?? 'すれ違った場所'}</Text>
        </View>
        <View style={styles.noteDate}>
          <Text style={styles.noteWhen}>{footprintWhen(footprint)}</Text>
          {hasLetters && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} />}
        </View>
      </View>
      {footprint.mine.length > 0 && footprint.theirs.length > 0 && !!footprint.summary && (
        <Text style={styles.summary}><Text style={styles.aiLabel}>AIの共通点　</Text>{footprint.summary}</Text>
      )}
    </>
  );
  const style = [styles.note, flat ? styles.noteFlat : styles.notePaper];
  if (!hasLetters || !onToggle) return <View style={style}>{heading}</View>;
  const toggle = (
    <Pressable style={opened ? styles.expandedHead : style} accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={`${footprintWhen(footprint)} ${place?.name ?? 'すれ違った場所'}・置き手紙の原文を${expanded ? '閉じる' : '読む'}`}
      accessibilityHint={footprint.summary ? `AIの共通点。${footprint.summary}` : undefined}
      onPress={onToggle}>{heading}</Pressable>
  );
  if (!opened) return toggle;
  return <View style={[style, styles.noteOpened]}>
    {toggle}
    <Expand open={expanded} onClosed={() => setOpened(false)}>
      <View style={styles.noteBody}>
        <NoteLines who={partnerName} lines={footprint.theirs} />
        <NoteLines who="あなた" lines={footprint.mine} />
      </View>
    </Expand>
  </View>;
}

function FallingNote({ index, covered, instant, onLanded, children }: {
  index: number; covered: boolean; instant: boolean; onLanded: () => void; children: ReactNode;
}) {
  const rest = pileRest[index];
  const progress = useRef(new Animated.Value(instant ? 1 : 0)).current;
  const landed = useRef(onLanded);
  landed.current = onLanded;
  useEffect(() => {
    if (instant) {
      progress.stopAnimation();
      progress.setValue(1);
      return;
    }
    // 0–0.55: the knot loosens and the slip opens out; 0.55–1: it drops onto the pile.
    const run = Animated.sequence([
      Animated.timing(progress, { toValue: 0.55, duration: UNTIE_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver }),
      Animated.timing(progress, { toValue: 1, duration: DROP_MS, easing: Easing.bezier(0.22, 0.8, 0.3, 1), useNativeDriver }),
    ]);
    run.start(({ finished }) => { if (finished) landed.current(); });
    return () => run.stop();
  }, [instant, progress]);
  const at = (input: number[], output: number[] | string[]) =>
    progress.interpolate({ inputRange: input, outputRange: output as number[], extrapolate: 'clamp' });
  const translateY = at([0, 0.55, 0.86, 1], [-110, -110, rest.y + 8, rest.y]);
  const rotate = at([0, 0.1, 0.2, 0.55, 0.86, 1], ['0deg', '-4deg', '3deg', `${rest.r + 10}deg`, `${rest.r - 2}deg`, `${rest.r}deg`]);
  const opacity = at([0, 0.08], [0, 1]);
  // Folded into a narrow strip; it opens across, then down, into the note.
  const scaleX = at([0, 0.2, 0.38], [0.13, 0.13, 1]);
  const scaleY = at([0, 0.32, 0.5], [1.25, 1.25, 1]);

  return (
    <View pointerEvents="box-none" style={[styles.noteSlot, covered && styles.coveredSlot]}>
      <Animated.View style={[styles.fallingNote, { opacity, transform: [{ translateX: rest.x }, { translateY }, { rotate }] }]}>
        <Animated.View pointerEvents="none" style={[styles.slipThread, { opacity: at([0, 0.2, 0.3], [1, 1, 0]) }]} />
        <Animated.View style={{ transform: [{ scaleX }, { scaleY }] }}>
          {children}
          <Animated.View pointerEvents="none" style={[styles.slipCover, { opacity: at([0, 0.34, 0.48], [1, 1, 0]) }]}>
            {[0.25, 0.5, 0.75].map(line => <View key={line} style={[styles.slipCrease, { top: `${line * 100}%` }]} />)}
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.slipBand, {
            opacity: at([0, 0.1, 0.22], [1, 1, 0]), transform: [{ scaleX: at([0.1, 0.22], [1, 1.6]) }, { scaleY: at([0.1, 0.22], [1, 0.5]) }],
          }]} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/**
 * The moment both people have agreed: notes from the stays they shared arrive one by one as tied omikuji slips,
 * come undone and land on the pile,
 * the crossed spots light up, then the existing "縁がつながりました" wording appears.
 */
export function MatchMoment({ api, id, me, partner, onOpenChat, onOpenFootprints }: {
  api: EnishiApi; id: string; me: PublicProfile; partner: PublicProfile;
  onOpenChat: () => void; onOpenFootprints: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { footprints, places, error } = useFootprints(api, id, true);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [dropped, setDropped] = useState(0);
  const [landed, setLanded] = useState(0);
  const [instant, setInstant] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reveal = useRef(new Animated.Value(0)).current;
  const skipped = useRef(false);
  const pile = useMemo(() => footprints?.slice(-PILE_LIMIT) ?? [], [footprints]);
  const readyCount = footprints ? pile.length : error ? 0 : null;
  const selected = pile.find(card => footprintKey(card) === selectedKey);
  const earlier = (footprints?.length ?? 0) - pile.length;
  const placeById = useMemo(() => new Map(places.map(place => [place.id, place])), [places]);
  const shown = footprints ? earlier + landed : 0;
  const counts = useMemo(() => countByPlace(footprints?.slice(0, shown) ?? []), [footprints, shown]);
  const mapPlaces = useMemo(() => crossedPlaces(places, footprints), [places, footprints]);

  function clearTimers() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  function finish(count: number) {
    clearTimers();
    setInstant(true);
    setDropped(count);
    setLanded(count);
    setRevealed(true);
  }

  useEffect(() => {
    if (readyCount === null) return;
    let cancelled = false;
    const count = readyCount;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(reduce => {
      if (cancelled) return;
      if (reduce || skipped.current || count === 0) {
        finish(count);
        return;
      }
      for (let index = 0; index < count; index++) {
        timers.current.push(setTimeout(() => setDropped(index + 1), FIRST_DROP_MS + index * DROP_GAP_MS));
      }
      timers.current.push(setTimeout(() => setRevealed(true), FIRST_DROP_MS + (count - 1) * DROP_GAP_MS + NOTE_MS + 420));
    });
    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [readyCount]);

  useEffect(() => {
    if (!revealed) return;
    if (instant) {
      reveal.setValue(1);
      return;
    }
    Animated.timing(reveal, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver }).start();
  }, [revealed, instant, reveal]);

  const range = (from: number, to: number, output: [number, number]) =>
    reveal.interpolate({ inputRange: [from, to], outputRange: output, extrapolate: 'clamp' });
  const showMap = windowHeight >= 700 && mapPlaces.length > 0;

  return (
    <Modal visible animationType="none" onRequestClose={selected ? () => setSelectedKey(null) : onOpenChat} statusBarTranslucent>
      <View style={[styles.moment, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 20 }]}>
        <View pointerEvents="none" style={styles.ringLarge} />
        <View pointerEvents="none" style={styles.ringSmall} />
        <ScrollView style={[ui.flex, selected && styles.detailHidden]} contentContainerStyle={styles.momentInner}>
          {!revealed && (
            <Pressable
              accessibilityRole="button" accessibilityLabel="演出をスキップ"
              onPress={() => { skipped.current = true; finish(pile.length); }} style={styles.skip}
            >
              <Text style={styles.skipLabel}>スキップ</Text>
            </Pressable>
          )}
          {showMap && (
            <View style={styles.momentMap}>
              <Text style={styles.momentLabel}>すれ違った場所</Text>
              <FootprintMap places={mapPlaces} counts={counts} height={104} compact animatePins={!instant} />
            </View>
          )}
          <View style={styles.pile}>
            {!footprints && !error && <Loading />}
            {pile.slice(0, dropped).map((footprint, index) => (
              <FallingNote
                key={footprintKey(footprint)} index={index} covered={index < dropped - 1} instant={instant}
                onLanded={() => setLanded(value => Math.max(value, index + 1))}
              >
                <NoteCard footprint={footprint} place={placeById.get(footprint.placeId)} partnerName={partner.nickname}
                  onToggle={() => setSelectedKey(footprintKey(footprint))} />
              </FallingNote>
            ))}
          </View>
          <View style={[styles.tally, shown === 0 && styles.invisible]} accessibilityLiveRegion="polite">
            <Label>{shown} 回すれ違いました</Label>
          </View>
          <View
            style={styles.result} pointerEvents={revealed ? 'auto' : 'none'}
            accessibilityElementsHidden={!revealed} importantForAccessibility={revealed ? 'auto' : 'no-hide-descendants'}
          >
            <Animated.View style={[styles.pair, { opacity: range(0, 0.45, [0, 1]) }]}>
              <Avatar nickname={me.nickname} placeKind={me.frequentPlaceKind} size={48} />
              <Animated.View style={{ transform: [{ scale: reveal.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.4, 1.15, 1] }) }] }}>
                <Icon name="infinity" size={42} />
              </Animated.View>
              <Avatar nickname={partner.nickname} placeKind={partner.frequentPlaceKind} size={48} />
            </Animated.View>
            <Animated.Text
              accessibilityRole="header"
              style={[styles.resultTitle, { opacity: range(0.3, 0.75, [0, 1]), transform: [{ translateY: range(0.3, 0.75, [8, 0]) }] }]}
            >
              縁がつながりました
            </Animated.Text>
            <Animated.View style={[styles.actions, { opacity: range(0.6, 1, [0, 1]) }]}>
              <Action label="トークを開く" icon="chat-outline" onPress={onOpenChat} />
              <Action label="二人の足跡を見る" icon="map-marker-outline" tone="secondary" onPress={onOpenFootprints} />
            </Animated.View>
          </View>
        </ScrollView>
        {selected && <ScrollView contentContainerStyle={styles.detailBody}>
          <Action label="演出に戻る" icon="arrow-left" tone="secondary" onPress={() => setSelectedKey(null)} />
          <NoteCard flat expanded footprint={selected} place={placeById.get(selected.placeId)} partnerName={partner.nickname}
            onToggle={() => setSelectedKey(null)} />
        </ScrollView>}
      </View>
    </Modal>
  );
}

/** Bottom sheet listing every counted encounter with the notes left on the overlapping stays. */
export function FootprintsSheet({ api, id, partner, onClose }: {
  api: EnishiApi; id: string; partner: Profile; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { footprints, places, error, retry } = useFootprints(api, id);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const placeById = useMemo(() => new Map(places.map(place => [place.id, place])), [places]);
  const counts = useMemo(() => countByPlace(footprints ?? []), [footprints]);
  const mapPlaces = useMemo(() => crossedPlaces(places, footprints), [places, footprints]);
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const motion = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const closing = useRef(false);

  // 背景は暗くなるだけにして、シートだけを下からせり上げる。閉じるときは逆に動かしてから外す。
  useEffect(() => {
    if (reduce) return;
    const animation = Animated.timing(motion, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver });
    animation.start();
    return () => animation.stop();
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (reduce) {
      onClose();
      return;
    }
    Animated.timing(motion, { toValue: 0, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver }).start(() => onClose());
  }

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Animated.View style={[styles.backdrop, { opacity: motion }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="二人の足跡を閉じる" onPress={close} />
        </Animated.View>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom }, {
          transform: [{ translateY: motion.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        }]}>
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <View style={[ui.flex, styles.sheetHeading]}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>二人の足跡</Text>
              <Text style={styles.sheetDetail}>{partner.nickname}とすれ違った場所と、そのとき二人が残した置き手紙です。</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={close} style={styles.close}>
              <Icon name="close" size={22} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {!!error && <Notice text={error} />}
            {!!error && <Action label="再読み込み" tone="secondary" onPress={retry} />}
            {!error && !footprints && <Loading />}
            {!!footprints && (
              <>
                <View style={styles.mapCard}>
                  <FootprintMap places={mapPlaces} counts={counts} height={150} />
                  <View style={ui.between}>
                    <Text style={styles.caption}>すれ違った場所の略図</Text>
                    <Text style={styles.caption}>すれ違った場所 {Object.keys(counts).length} か所</Text>
                  </View>
                </View>
                <Text style={styles.timelineLabel}>すれ違い {footprints.length} 回</Text>
                {footprints.map(footprint => (
                  <NoteCard
                    key={footprintKey(footprint)} flat footprint={footprint}
                    place={placeById.get(footprint.placeId)} partnerName={partner.nickname}
                    expanded={expandedKey === footprintKey(footprint)}
                    onToggle={() => setExpandedKey(current => current === footprintKey(footprint) ? null : footprintKey(footprint))}
                  />
                ))}
                <Text style={styles.footnote}>
                  原文はカードをタップすると読めます。公開期間は投稿から7日間です。削除や公開終了後も、すれ違いの日付と場所は残ります。
                </Text>
              </>
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', position: 'relative' },
  area: {
    position: 'absolute', borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.muted,
    backgroundColor: 'rgba(205, 186, 190, 0.12)',
  },
  areaCrossed: { borderStyle: 'solid', borderColor: '#D9A9B5', backgroundColor: 'rgba(156, 48, 73, 0.08)' },
  pin: { position: 'absolute', width: 22, height: 22 },
  badge: {
    position: 'absolute', overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9,
    backgroundColor: color.deep, color: color.white, fontSize: 10, fontWeight: '800',
  },
  mapLabel: {
    position: 'absolute', width: 120, textAlign: 'center', color: color.secondary, fontSize: 11, fontWeight: '700',
  },
  mapLabelCrossed: { color: color.deep },

  note: { gap: 10, borderWidth: 1, borderColor: color.line },
  notePaper: {
    width: '100%', minHeight: 74, paddingTop: 14, paddingBottom: 14, paddingHorizontal: 16, borderRadius: 6, backgroundColor: color.paper,
    shadowColor: color.ink, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 10 },
  },
  noteFlat: { padding: 14, borderRadius: 14, backgroundColor: color.white },
  tape: {
    position: 'absolute', top: -9, alignSelf: 'center', width: 64, height: 18, borderRadius: 2,
    backgroundColor: 'rgba(156, 48, 73, 0.16)', transform: [{ rotate: '-2deg' }],
  },
  noteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  expandedHead: { gap: 10 },
  // 開閉中も見出しと原文の間隔が跳ねないよう、間隔は伸び縮みする側に持たせる。
  noteOpened: { gap: 0 },
  noteBody: { gap: 10, paddingTop: 10 },
  notePlace: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  notePlaceText: { color: color.deep, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  noteWhen: { color: color.secondary, fontSize: 12, fontVariant: ['tabular-nums'] },
  noteDate: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  summary: { color: color.ink, fontSize: 14, lineHeight: 21 },
  aiLabel: { color: color.deep, fontSize: 12, fontWeight: '700' },
  line: { gap: 3 },
  who: { color: color.secondary, fontSize: 12, fontWeight: '700' },
  lines: { gap: 4 },
  said: { color: color.ink, fontSize: 15, lineHeight: 23 },

  moment: { flex: 1, paddingHorizontal: 20, backgroundColor: color.paper, overflow: 'hidden' },
  ringLarge: {
    position: 'absolute', right: -230, bottom: -150, width: 440, height: 440, borderRadius: 220,
    borderWidth: 1, borderColor: color.line,
  },
  ringSmall: {
    position: 'absolute', right: -160, bottom: -80, width: 300, height: 300, borderRadius: 150,
    borderWidth: 1, borderColor: color.line,
  },
  momentInner: { flexGrow: 1, width: '100%', maxWidth: 460, alignSelf: 'center', gap: 10, paddingTop: 20 },
  detailHidden: { display: 'none' },
  detailBody: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingVertical: 14, gap: 14 },
  skip: { position: 'absolute', top: 0, right: 0, zIndex: 3, paddingVertical: 4, paddingHorizontal: 10 },
  skipLabel: { color: color.secondary, fontSize: 13, fontWeight: '700' },
  momentMap: { zIndex: 2, gap: 2, backgroundColor: color.paper },
  momentLabel: { color: color.secondary, fontSize: 12, fontWeight: '700' },
  pile: { flexGrow: 1, minHeight: 150, paddingVertical: 18, justifyContent: 'center', zIndex: 1 },
  noteSlot: {
    alignItems: 'center', paddingHorizontal: 12,
  },
  coveredSlot: { height: 48 },
  fallingNote: { flexShrink: 0, width: '100%', maxWidth: 320 },
  // The red thread the folded slip hangs from, the paper covering it while folded, and the band of its knot.
  slipThread: { position: 'absolute', top: -80, height: 84, left: '50%', marginLeft: -1.25, width: 2.5, backgroundColor: '#C0242F' },
  slipCover: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 4, backgroundColor: '#F3EBDA',
    borderWidth: 1, borderColor: '#DCCDAE',
  },
  slipCrease: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: '#DCCDAE' },
  slipBand: {
    position: 'absolute', top: '12%', left: '-45%', right: '-45%', height: 16, borderRadius: 5,
    backgroundColor: '#E9DCC0', borderWidth: 1, borderColor: '#C9B48C',
  },
  tally: { alignSelf: 'center' },
  invisible: { opacity: 0 },
  result: { alignItems: 'center', gap: 10, zIndex: 2 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resultTitle: { color: color.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  actions: { width: '100%', gap: 10, marginTop: 4 },

  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(50, 29, 34, 0.32)' },
  sheet: {
    height: '88%', width: '100%', maxWidth: 560, alignSelf: 'center',
    borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: color.background,
  },
  grabber: { width: 40, height: 4, borderRadius: 2, marginTop: 8, alignSelf: 'center', backgroundColor: color.line },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 10, paddingBottom: 12, paddingLeft: 16, paddingRight: 10 },
  sheetHeading: { gap: 4 },
  sheetTitle: { color: color.ink, fontSize: 20, fontWeight: '800' },
  sheetDetail: { color: color.secondary, fontSize: 13, lineHeight: 20 },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  mapCard: { gap: 6, padding: 12, borderWidth: 1, borderColor: color.line, borderRadius: 18, backgroundColor: color.white },
  caption: { color: color.secondary, fontSize: 11 },
  timelineLabel: { marginTop: 6, color: color.secondary, fontSize: 12, fontWeight: '700' },
  footnote: { marginTop: 4, color: color.secondary, fontSize: 11.5, lineHeight: 19 },
});
