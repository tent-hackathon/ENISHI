import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import type { Place, PlaceKind } from '../shared/contracts';
import { hasPlaceScene, PlaceScene } from './PlaceAvatar';

export const color = {
  ink: '#321D22',
  secondary: '#685357',
  rose: '#9C3049',
  deep: '#702438',
  line: '#EBD9DC',
  soft: '#F9EDF0',
  paper: '#FFFCFB',
  white: '#FFFFFF',
  background: '#F8F3F1',
  sage: '#2F6450',
  sageBg: '#E7F2EA',
  muted: '#CDBABE',
};

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const placeIcons: Record<Place['kind'], IconName> = {
  culture: 'book-open-variant-outline',
  dining: 'silverware-fork-knife',
  gate: 'gate',
};

/** Animated の native driver は Web では使えないため、端末だけで有効にする。 */
export const nativeDriver = Platform.OS !== 'web';

// 「視差効果を減らす」設定。起動時に一度読み、変更も購読する。
let reducedMotion = false;
const reducedMotionListeners = new Set<(value: boolean) => void>();
function publishReducedMotion(value: boolean) {
  reducedMotion = value;
  for (const listener of reducedMotionListeners) listener(value);
}
void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(publishReducedMotion);
AccessibilityInfo.addEventListener('reduceMotionChanged', publishReducedMotion);

/** 端末で「視差効果を減らす」が有効なら true。動きを止め、最終状態をすぐに表示する。 */
export function useReducedMotion() {
  const [value, setValue] = useState(reducedMotion);
  useEffect(() => {
    reducedMotionListeners.add(setValue);
    setValue(reducedMotion);
    return () => { reducedMotionListeners.delete(setValue); };
  }, []);
  return value;
}

/** 0 で (dx, dy) だけずれて透明、1 で元の位置に表示される。 */
export function riseStyle(progress: Animated.Value, dx = 0, dy = 8, scaleFrom = 1) {
  return {
    opacity: progress,
    transform: [
      { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) },
      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) },
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [scaleFrom, 1] }) },
    ],
  };
}

/** key が変わるたび（初回を含む）に 0 から 1 へ進む値。 */
function useAppear(key: unknown, delay = 0, duration = 260) {
  const reduce = useReducedMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    });
    animation.start();
    return () => animation.stop();
  }, [key, reduce]);
  return progress;
}

/** 0 と 1 の間をゆっくり往復する値。視差効果を減らす設定では 0 のまま。 */
function useLoop(duration: number) {
  const reduce = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    progress.setValue(0);
    if (reduce) return;
    const step = (toValue: number) => Animated.timing(progress, {
      toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver,
    });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [reduce, duration]);
  return progress;
}

/** 表示されたときに、少し下（dx・dy の位置）から浮かび上がる。 */
export function FadeIn({ children, delay = 0, dx = 0, dy = 8, scaleFrom = 1, style }: {
  children: ReactNode; delay?: number; dx?: number; dy?: number; scaleFrom?: number; style?: StyleProp<ViewStyle>;
}) {
  const progress = useAppear(null, delay);
  return <Animated.View style={[style, riseStyle(progress, dx, dy, scaleFrom)]}>{children}</Animated.View>;
}

/** swapKey が変わったときだけ、中身を浮かび上がらせて切り替える。初回表示では動かさない。 */
export function Swap({ swapKey, children, style }: { swapKey: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const previous = useRef(swapKey);
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (previous.current === swapKey) return;
    previous.current = swapKey;
    if (reduce) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    }).start();
  }, [swapKey, reduce]);
  return <Animated.View style={[style, riseStyle(progress, 0, 6)]}>{children}</Animated.View>;
}

/** active が true になった瞬間に一度だけ弾む。 */
export function Pop({ active, children, style }: { active: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const previous = useRef(active);
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const was = previous.current;
    previous.current = active;
    if (!active || was || reduce) return;
    scale.setValue(0.72);
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 170, useNativeDriver: nativeDriver }).start();
  }, [active, reduce]);
  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/** 中身をゆっくり脈打たせる。待機中や読み込み中の目印に使う。 */
export function Pulse({ children, grow = 0.12, style }: { children: ReactNode; grow?: number; style?: StyleProp<ViewStyle> }) {
  const progress = useLoop(1100);
  return (
    <Animated.View style={[style, {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.62] }),
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + grow] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}

/**
 * open に合わせて高さを伸び縮みさせて開閉する。閉じ終わると中身を外し、onClosed を呼ぶ。
 * 高さは中身を測って決めるため、Web（react-native-web）でも端末でも同じように動く。
 */
export function Expand({ open, onClosed, children }: { open: boolean; onClosed?: () => void; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [rendered, setRendered] = useState(open);
  if (open && !rendered) setRendered(true);
  const [height, setHeight] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const previous = useRef<boolean | null>(null);
  const closed = useRef(onClosed);
  closed.current = onClosed;

  useEffect(() => {
    const was = previous.current;
    previous.current = open;
    if (was === null && !open) return;
    const finish = () => {
      setRendered(false);
      closed.current?.();
    };
    if (reduce) {
      progress.setValue(open ? 1 : 0);
      if (!open) finish();
      return;
    }
    // 高さはレイアウト値なので、Web・端末とも JS 側で動かす。
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0, duration: open ? 300 : 220,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic), useNativeDriver: false,
    });
    animation.start(({ finished }) => { if (finished && !open) finish(); });
    return () => animation.stop();
  }, [open]);

  if (!rendered) return null;
  return (
    <Animated.View style={{
      height: progress.interpolate({ inputRange: [0, 1], outputRange: [0, height] }),
      opacity: progress, overflow: 'hidden',
    }}>
      <View style={styles.expandContent} onLayout={event => setHeight(event.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  );
}

export function Icon({ name, size = 22, tint = color.rose }: { name: IconName; size?: number; tint?: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={tint} accessible={false} />;
}

export function Brand({ large = false, breathing = false }: { large?: boolean; breathing?: boolean }) {
  const mark = (
    <View style={[styles.brandMark, large && styles.brandMarkLarge]}>
      <Icon name="infinity" size={large ? 36 : 25} tint={color.rose} />
    </View>
  );
  return (
    <View style={styles.brand} accessibilityLabel="ENISHI">
      {breathing ? <Pulse grow={0.08}>{mark}</Pulse> : mark}
      <Text style={[styles.brandText, large && styles.brandLarge]}>ENISHI</Text>
    </View>
  );
}

export function Heading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {detail && <Text style={styles.body}>{detail}</Text>}
    </View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Action({
  label, onPress, icon, disabled = false, busy = false, tone = 'primary',
}: {
  label: string; onPress: () => void; icon?: IconName; disabled?: boolean;
  busy?: boolean; tone?: 'primary' | 'secondary';
}) {
  const primary = tone === 'primary';
  const inactive = disabled || busy;
  const reduce = useReducedMotion();
  const press = useRef(new Animated.Value(0)).current;

  // 押している途中で送信中・無効になった場合も、押下の表示を残さない。
  useEffect(() => { if (inactive) press.setValue(0); }, [inactive]);

  function animatePress(toValue: number) {
    Animated.spring(press, { toValue, speed: 40, bounciness: toValue ? 0 : 8, useNativeDriver: nativeDriver }).start();
  }

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      onPressIn={() => animatePress(1)}
      onPressOut={() => animatePress(0)}
      style={[
        styles.button, primary ? styles.primary : styles.secondaryButton,
        inactive ? styles.buttonMuted : { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.84] }) },
        !reduce && { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] },
      ]}
    >
      {busy
        ? <ActivityIndicator size="small" color={primary ? color.white : color.rose} />
        : icon && <Icon name={icon} size={18} tint={primary ? color.white : color.rose} />}
      <Text style={[styles.buttonLabel, primary && styles.primaryLabel]}>{label}</Text>
    </AnimatedPressable>
  );
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const focus = useRef(new Animated.Value(0)).current;
  function setFocused(value: boolean) {
    // 色はレイアウトではないが native driver が扱えないため、JS 側で動かす。
    Animated.timing(focus, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: false }).start();
  }
  const borderColor = focus.interpolate({ inputRange: [0, 1], outputRange: [color.line, color.rose] });
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <AnimatedTextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={color.secondary}
        style={[styles.input, props.multiline && styles.multiline, { borderColor }, props.style]}
        onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
      />
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Notice({ text, success = false, icon, pulse = false }: {
  text: string; success?: boolean; icon?: IconName; pulse?: boolean;
}) {
  // 文言が変わるたびに浮かび上がらせ、別の通知に替わったことを分かるようにする。
  const progress = useAppear(text);
  const glyph = (
    <Icon
      name={icon ?? (success ? 'check-circle-outline' : 'information-outline')}
      size={19} tint={success ? color.sage : color.deep}
    />
  );
  return (
    <Animated.View
      accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={[styles.notice, success && styles.noticeSuccess, riseStyle(progress, 0, 6)]}
    >
      {pulse ? <Pulse>{glyph}</Pulse> : glyph}
      <Text style={[styles.noticeText, success && styles.noticeSuccessText]}>{text}</Text>
    </Animated.View>
  );
}

export function Label({ children, success = false }: { children: ReactNode; success?: boolean }) {
  return <Text style={[styles.pill, success && styles.pillSuccess]}>{children}</Text>;
}

/** Draws the atmosphere of the person's most visited kind of place, or the nickname's first letter without one. */
export function Avatar({ nickname, size = 44, placeKind }: { nickname: string; size?: number; placeKind?: PlaceKind | null }) {
  if (hasPlaceScene(placeKind)) return <PlaceScene kind={placeKind} seed={nickname} size={size} />;
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text accessible={false} style={[styles.avatarText, { fontSize: size * 0.36 }]}>{Array.from(nickname)[0]}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  const float = useLoop(1600);
  return (
    <View style={styles.empty}>
      <Animated.View style={[styles.emptyIcon, {
        transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
      }]}>
        <Icon name={icon} size={29} />
      </Animated.View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{detail}</Text>
    </View>
  );
}

export function Loading() {
  return <View style={styles.loading}><ActivityIndicator color={color.rose} accessibilityLabel="読み込み中" /></View>;
}

export function formatClock(iso: string) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));
}

export const ui = StyleSheet.create({
  body: { color: color.secondary, fontSize: 14, lineHeight: 23 },
  subtitle: { color: color.ink, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stack: { gap: 16 },
  compact: { gap: 6 },
  flex: { flex: 1, minWidth: 0 },
});

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: { width: 34, height: 34, borderRadius: 12, backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center' },
  brandMarkLarge: { width: 54, height: 54, borderRadius: 19 },
  brandText: {
    color: color.deep,
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
    fontSize: 25, letterSpacing: 3, fontWeight: '600',
  },
  brandLarge: { fontSize: 40, letterSpacing: 5 },
  heading: { gap: 7 },
  title: { color: color.ink, fontSize: 30, fontWeight: '800', lineHeight: 42, letterSpacing: -0.6 },
  body: { color: color.secondary, fontSize: 14, lineHeight: 24 },
  button: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, minHeight: 48,
    paddingHorizontal: 17, paddingVertical: 11, borderRadius: 14, borderWidth: 1,
  },
  primary: { backgroundColor: color.rose, borderColor: color.rose },
  secondaryButton: { backgroundColor: color.paper, borderColor: color.line },
  buttonMuted: { opacity: 0.56 },
  buttonLabel: { fontSize: 14, fontWeight: '700', color: color.deep, textAlign: 'center' },
  primaryLabel: { color: color.white },
  field: { gap: 7 },
  input: {
    minHeight: 48, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 13,
    borderWidth: 1, color: color.ink, backgroundColor: color.paper, fontSize: 16,
  },
  multiline: { minHeight: 104, textAlignVertical: 'top' },
  label: { color: color.ink, fontWeight: '700', fontSize: 14 },
  card: { borderWidth: 1, borderColor: color.line, borderRadius: 21, padding: 18, gap: 15, backgroundColor: color.white },
  notice: {
    backgroundColor: color.soft, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: color.line,
    flexDirection: 'row', alignItems: 'center', gap: 9,
  },
  noticeSuccess: { backgroundColor: color.sageBg, borderColor: '#D3E6D9' },
  noticeText: { flex: 1, color: color.deep, fontSize: 13, lineHeight: 20 },
  noticeSuccessText: { color: color.sage },
  pill: {
    color: color.deep, borderRadius: 20, backgroundColor: color.soft, alignSelf: 'flex-start',
    overflow: 'hidden', paddingVertical: 5, paddingHorizontal: 10, fontSize: 12, fontWeight: '700',
  },
  pillSuccess: { color: color.sage, backgroundColor: color.sageBg },
  avatar: { backgroundColor: color.soft, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarText: { color: color.deep, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 33, paddingHorizontal: 16, borderWidth: 1, borderColor: color.line, borderRadius: 21, backgroundColor: color.white },
  emptyIcon: { padding: 12, borderRadius: 18, backgroundColor: color.soft, marginBottom: 3 },
  emptyTitle: { color: color.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: color.secondary, fontSize: 13, lineHeight: 22, textAlign: 'center', maxWidth: 350 },
  loading: { alignItems: 'center', padding: 26 },
  expandContent: { position: 'absolute', top: 0, left: 0, right: 0 },
});
