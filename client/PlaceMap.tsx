/**
 * L3 — GEB
 * Input: 公開地点、選択中・滞在中の地点、共通 UI の色と地点選択操作。
 * Output: iOS・Android のネイティブ地図、地点ピンとチェックイン半径。
 * Pos: [L2](L2.md) チェックイン地図のネイティブ実装。Web は PlaceMap.web.tsx を使う。
 * Effects/Dependencies: react-native-maps の標準プロバイダーを使う。現在地の取得・チェックインは親画面が担当する。
 */
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';
import type { PlaceMapProps } from './PlaceMap.types';
import { Icon, useReducedMotion } from './ui';

const edgePadding = { top: 80, right: 44, bottom: 48, left: 44 };

export default function PlaceMap({ places, selectedId, activeId, disabled, palette, onSelect, onPick, draft, focusPoint, onCenterChange }: PlaceMapProps) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const reduce = useReducedMotion();
  const centered = useRef(false);
  const followingSelection = useRef(false);
  const focusedId = activeId ?? selectedId;
  const locked = disabled || activeId !== null;
  const first = draft ?? focusPoint ?? places[0] ?? { latitude: 35.050063, longitude: 135.783589 };

  function showAll() {
    const points = draft ? [...places, draft] : places;
    if (!ready || points.length === 0) return;
    followingSelection.current = false;
    if (points.length === 1) {
      map.current?.animateToRegion({ latitude: points[0].latitude, longitude: points[0].longitude, latitudeDelta: 0.0016, longitudeDelta: 0.0016 }, 0);
    } else {
      map.current?.fitToCoordinates(points.map(({ latitude, longitude }) => ({ latitude, longitude })), { edgePadding, animated: false });
    }
  }

  useEffect(() => {
    if (!ready) return;
    const selected = draft ?? places.find(place => place.id === focusedId) ?? focusPoint;
    if (selected) {
      followingSelection.current = true;
      onCenterChange?.(selected.latitude, selected.longitude);
      // 地図を開いた直後はすぐに合わせ、その後の選択や登録位置の変更はなめらかに移動する。
      map.current?.animateToRegion({
        latitude: selected.latitude, longitude: selected.longitude,
        latitudeDelta: focusedId || draft ? 0.0016 : 0.012, longitudeDelta: focusedId || draft ? 0.0016 : 0.012,
      }, centered.current && !reduce ? 450 : 0);
      centered.current = true;
    } else {
      showAll();
    }
  }, [places, focusedId, ready, draft?.latitude, draft?.longitude, focusPoint?.latitude, focusPoint?.longitude]);

  return (
    <View style={[styles.container, { backgroundColor: palette.soft, borderColor: palette.line }]}>
      <MapView
        ref={map} style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: first.latitude, longitude: first.longitude, latitudeDelta: 0.004, longitudeDelta: 0.006 }}
        onMapReady={() => setReady(true)}
        onTouchStart={() => { followingSelection.current = false; }}
        onRegionChangeComplete={(region, details) => {
          // A completion from a superseded camera animation can arrive after the new target.
          if (details?.isGesture) followingSelection.current = false;
          if (!followingSelection.current) onCenterChange?.(region.latitude, region.longitude);
        }}
        onPress={event => { if (onPick && !locked) void onPick(event.nativeEvent.coordinate.latitude, event.nativeEvent.coordinate.longitude); }}
        onLongPress={event => { if (onPick && !locked) void onPick(event.nativeEvent.coordinate.latitude, event.nativeEvent.coordinate.longitude); }}
        loadingEnabled loadingBackgroundColor={palette.soft} loadingIndicatorColor={palette.rose}
        userInterfaceStyle="light" rotateEnabled={false} pitchEnabled={false}
        showsCompass={false} showsMyLocationButton={false} toolbarEnabled={false} moveOnMarkerPress={false}
      >
        {places.map(place => {
          const selected = place.id === focusedId;
          const tint = place.id === activeId ? palette.sage : selected ? palette.deep : palette.rose;
          return (
            <Fragment key={place.id}>
              <Circle center={place} radius={place.radiusMeters} strokeColor={tint}
                fillColor={`${tint}${selected ? '29' : '0D'}`} strokeWidth={selected ? 2 : 1} />
              <Marker
                identifier={place.id} coordinate={place} title={place.name}
                description={place.id === activeId ? 'チェックイン中' : `半径 ${place.radiusMeters} m 以内でチェックインできます`}
                pinColor={tint} opacity={selected ? 1 : 0.8} zIndex={selected ? 2 : 1}
                accessibilityLabel={place.name} accessibilityRole="button"
                accessibilityState={{ selected, disabled: locked }}
                onPress={event => { event.stopPropagation(); if (!locked && !onPick) void onSelect?.(place.id); }}
              />
            </Fragment>
          );
        })}
        {draft && <>
          <Circle center={draft} radius={draft.radiusMeters} strokeColor={palette.deep} fillColor={`${palette.deep}20`} strokeWidth={2} />
          <Marker coordinate={draft} pinColor={palette.deep} title="登録する位置" />
        </>}
      </MapView>
      <View pointerEvents="box-none" style={styles.toolbar}>
        <Text style={[styles.campus, { color: palette.deep, backgroundColor: palette.paper }]}>{onPick ? '登録する位置' : 'チェックイン地点'}</Text>
        <Pressable
          accessibilityRole="button" accessibilityLabel="全体を表示" disabled={!ready}
          accessibilityState={{ disabled: !ready }} onPress={showAll}
          style={({ pressed }) => [styles.overview, {
            backgroundColor: palette.paper, borderColor: palette.line, opacity: pressed || !ready ? 0.6 : 1,
          }]}
        >
          <Icon name="fit-to-screen-outline" size={18} tint={palette.deep} />
          <Text style={[styles.overviewLabel, { color: palette.deep }]}>全体を表示</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 340, width: '100%', borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  toolbar: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  campus: { fontSize: 12, fontWeight: '700', padding: 12, borderRadius: 10, flexShrink: 1 },
  overview: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  overviewLabel: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
});
