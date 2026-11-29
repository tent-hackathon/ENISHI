/**
 * L3 — GEB
 * Input: 端末の認証状態、プロフィール、画面遷移の操作。
 * Output: 接続設定エラー・ログイン・プロフィール登録・各タブ・トークの表示。
 * Pos: [L2](client/L2.md) Expo と Web に共通の画面入口。
 * Effects/Dependencies: 起動時にAPI接続先を記録し、本人情報を取得、Web のタイトルと言語を設定する。
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { OwnProfile, Profile } from './shared/contracts';
import { Login, ProfileScreen } from './client/Account';
import { apiConfigurationError, apiUrl, serverMode, createApi, errorText } from './client/api';
import { useSession } from './client/auth';
import { ChatScreen } from './client/Chat';
import { CandidatesScreen, ConversationsScreen, type OpenChat } from './client/Connections';
import { PlacesScreen } from './client/Places';
import { LettersScreen } from './client/Letters';
import {
  Action, Avatar, Brand, color, FadeIn, Icon, Loading, nativeDriver, Notice, Pop, riseStyle, ui, useReducedMotion, type IconName,
} from './client/ui';

const tabs = [
  { id: 'places', label: 'チェックイン', icon: 'map-marker-outline' },
  { id: 'candidates', label: 'すれ違い', icon: 'infinity' },
  { id: 'conversations', label: 'トーク', icon: 'chat-outline' },
  { id: 'letters', label: '置き手紙', icon: 'email-outline' },
  { id: 'profile', label: 'プロフィール', icon: 'account-outline' },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName }>;

type Tab = typeof tabs[number]['id'];
type SessionState = ReturnType<typeof useSession>;

function Workspace({ auth, userId }: { auth: SessionState; userId: string }) {
  const { width } = useWindowDimensions();
  const wide = width >= 770;
  const [api] = useState(() => createApi(auth.getToken, auth.expireSession));
  const [profile, setProfile] = useState<OwnProfile | null>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [tab, setTab] = useState<Tab>('places');
  const [chat, setChat] = useState<OpenChat | null>(null);
  const profileRequest = useRef(0);
  const reduce = useReducedMotion();
  const chatMotion = useRef(new Animated.Value(0)).current;
  const chatId = chat?.id;

  // トークは右から重ねるように開き、戻るときは右へ下がってから一覧に戻す。
  useEffect(() => {
    if (!chatId) return;
    if (reduce) {
      chatMotion.setValue(1);
      return;
    }
    chatMotion.setValue(0);
    const animation = Animated.timing(chatMotion, {
      toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver,
    });
    animation.start();
    return () => animation.stop();
  }, [chatId]);

  function closeChat() {
    if (reduce) {
      setChat(null);
      return;
    }
    Animated.timing(chatMotion, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: nativeDriver })
      .start(({ finished }) => { if (finished) setChat(null); });
  }

  useEffect(() => {
    let mounted = true;
    void api.me()
      .then(me => { if (mounted) setProfile(me.profile); })
      .catch(reason => { if (mounted) setError(errorText(reason)); });
    return () => { mounted = false; };
  }, [api, refresh]);

  function select(next: Tab) {
    setTab(next);
    setChat(null);
    // The avatar follows the most visited place, which changes with check-ins: refresh it quietly.
    const request = ++profileRequest.current;
    void api.me()
      .then(({ profile: latest }) => {
        if (!latest || request !== profileRequest.current) return;
        const frequentPlaceKind = latest.frequentPlaceKind ?? null;
        setProfile(current => current && current.frequentPlaceKind !== frequentPlaceKind
          ? { ...current, frequentPlaceKind } : current);
      })
      .catch(() => undefined);
  }

  function openChat(next: OpenChat) {
    setTab('conversations');
    setChat(next);
  }

  async function save(next: Profile) {
    const me = await api.saveProfile(next);
    // A tab refresh started during this save can still hold the previous avatar.
    profileRequest.current++;
    setProfile(me.profile);
    if (!profile) select('places');
  }

  const navigation = profile && (
    <View style={[styles.nav, wide && styles.navWide]}>
      {tabs.map(item => {
        const selected = tab === item.id;
        return (
          <Pressable
            key={item.id} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={item.label} onPress={() => select(item.id)}
            style={({ pressed }) => [
              styles.navItem, wide && styles.navItemWide, selected && styles.navSelected, pressed && { opacity: 0.6 },
            ]}
          >
            <Pop active={selected}><Icon name={item.icon} size={21} tint={selected ? color.rose : color.secondary} /></Pop>
            <Text style={[styles.navLabel, wide && styles.navLabelWide, selected && styles.navLabelSelected]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.shell, wide && styles.shellWide]}>
      <View style={[styles.header, wide && styles.headerWide]}>
        <Brand />
        {!wide && profile && (
          <Pressable accessibilityRole="button" accessibilityLabel="プロフィールを開く" onPress={() => select('profile')}>
            <Avatar nickname={profile.nickname} placeKind={profile.frequentPlaceKind} size={36} />
          </Pressable>
        )}
        {wide && navigation}
        {wide && profile && (
          <View style={[ui.row, styles.account]}>
            <Avatar nickname={profile.nickname} placeKind={profile.frequentPlaceKind} size={37} />
            <Text numberOfLines={1} style={styles.accountLabel}>{profile.nickname}</Text>
          </View>
        )}
      </View>

      {chat ? (
        <Animated.View style={[styles.chatArea, wide && styles.areaWide, wide && styles.chatAreaWide, riseStyle(chatMotion, 28, 0)]}>
          <ChatScreen key={chat.id} api={api} chat={chat} userId={userId} back={closeChat} />
        </Animated.View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <FadeIn key={tab} dy={6} style={[styles.page, wide && styles.areaWide]}>
            {!!error && <Notice text={error} />}
            {!!error && <Action label="再読み込み" onPress={() => { setError(''); setRefresh(value => value + 1); }} />}
            {profile === undefined && !error && <Loading />}
            {profile === null && <ProfileScreen key="new" initial={null} save={save} signOut={auth.signOut} />}
            {!!profile && tab === 'profile' && <ProfileScreen key="edit" initial={profile} save={save} signOut={auth.signOut} />}
            {!!profile && tab === 'places' && <PlacesScreen api={api} />}
            {!!profile && tab === 'letters' && <LettersScreen api={api} userId={userId} />}
            {!!profile && tab === 'candidates' && <CandidatesScreen api={api} me={profile} openChat={openChat} />}
            {!!profile && tab === 'conversations' && <ConversationsScreen api={api} openChat={openChat} />}
          </FadeIn>
        </ScrollView>
      )}
      {!wide && navigation}
    </View>
  );
}

function Root() {
  const auth = useSession();
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={ui.flex}>
        {apiConfigurationError
          ? <View style={styles.page}><Brand large /><Notice text={apiConfigurationError} /></View>
          : !auth.ready
          ? <View style={styles.splash}><Brand large breathing /><Loading /></View>
          : auth.session
            ? <Workspace key={auth.session.userId} userId={auth.session.userId} auth={auth} />
            : <Login authenticate={auth.authenticate} sessionError={auth.error} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  useEffect(() => {
    console.info(`[ENISHI API] mode=${serverMode}; platform=${Platform.OS}; endpoint=${apiConfigurationError ? 'invalid or missing' : apiUrl}`);
    if (Platform.OS === 'web') {
      document.title = 'ENISHI';
      document.documentElement.lang = 'ja';
    }
  }, []);
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  shell: { minHeight: 0, flex: 1, backgroundColor: color.background },
  shellWide: { flexDirection: 'row' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: color.paper, paddingVertical: 12, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: color.line,
  },
  headerWide: {
    width: 216, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start',
    paddingTop: 30, paddingHorizontal: 17, paddingBottom: 20, gap: 32,
    borderBottomWidth: 0, borderRightWidth: 1, borderRightColor: color.line,
  },
  scroll: { flex: 1 },
  scrollContent: { alignItems: 'center' },
  page: { padding: 15, paddingTop: 18, gap: 13, width: '100%', maxWidth: 743 },
  chatArea: { width: '100%', flex: 1, alignSelf: 'center', minHeight: 0, padding: 10, maxWidth: 743 },
  chatAreaWide: { alignSelf: 'stretch', marginHorizontal: 'auto' },
  areaWide: { paddingHorizontal: 25, paddingTop: 27, paddingBottom: 23 },
  account: { marginTop: 'auto', paddingHorizontal: 7 },
  accountLabel: { flexShrink: 1, color: color.ink, fontSize: 13, fontWeight: '700' },
  nav: {
    flexDirection: 'row', gap: 3, padding: 5, backgroundColor: color.paper,
    borderTopWidth: 1, borderTopColor: color.line,
  },
  navWide: { flexDirection: 'column', padding: 0, gap: 8, borderTopWidth: 0 },
  navItem: { flex: 1, gap: 4, alignItems: 'center', justifyContent: 'center', minHeight: 49, borderRadius: 12 },
  navItemWide: { flex: 0, flexDirection: 'row', justifyContent: 'flex-start', gap: 10, paddingHorizontal: 12 },
  navSelected: { backgroundColor: color.soft },
  navLabel: { color: color.secondary, fontWeight: '600', fontSize: 10 },
  navLabelWide: { fontSize: 13 },
  navLabelSelected: { color: color.deep, fontWeight: '800' },
});
