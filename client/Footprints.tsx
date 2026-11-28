/**
 * L3 — GEB
 * Input: 会話の足跡（すれ違った場所・日付・時間帯・二人の置き手紙）、地点一覧、二人のプロフィール。
 * Output: 縁がつながった瞬間の演出、置き手紙の一覧シート、すれ違った場所の略図。
 * Pos: [L2](L2.md) 双方同意の直後とトーク画面で、知り合う前のすれ違いを見せる。
 * Effects/Dependencies: React Native の Animated と Modal で描画する。通信は呼び出し側が行う。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text,
  useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Footprint, Place, Profile, TimeBand } from '../shared/contracts';
import { Action, Avatar, color, Icon, Label, Loading, Notice, placeIcons, ui } from './ui';

const useNativeDriver = Platform.OS !== 'web';
const bandLabels: Record<TimeBand, string> = {
  morning: '朝', midday: '昼ごろ', afternoon: '午後', evening: '夕方', night: '夜',
};
const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
// Resting offsets of the stacked notes; later notes land on top.
const pileRest = [
  { x: -10, y: -18, r: -5 }, { x: 9, y: 0, r: 3.5 }, { x: -2, y: 16, r: -1.5 }, { x: 6, y: 30, r: 2.5 },
];
const PILE_LIMIT = pileRest.length;
const FIRST_DROP_MS = 450;
const DROP_GAP_MS = 900;
const DROP_MS = 760;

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

/** Users can add spots anywhere, so the sketch only covers the spots the pair crossed. */
function crossedPlaces(places: Place[], footprints: Footprint[] | null) {
  const ids = new Set(footprints?.map(footprint => footprint.placeId));
  return places.filter(place => ids.has(place.id));
}

/**
 * A to-scale sketch of the spots and their check-in radii, built from place coordinates.
 * The compact form animates each newly crossed spot and leaves the others as faint areas.
 */
export function FootprintMap({ places, counts, height, compact = false }: {
  places: Place[]; counts: Record<string, number>; height: number; compact?: boolean;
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
        <MapSpot key={spot.place.id} {...spot} count={counts[spot.place.id] ?? 0} mapHeight={height} compact={compact} />
      ))}
    </View>
  );
}

function MapSpot({ place, cx, cy, radius, count, mapHeight, compact }: {
  place: Place; cx: number; cy: number; radius: number; count: number; mapHeight: number; compact: boolean;
}) {
  const lift = useRef(new Animated.Value(0)).current;
  const crossed = count > 0;
  useEffect(() => {
    if (!compact || count === 0) return;
    lift.setValue(0);
    Animated.timing(lift, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver }).start();
  }, [compact, count, lift]);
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
  return (
    <View style={styles.line}>
      <Text numberOfLines={1} style={styles.who}>{who}</Text>
      <View style={[ui.flex, styles.lines]}>
        {lines.length
          ? lines.map((line, index) => <Text key={index} style={styles.said}>{line}</Text>)
          : <Text style={styles.missing}>置き手紙なし</Text>}
      </View>
    </View>
  );
}

function NoteCard({ footprint, place, partnerName, flat = false }: {
  footprint: Footprint; place?: Place; partnerName: string; flat?: boolean;
}) {
  return (
    <View style={[styles.note, flat ? styles.noteFlat : styles.notePaper]}>
      {!flat && <View style={styles.tape} />}
      <View style={styles.noteHead}>
        <View style={styles.notePlace}>
          <Icon name={place ? placeIcons[place.kind] : 'map-marker-outline'} size={16} />
          <Text numberOfLines={1} style={styles.notePlaceText}>{place?.name ?? 'すれ違った場所'}</Text>
        </View>
        <Text style={styles.noteWhen}>{footprintWhen(footprint)}</Text>
      </View>
      <NoteLines who={partnerName} lines={footprint.theirs} />
      <NoteLines who="あなた" lines={footprint.mine} />
    </View>
  );
}

function FallingNote({ index, instant, onLanded, children }: {
  index: number; instant: boolean; onLanded: () => void; children: ReactNode;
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
    const drop = Animated.timing(progress, {
      toValue: 1, duration: DROP_MS, easing: Easing.bezier(0.22, 0.8, 0.3, 1), useNativeDriver,
    });
    drop.start(({ finished }) => { if (finished) landed.current(); });
    return () => drop.stop();
  }, [instant, progress]);
  const translateY = progress.interpolate({ inputRange: [0, 0.72, 1], outputRange: [-220, rest.y + 8, rest.y] });
  const rotate = progress.interpolate({
    inputRange: [0, 0.72, 1], outputRange: [`${rest.r + 14}deg`, `${rest.r - 2}deg`, `${rest.r}deg`],
  });
  const opacity = progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });

  return (
    <View pointerEvents="none" style={styles.noteSlot}>
      <Animated.View style={[styles.fallingNote, { opacity, transform: [{ translateX: rest.x }, { translateY }, { rotate }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

/**
 * The moment both people have agreed: notes from the stays they shared land one by one,
 * the crossed spots light up, then the existing "縁がつながりました" wording appears.
 */
export function MatchMoment({ me, partner, footprints, places, onOpenChat, onOpenFootprints }: {
  me: Profile; partner: Profile; footprints: Footprint[] | null; places: Place[];
  onOpenChat: () => void; onOpenFootprints: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [dropped, setDropped] = useState(0);
  const [landed, setLanded] = useState(0);
  const [instant, setInstant] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reveal = useRef(new Animated.Value(0)).current;
  const pile = useMemo(() => footprints?.slice(-PILE_LIMIT) ?? [], [footprints]);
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
    if (!footprints) return;
    let cancelled = false;
    const count = Math.min(footprints.length, PILE_LIMIT);
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(reduce => {
      if (cancelled) return;
      if (reduce || count === 0) {
        finish(count);
        return;
      }
      for (let index = 0; index < count; index++) {
        timers.current.push(setTimeout(() => setDropped(index + 1), FIRST_DROP_MS + index * DROP_GAP_MS));
      }
      timers.current.push(setTimeout(() => setRevealed(true), FIRST_DROP_MS + (count - 1) * DROP_GAP_MS + DROP_MS + 420));
    });
    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [footprints]);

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
    <Modal visible animationType="fade" onRequestClose={onOpenChat} statusBarTranslucent>
      <View style={[styles.moment, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 20 }]}>
        <View pointerEvents="none" style={styles.ringLarge} />
        <View pointerEvents="none" style={styles.ringSmall} />
        <View style={styles.momentInner}>
          {!revealed && (
            <Pressable
              accessibilityRole="button" accessibilityLabel="演出をスキップ"
              onPress={() => finish(pile.length)} style={styles.skip}
            >
              <Text style={styles.skipLabel}>スキップ</Text>
            </Pressable>
          )}
          {showMap && (
            <View style={styles.momentMap}>
              <Text style={styles.momentLabel}>すれ違った場所</Text>
              <FootprintMap places={mapPlaces} counts={counts} height={104} compact />
            </View>
          )}
          <View style={styles.pile}>
            {!footprints && <Loading />}
            {pile.slice(0, dropped).map((footprint, index) => (
              <FallingNote
                key={footprintKey(footprint)} index={index} instant={instant}
                onLanded={() => setLanded(value => Math.max(value, index + 1))}
              >
                <NoteCard footprint={footprint} place={placeById.get(footprint.placeId)} partnerName={partner.nickname} />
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
              <Avatar nickname={me.nickname} size={48} />
              <Animated.View style={{ transform: [{ scale: reveal.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0.4, 1.15, 1] }) }] }}>
                <Icon name="infinity" size={42} />
              </Animated.View>
              <Avatar nickname={partner.nickname} size={48} />
            </Animated.View>
            <Animated.Text
              accessibilityRole="header"
              style={[styles.resultTitle, { opacity: range(0.3, 0.75, [0, 1]), transform: [{ translateY: range(0.3, 0.75, [8, 0]) }] }]}
            >
              縁がつながりました
            </Animated.Text>
            <Animated.View style={[styles.actions, { opacity: range(0.6, 1, [0, 1]) }]}>
              <Action label="トークを開く" icon="chat-outline" onPress={onOpenChat} />
              <Action label="置き手紙を見る" icon="email-outline" tone="secondary" onPress={onOpenFootprints} />
            </Animated.View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Bottom sheet listing every counted encounter with the notes left on the overlapping stays. */
export function FootprintsSheet({ visible, partner, footprints, places, error, onRetry, onClose }: {
  visible: boolean; partner: Profile; footprints: Footprint[] | null; places: Place[];
  error: string; onRetry: () => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const placeById = useMemo(() => new Map(places.map(place => [place.id, place])), [places]);
  const counts = useMemo(() => countByPlace(footprints ?? []), [footprints]);
  const mapPlaces = useMemo(() => crossedPlaces(places, footprints), [places, footprints]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="置き手紙を閉じる" onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
          <View style={styles.grabber} />
          <View style={styles.sheetHead}>
            <View style={[ui.flex, styles.sheetHeading]}>
              <Text accessibilityRole="header" style={styles.sheetTitle}>置き手紙</Text>
              <Text style={styles.sheetDetail}>{partner.nickname}とすれ違った場所と、そのとき二人が残した置き手紙です。</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={onClose} style={styles.close}>
              <Icon name="close" size={22} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody}>
            {!!error && <Notice text={error} />}
            {!!error && <Action label="再読み込み" tone="secondary" onPress={onRetry} />}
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
                <Text style={styles.timelineLabel}>知り合う前の {footprints.length} 回</Text>
                {footprints.map(footprint => (
                  <NoteCard
                    key={footprintKey(footprint)} flat footprint={footprint}
                    place={placeById.get(footprint.placeId)} partnerName={partner.nickname}
                  />
                ))}
                <Text style={styles.footnote}>
                  二人の滞在が重なっていた間に、その場所へ投稿した置き手紙だけを表示します。削除した置き手紙は表示されません。時刻は時間帯までにしています。
                </Text>
              </>
            )}
          </ScrollView>
        </View>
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
    width: '100%', paddingTop: 18, paddingBottom: 14, paddingHorizontal: 16, borderRadius: 6, backgroundColor: color.paper,
    shadowColor: color.ink, shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 10 },
  },
  noteFlat: { padding: 14, borderRadius: 14, backgroundColor: color.white },
  tape: {
    position: 'absolute', top: -9, alignSelf: 'center', width: 64, height: 18, borderRadius: 2,
    backgroundColor: 'rgba(156, 48, 73, 0.16)', transform: [{ rotate: '-2deg' }],
  },
  noteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  notePlace: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  notePlaceText: { color: color.deep, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  noteWhen: { color: color.secondary, fontSize: 12, fontVariant: ['tabular-nums'] },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  who: { width: 48, paddingTop: 2, color: color.secondary, fontSize: 11, fontWeight: '700' },
  lines: { gap: 4 },
  said: { color: color.ink, fontSize: 15, lineHeight: 23 },
  missing: { color: color.secondary, fontSize: 12, lineHeight: 20 },

  moment: { flex: 1, paddingHorizontal: 20, backgroundColor: color.paper, overflow: 'hidden' },
  ringLarge: {
    position: 'absolute', right: -230, bottom: -150, width: 440, height: 440, borderRadius: 220,
    borderWidth: 1, borderColor: color.line,
  },
  ringSmall: {
    position: 'absolute', right: -160, bottom: -80, width: 300, height: 300, borderRadius: 150,
    borderWidth: 1, borderColor: color.line,
  },
  momentInner: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', gap: 10 },
  skip: { position: 'absolute', top: -6, right: -8, zIndex: 3, paddingVertical: 8, paddingHorizontal: 10 },
  skipLabel: { color: color.secondary, fontSize: 13, fontWeight: '700' },
  momentMap: { zIndex: 2, gap: 2, backgroundColor: color.paper },
  momentLabel: { color: color.secondary, fontSize: 12, fontWeight: '700' },
  pile: { flex: 1, minHeight: 190, zIndex: 1 },
  noteSlot: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12,
  },
  fallingNote: { width: '100%', maxWidth: 290 },
  tally: { alignSelf: 'center' },
  invisible: { opacity: 0 },
  result: { alignItems: 'center', gap: 10, zIndex: 2 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resultTitle: { color: color.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  actions: { width: '100%', gap: 10, marginTop: 4 },

  sheetRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(50, 29, 34, 0.32)' },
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
