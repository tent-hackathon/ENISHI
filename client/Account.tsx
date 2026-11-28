import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import {
  BIO_LIMIT, credentialsInput, NICKNAME_LIMIT, privateDisclosure, profileInput,
  type Credentials, type DisclosureSettings, type Profile, type ProfileInput,
} from '../shared/contracts';
import { errorText } from './api';
import { Action, Avatar, Brand, Card, color, Field, Heading, Icon, Notice, ui } from './ui';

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
          <View style={styles.segment}>
            {(['ログイン', '新規登録'] as const).map((label, index) => {
              const selected = signUp === (index === 1);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => { setSignUp(index === 1); setError(''); setNotice(''); }}
                  style={[styles.segmentTab, selected && styles.segmentSelected]}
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
  initial: Profile | null;
  save: (profile: ProfileInput) => Promise<void>;
  signOut: () => Promise<void>;
}) {
  const [nickname, setNickname] = useState(initial?.nickname ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const savedDisclosure = initial?.disclosure ?? privateDisclosure;
  const [disclosureChanges, setDisclosureChanges] = useState<Partial<DisclosureSettings>>({});
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit() {
    if (busy || signingOut) return;
    const result = profileInput.safeParse({ nickname, bio, disclosure: disclosureChanges });
    setSaved(false);
    if (!result.success) {
      setError('ニックネームを入力してください。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await save(result.data);
      setDisclosureChanges({});
      setNickname(result.data.nickname);
      setBio(result.data.bio);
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
      <Heading title={initial ? 'プロフィール' : 'プロフィールを作成'} detail="すれ違い相手に公開する情報を選べます。初期状態はすべて非公開です。" />
      <Card>
        {initial && (
          <View style={ui.row}>
            <Avatar nickname={initial.nickname} size={48} />
            <Text style={ui.subtitle}>{initial.nickname}</Text>
          </View>
        )}
        <Field label="ニックネーム" value={nickname} onChangeText={setNickname} placeholder="例：まつば" maxLength={NICKNAME_LIMIT} editable={!busy} />
        <Field label="自己紹介（任意）" value={bio} onChangeText={setBio} placeholder="例：図書館でよく課題をしています。" maxLength={BIO_LIMIT} multiline editable={!busy} />
        <Text style={ui.subtitle}>情報公開設定</Text>
        <Text style={ui.body}>現在地・滞在中の状況・個別の滞在履歴は公開されません。利用傾向は終了済みの滞在を集計したものです。</Text>
        {([
          ['habits', '2回目から：場所のカテゴリー・大まかな時間帯'],
          ['nickname', '3回目から：ニックネーム'],
          ['bio', '3回目から：自己紹介'],
          ['details', '双方同意後：スポット名・曜日・時間帯の集計'],
        ] as const).map(([key, label]) => (
          <View key={key} style={ui.row}>
            <Text style={[ui.body, ui.flex]}>{label}</Text>
            <Switch accessibilityLabel={label} value={disclosureChanges[key] ?? savedDisclosure[key]} disabled={busy || signingOut}
              onValueChange={value => {
                setDisclosureChanges(previous => {
                  const next = { ...previous, [key]: value };
                  if (value === savedDisclosure[key]) delete next[key];
                  return next;
                });
                setSaved(false);
              }} />
          </View>
        ))}
        {!!error && <Notice text={error} />}
        {saved && !error && <Notice text="プロフィールを保存しました。" success />}
        <Action label={initial ? 'プロフィールを保存' : '保存してはじめる'} icon="check" busy={busy} disabled={signingOut} onPress={() => { void submit(); }} />
      </Card>
      <Action label="ログアウト" icon="logout-variant" tone="secondary" busy={signingOut} disabled={busy} onPress={() => { void logout(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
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
  segment: { flexDirection: 'row', backgroundColor: color.background, padding: 4, borderRadius: 13, gap: 4 },
  segmentTab: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: color.white, borderWidth: 1, borderColor: color.line },
  segmentLabel: { fontSize: 13, fontWeight: '600', color: color.secondary },
  segmentLabelSelected: { color: color.deep, fontWeight: '800' },
});
