import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps,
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

export function Icon({ name, size = 22, tint = color.rose }: { name: IconName; size?: number; tint?: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={tint} accessible={false} />;
}

export function Brand({ large = false }: { large?: boolean }) {
  return (
    <View style={styles.brand} accessibilityLabel="ENISHI">
      <View style={[styles.brandMark, large && styles.brandMarkLarge]}>
        <Icon name="infinity" size={large ? 36 : 25} tint={color.rose} />
      </View>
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

export function Action({
  label, onPress, icon, disabled = false, busy = false, tone = 'primary',
}: {
  label: string; onPress: () => void; icon?: IconName; disabled?: boolean;
  busy?: boolean; tone?: 'primary' | 'secondary';
}) {
  const primary = tone === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, primary ? styles.primary : styles.secondaryButton,
        (pressed || disabled || busy) && styles.buttonMuted,
      ]}
    >
      {busy
        ? <ActivityIndicator size="small" color={primary ? color.white : color.rose} />
        : icon && <Icon name={icon} size={18} tint={primary ? color.white : color.rose} />}
      <Text style={[styles.buttonLabel, primary && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [tone, setTone] = useFocusTone();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={color.secondary}
        style={[styles.input, props.multiline && styles.multiline, { borderColor: tone }, props.style]}
        onFocus={(event) => { setTone(true); props.onFocus?.(event); }}
        onBlur={(event) => { setTone(false); props.onBlur?.(event); }}
      />
    </View>
  );
}

function useFocusTone() {
  const [focused, setFocused] = useState(false);
  return [focused ? color.rose : color.line, setFocused] as const;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Notice({ text, success = false }: { text: string; success?: boolean }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.notice, success && styles.noticeSuccess]}>
      <Icon name={success ? 'check-circle-outline' : 'information-outline'} size={19} tint={success ? color.sage : color.deep} />
      <Text style={[styles.noticeText, success && styles.noticeSuccessText]}>{text}</Text>
    </View>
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
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Icon name={icon} size={29} /></View>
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
});
