import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import type { PlaceKind } from '../shared/contracts';

/** Name of each atmosphere, shown on the profile screen. */
export const placeSceneNames: Record<PlaceKind, string> = {
  culture: '本と灯り',
  dining: '湯気と温もり',
  gate: '門と空',
};

export function hasPlaceScene(kind: unknown): kind is PlaceKind {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(placeSceneNames, kind);
}

type Box = [left: number, top: number, width: number, height: number];

function hash(text: string) {
  let value = 0;
  for (const char of text) value = (value * 31 + char.codePointAt(0)!) >>> 0;
  return value;
}

function mix(from: string, to: string, ratio: number) {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return `rgb(${[0, 1, 2].map(index => Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * ratio)).join(', ')})`;
}

/**
 * The atmosphere of a kind of place, drawn with plain views so it renders the same on
 * iOS, Android and the web without image files. Coordinates are fractions of the avatar size.
 * The seed (the nickname) picks one of three times of day, so people sharing a kind still differ.
 */
export function PlaceScene({ kind, seed, size }: { kind: PlaceKind; seed: string; size: number }) {
  const variant = hash(seed) % 3;
  const shape = ([left, top, width, height]: Box, style: ViewStyle): ViewStyle => ({
    position: 'absolute', left: left * size, top: top * size, width: width * size, height: height * size, ...style,
  });
  const round = (box: Box, backgroundColor: string, style: ViewStyle = {}) =>
    shape(box, { backgroundColor, borderRadius: Math.min(box[2], box[3]) * size / 2, ...style });
  const gradient = (top: number, bottom: number, from: string, to: string, bands = 7) =>
    Array.from({ length: bands }, (_, index) => (
      <View key={`band-${index}`} style={shape(
        [0, top + (bottom - top) * index / bands, 1, (bottom - top) / bands + 0.01],
        { backgroundColor: mix(from, to, index / (bands - 1)) },
      )} />
    ));

  let scene: ReactNode;
  if (kind === 'culture') {
    const theme = [
      { wall: ['#F6E7C8', '#E8CFA2'], glow: '#FFF3C4', glowOpacity: 0.75 },
      { wall: ['#E8EEE3', '#CCDAC8'], glow: '#FFFBEA', glowOpacity: 0.7 },
      { wall: ['#2E3552', '#454B6E'], glow: '#7D84B0', glowOpacity: 0.55 },
    ][variant];
    const spines = ['#9C3049', '#2F6450', '#C99A3B', '#34466B', '#702438', '#E8D3B0', '#5E7F66'];
    const sizes = [[0.075, 0.2], [0.06, 0.16], [0.08, 0.21], [0.065, 0.18], [0.07, 0.15], [0.06, 0.2], [0.08, 0.17], [0.065, 0.19]];
    const books: ReactNode[] = [];
    [0.58, 0.84].forEach((base, row) => {
      let left = 0.1 + row * 0.03;
      for (let index = row * 3 + variant; left < 0.9; index++) {
        const [width, height] = sizes[index % sizes.length];
        books.push(
          <View key={`book-${row}-${index}`} style={shape([left, base - height, width, height], {
            backgroundColor: spines[(index + variant * 2) % spines.length], borderTopLeftRadius: size * 0.012,
            borderTopRightRadius: size * 0.012, overflow: 'hidden',
          })}>
            <View style={shape([0, 0.03, width, 0.014], { backgroundColor: 'rgba(255,255,255,0.4)' })} />
          </View>,
        );
        left += width + 0.008;
      }
    });
    scene = (
      <>
        {gradient(0, 1, theme.wall[0], theme.wall[1])}
        <View style={round([0.44, -0.1, 0.6, 0.6], theme.glow, { opacity: theme.glowOpacity })} />
        <View style={shape([0.735, 0, 0.012, 0.15], { backgroundColor: '#5A4636' })} />
        <View style={shape([0.66, 0.14, 0.16, 0.08], {
          backgroundColor: '#702438', borderTopLeftRadius: size * 0.08, borderTopRightRadius: size * 0.08,
        })} />
        <View style={round([0.705, 0.21, 0.07, 0.045], '#FFE08A')} />
        {books}
        <View style={shape([0, 0.58, 1, 0.035], { backgroundColor: '#8A5A3B' })} />
        <View style={shape([0, 0.84, 1, 0.16], { backgroundColor: '#6E4630' })} />
        <View style={shape([0, 0.84, 1, 0.02], { backgroundColor: '#8A5A3B' })} />
      </>
    );
  } else if (kind === 'dining') {
    const theme = [
      { wall: ['#F9DDB6', '#F1BD87'], noren: '#2E3552', table: '#A86F45', bowl: '#FFFFFF', band: '#9C3049', soup: '#E2A35E' },
      { wall: ['#F8DCD2', '#EBB29F'], noren: '#702438', table: '#8E5B3E', bowl: '#2E3552', band: '#C99A3B', soup: '#D98F4E' },
      { wall: ['#F0E4C6', '#E0C595'], noren: '#2F6450', table: '#B47E4C', bowl: '#9C3049', band: '#FFFFFF', soup: '#EAB46A' },
    ][variant];
    const steam = [[0.37, 0.25], [0.47, 0.21], [0.57, 0.26]];
    scene = (
      <>
        {gradient(0, 0.74, theme.wall[0], theme.wall[1])}
        <View style={round([0.1, 0.08, 0.8, 0.8], '#FFF6E6', { opacity: 0.45 })} />
        {[[0, 0.3], [0.35, 0.3], [0.67, 0.33]].map(([left, width]) => (
          <View key={`noren-${left}`} style={shape([left, 0, width, 0.17], {
            backgroundColor: theme.noren, borderBottomLeftRadius: size * 0.015, borderBottomRightRadius: size * 0.015,
          })} />
        ))}
        {steam.map(([left, top]) => [
          <View key={`steam-top-${left}`} style={round([left + 0.018, top, 0.04, 0.1], '#FFFFFF', { opacity: 0.8 })} />,
          <View key={`steam-bottom-${left}`} style={round([left, top + 0.085, 0.04, 0.1], '#FFFFFF', { opacity: 0.8 })} />,
        ])}
        <View style={shape([0, 0.73, 1, 0.27], { backgroundColor: theme.table })} />
        <View style={shape([0, 0.73, 1, 0.025], { backgroundColor: mix(theme.table, '#FFFFFF', 0.3) })} />
        <View style={shape([0.4, 0.745, 0.2, 0.03], { backgroundColor: mix(theme.bowl, '#000000', 0.18) })} />
        <View style={shape([0.25, 0.5, 0.5, 0.25], {
          backgroundColor: theme.bowl, borderBottomLeftRadius: size * 0.25, borderBottomRightRadius: size * 0.25, overflow: 'hidden',
        })}>
          <View style={shape([0, 0.06, 0.5, 0.03], { backgroundColor: theme.band })} />
        </View>
        <View style={round([0.24, 0.475, 0.52, 0.06], theme.bowl)} />
        <View style={round([0.27, 0.485, 0.46, 0.04], theme.soup)} />
        <View style={round([0.52, 0.85, 0.42, 0.022], '#4A2B22')} />
        <View style={round([0.54, 0.89, 0.42, 0.022], '#4A2B22')} />
      </>
    );
  } else {
    const theme = [
      { sky: ['#AFD3EA', '#F6E2C6'], sun: '#FFF6DE', hills: ['#9DBE9F', '#7FA889'] },
      { sky: ['#8EC3E6', '#DDF0F8'], sun: '#FFFFFF', hills: ['#8DB894', '#6E9C7C'] },
      { sky: ['#B9687A', '#F4C59A'], sun: '#FFE1A8', hills: ['#8B7A8E', '#6D5F73'] },
    ][variant];
    const gate = '#5B4038';
    const roof = '#3A3540';
    scene = (
      <>
        {gradient(0, 0.82, theme.sky[0], theme.sky[1], 10)}
        <View style={round([0.6, 0.12, 0.2, 0.2], theme.sun, { opacity: 0.95 })} />
        <View style={round([0.1, 0.22, 0.26, 0.06], '#FFFFFF', { opacity: 0.55 })} />
        <View style={round([-0.25, 0.6, 0.8, 0.8], theme.hills[0])} />
        <View style={round([0.45, 0.64, 0.85, 0.85], theme.hills[1])} />
        <View style={shape([0, 0.8, 1, 0.2], { backgroundColor: '#CBB994' })} />
        <View style={{
          // Width includes the side borders (border-box), so this spans 0.18–0.82 with a 0.14 top edge.
          position: 'absolute', left: 0.18 * size, top: 0.8 * size, width: 0.64 * size, height: 0,
          borderBottomWidth: 0.2 * size, borderLeftWidth: 0.25 * size, borderRightWidth: 0.25 * size,
          borderBottomColor: '#EFE4CF', borderLeftColor: 'transparent', borderRightColor: 'transparent',
        }} />
        <View style={shape([0.25, 0.3, 0.1, 0.5], { backgroundColor: gate })} />
        <View style={shape([0.65, 0.3, 0.1, 0.5], { backgroundColor: gate })} />
        <View style={shape([0.235, 0.79, 0.13, 0.035], { backgroundColor: mix(gate, '#FFFFFF', 0.25) })} />
        <View style={shape([0.635, 0.79, 0.13, 0.035], { backgroundColor: mix(gate, '#FFFFFF', 0.25) })} />
        <View style={shape([0.25, 0.29, 0.5, 0.055], { backgroundColor: gate })} />
        <View style={shape([0.455, 0.302, 0.09, 0.03], { backgroundColor: '#EFE4CF' })} />
        <View style={{
          position: 'absolute', left: 0.14 * size, top: 0.17 * size, width: 0.72 * size, height: 0,
          borderBottomWidth: 0.1 * size, borderLeftWidth: 0.13 * size, borderRightWidth: 0.13 * size,
          borderBottomColor: roof, borderLeftColor: 'transparent', borderRightColor: 'transparent',
        }} />
        <View style={shape([0.12, 0.265, 0.76, 0.03], { backgroundColor: roof, borderRadius: size * 0.01 })} />
        <View style={shape([0.32, 0.155, 0.36, 0.025], { backgroundColor: roof, borderRadius: size * 0.01 })} />
      </>
    );
  }

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={[styles.frame, { width: size, height: size, borderRadius: size / 2 }]}
    >
      {scene}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', flexShrink: 0, pointerEvents: 'none', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(50, 29, 34, 0.12)' },
});
