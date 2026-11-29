import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import {
  BIO_LIMIT, credentialsInput, datingIntentionText, FREQUENT_PLACE_DAYS, NICKNAME_LIMIT, profileInput,
  type Credentials, type OwnProfile, type Profile,
} from '../shared/contracts';
import { errorText } from './api';
import { placeSceneNames } from './PlaceAvatar';
import { profileFormValues, profileUpdate, type ProfileForm } from './profile-form';
import { Action, Avatar, Brand, Card, color, Field, Heading, Icon, nativeDriver, Notice, ui, useReducedMotion } from './ui';

const segmentInset = 4;

export function Login({
  authenticate, sessionError,
}: {
  authenticate: (credentials: Credentials, signUp: boolean) => Promise<boolean>;
  sessionError: string | null;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 770;
  const [signUp, setSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const reduce = useReducedMotion();
  const [segmentWidth, setSegmentWidth] = useState(0);
  const slide = useRef(new Animated.Value(0)).current;
  // 二つのタブの幅（外側の余白とタブ間の間隔を除いた半分）。
  const tabWidth = Math.max(0, (segmentWidth - segmentInset * 3) / 2);

  // 選択中の白い背景を、押したタブへ滑らせる。
  useEffect(() => {
    const toValue = signUp ? 1 : 0;
    if (reduce) slide.setValue(toValue);
    else Animated.spring(slide, { toValue, speed: 16, bounciness: 5, useNativeDriver: nativeDriver }).start();
  }, [signUp]);

  async function submit() {
    if (busy) return;
    const input = credentialsInput.safeParse({ email: email.trim(), password });
    if (!input.success) {
      setError('有効なメールアドレスと、8文字以上のパスワードを入力してください。');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!await authenticate(input.data, signUp)) {
        setSignUp(false);
        setPassword('');
        setNotice('確認メールを送信しました。メール内のリンクを開いたあと、ログインしてください。');
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.loginScroll, wide && styles.wideLoginScroll]}
    >
      <View style={[styles.loginLayout, wide && styles.loginWide]}>
        <View style={[styles.hero, wide && styles.heroWide]}>
          <View pointerEvents="none" style={styles.threadOne} />
          <View pointerEvents="none" style={styles.threadTwo} />
          <Brand large />
          <View style={styles.heroText}>
            <Text accessibilityRole="header" style={styles.heroTitle}>{'すれ違いから、\n縁がはじまる。'}</Text>
            <Text style={styles.heroDescription}>同じ場所で出会いが重なったら、お互いの同意でつながれます。</Text>
          </View>
          <View style={styles.campus}>
            <Icon name="map-marker-outline" size={17} />
            <Text style={styles.campusText}>松ヶ崎キャンパス</Text>
          </View>
        </View>
        <View style={[styles.loginForm, wide && styles.formWide]}>
          <View style={styles.segment} onLayout={event => setSegmentWidth(event.nativeEvent.layout.width)}>
            {segmentWidth > 0 && (
              <Animated.View pointerEvents="none" style={[styles.segmentIndicator, {
                width: tabWidth,
                transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, tabWidth + segmentInset] }) }],
              }]} />
            )}
            {(['ログイン', '新規登録'] as const).map((label, index) => {
              const selected = signUp === (index === 1);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => { setSignUp(index === 1); setError(''); setNotice(''); }}
                  style={[styles.segmentTab, selected && segmentWidth === 0 && styles.segmentSelected]}
                >
                  <Text style={[styles.segmentLabel, selected && styles.segmentLabelSelected]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Heading title={signUp ? 'アカウントを作成' : 'ログイン'} />
          <Field
            label="メールアドレス" value={email} onChangeText={setEmail}
            placeholder="name@example.com" autoCapitalize="none" autoCorrect={false}
            keyboardType="email-address" autoComplete="email" maxLength={254} editable={!busy}
          />
          <Field
            label="パスワード" value={password} onChangeText={setPassword}
            placeholder="8文字以上" secureTextEntry autoCapitalize="none" autoCorrect={false}
            autoComplete={signUp ? 'new-password' : 'current-password'} maxLength={128}
            onSubmitEditing={() => { void submit(); }} editable={!busy}
          />
          {!!(error || sessionError) && <Notice text={error || sessionError || ''} />}
          {!!notice && <Notice text={notice} success />}
          <Action
            label={signUp ? 'アカウントを作成' : 'ログイン'}
            icon="arrow-right" busy={busy} onPress={() => { void submit(); }}
          />
        </View>
      </View>
    </ScrollView>
  );
}

export function ProfileScreen({
  initial, save, signOut,
}: {
  initial: OwnProfile | null;
  save: (profile: Profile) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const baseline = profileFormValues(initial);
  const [edits, setEdits] = useState<Partial<ProfileForm>>({});
  const draft = { ...baseline, ...edits };
  const { nickname, bio, gender, oppositeGenderOnly, femaleLedMatching, datingIntentionLevel } = draft;
  const [settingNotice, setSettingNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  function edit(changes: Partial<ProfileForm>) {
    setEdits(previous => ({ ...previous, ...changes }));
    setSaved(false);
  }

  function selectGender(value: ProfileForm['gender']) {
    if (value !== 'male' && value !== 'female' && oppositeGenderOnly) {
      edit({ gender: value, oppositeGenderOnly: false });
      setSettingNotice('性別の変更に伴い、異性限定設定をOFFにしました。保存すると反映されます。');
    } else {
      edit({ gender: value });
      if (value === 'male' || value === 'female') setSettingNotice('');
    }
  }

  async function submit() {
    if (busy || signingOut) return;
    const result = profileInput.safeParse(profileUpdate(baseline, draft));
    setSaved(false);
    if (!result.success) {
      setError('ニックネームを入力してください。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await save(result.data);
      setEdits({});
      setSettingNotice('');
      setSaved(true);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setSigningOut(true);
    setError('');
    try {
      await signOut();
    } catch (failure) {
      setError(errorText(failure));
      setSigningOut(false);
    }
  }

  return (
    <View style={ui.stack}>
      <Heading title={initial ? 'プロフィール' : 'プロフィールを作成'} detail="ニックネームと自己紹介は、縁を結べる相手に表示されます。" />
      <Card>
        {initial && (
          <View style={ui.row}>
            <Avatar nickname={initial.nickname} placeKind={initial.frequentPlaceKind} size={72} />
            <View style={[ui.flex, ui.compact]}>
              <Text style={ui.subtitle}>{initial.nickname}</Text>
              <Text style={styles.avatarNote}>
                {initial.frequentPlaceKind && placeSceneNames[initial.frequentPlaceKind]
                  ? `アイコンは、最近${FREQUENT_PLACE_DAYS}日でいちばん多くチェックインした場所の雰囲気「${placeSceneNames[initial.frequentPlaceKind]}」です。縁を結べる相手にも表示されます。`
                  : 'チェックインすると、よく行く場所の雰囲気がアイコンになります。'}
              </Text>
            </View>
          </View>
        )}
        <Field label="ニックネーム" value={nickname} onChangeText={value => edit({ nickname: value })} placeholder="例：まつば" maxLength={NICKNAME_LIMIT} editable={!busy} />
        <Field label="自己紹介（任意）" value={bio} onChangeText={value => edit({ bio: value })} placeholder="例：図書館でよく課題をしています。" maxLength={BIO_LIMIT} multiline editable={!busy} />
        <Text style={ui.subtitle}>性別（任意）</Text>
        {([null, 'male', 'female', 'other', 'undisclosed'] as const).map((value, index) => (
          <Pressable key={String(value)} accessibilityRole="radio" accessibilityState={{ checked: gender === value, disabled: busy }}
            disabled={busy} onPress={() => selectGender(value)} style={styles.segmentTab}>
            <Text style={ui.body}>{gender === value ? '●' : '○'} {['未設定', '男性', '女性', 'その他', '回答しない'][index]}</Text>
          </Pressable>
        ))}
        <View style={ui.row}>
          <Text style={[ui.subtitle, ui.flex]}>異性とのみマッチングする</Text>
          <Switch accessibilityLabel="異性とのみマッチングする" value={oppositeGenderOnly} onValueChange={value => edit({ oppositeGenderOnly: value })}
            disabled={busy || (gender !== 'male' && gender !== 'female')} />
        </View>
        {gender !== 'male' && gender !== 'female' && <Text style={ui.body}>男性・女性の組み合わせを対象とするため、未設定・その他・回答しないの場合はONにできません。</Text>}
        {!!settingNotice && <Notice text={settingNotice} />}
        {gender === 'female' && oppositeGenderOnly && <View style={ui.compact}>
          <View style={ui.row}>
            <Text style={[ui.subtitle, ui.flex]}>女性主導マッチングモード</Text>
            <Switch accessibilityLabel="女性主導マッチングモード" value={femaleLedMatching} onValueChange={value => edit({ femaleLedMatching: value })} disabled={busy} />
          </View>
          <Text style={ui.body}>ONにすると、あなたが話してみたいと思った相手にだけ、あなたのプロフィールがマッチング候補として表示されます。</Text>
          <Text style={ui.body}>OFFでは条件を満たした男性にも候補が表示されます。</Text>
        </View>}
        <Text style={ui.body}>性別・異性限定・モードを変更して保存すると、未成立の相手との同意はリセットされます。成立済みのトークは継続できます。</Text>
        {oppositeGenderOnly && <View style={ui.compact}>
        <Text style={ui.subtitle}>恋愛への積極度（任意）</Text>
        <Text style={ui.body}>恋人を作りたい気持ちの強さや、希望するペースを表します。</Text>
        {[null, 1, 2, 3, 4].map(level => (
          <Pressable key={String(level)} accessibilityRole="radio" accessibilityState={{ checked: datingIntentionLevel === level, disabled: busy }}
            disabled={busy} onPress={() => edit({ datingIntentionLevel: level })} style={styles.segmentTab}>
            <Text style={ui.body}>{datingIntentionLevel === level ? '●' : '○'} {datingIntentionText(level)}</Text>
          </Pressable>
        ))}
        {initial?.oppositeGenderOnly && <Text style={ui.body}>保存済みの恋愛への積極度：{datingIntentionText(initial.datingIntentionLevel)}</Text>}
        </View>}
        {!!error && <Notice text={error} />}
        {saved && !error && <Notice text="プロフィールを保存しました。" success />}
        <Action label={initial ? 'プロフィールを保存' : '保存してはじめる'} icon="check" busy={busy} disabled={signingOut} onPress={() => { void submit(); }} />
      </Card>
      <Action label="ログアウト" icon="logout-variant" tone="secondary" busy={signingOut} disabled={busy} onPress={() => { void logout(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  avatarNote: { color: color.secondary, fontSize: 12, lineHeight: 19 },
  loginScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 16 },
  wideLoginScroll: { padding: 30 },
  loginLayout: {
    width: '100%', maxWidth: 980, borderRadius: 25, borderWidth: 1, borderColor: color.line,
    overflow: 'hidden', backgroundColor: color.white,
  },
  loginWide: { flexDirection: 'row', minHeight: 555 },
  hero: { backgroundColor: color.soft, padding: 24, gap: 25, overflow: 'hidden' },
  heroWide: { flex: 1.06, padding: 38, justifyContent: 'space-between' },
  threadOne: {
    position: 'absolute', right: -76, top: -30, width: 242, height: 315, borderRadius: 150,
    borderWidth: 1, borderColor: '#DA9EAA', transform: [{ rotate: '32deg' }],
  },
  threadTwo: {
    position: 'absolute', left: '47%', bottom: -100, width: 220, height: 310, borderRadius: 140,
    borderWidth: 1, borderColor: '#E2AFBA', transform: [{ rotate: '-43deg' }],
  },
  heroText: { gap: 12 },
  heroTitle: {
    color: color.deep, fontSize: 33, lineHeight: 47, fontWeight: '800', letterSpacing: 0.2,
  },
  heroDescription: { color: color.secondary, fontSize: 14, lineHeight: 23, maxWidth: 300 },
  campus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  campusText: { color: color.deep, fontWeight: '700', fontSize: 12 },
  loginForm: { gap: 14, padding: 21 },
  formWide: { flex: 1, justifyContent: 'center', gap: 17, padding: 36 },
  segment: { flexDirection: 'row', backgroundColor: color.background, padding: segmentInset, borderRadius: 13, gap: segmentInset },
  segmentTab: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: color.white, borderWidth: 1, borderColor: color.line },
  segmentIndicator: {
    position: 'absolute', top: segmentInset, bottom: segmentInset, left: segmentInset,
    borderRadius: 10, backgroundColor: color.white, borderWidth: 1, borderColor: color.line,
  },
  segmentLabel: { fontSize: 13, fontWeight: '600', color: color.secondary },
  segmentLabelSelected: { color: color.deep, fontWeight: '800' },
});
