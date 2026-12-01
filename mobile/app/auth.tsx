import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
const SafeWebView = WebView as unknown as React.ComponentType<any>;
import {
  CheckCircle2,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react-native';
import { strackthatApi } from '../src/api/client';
import { BrutalButton } from '../src/components/BrutalButton';
import { clearWebViewCookies, getWebViewCookies } from '../modules/yt-cookie-bridge';
import { useAuthStore } from '../src/store/useAuthStore';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { brutalCardStyle, StrackTheme } from '../src/theme/themes';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;
const HAS_NATIVE_GOOGLE_OAUTH = Boolean(
  GOOGLE_ANDROID_CLIENT_ID || GOOGLE_WEB_CLIENT_ID || GOOGLE_IOS_CLIENT_ID
);

const CHROME_MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const YT_MUSIC_LOGIN_URL =
  'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=https%3A%2F%2Fmusic.youtube.com%2F&hl=es';

function mergeCookieStrings(nativeCookie: string | null, webCookie: string): string {
  const map = new Map<string, string>();
  for (const src of [webCookie, nativeCookie ?? '']) {
    for (const part of src.split(';')) {
      const trimmed = part.trim();
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const key = trimmed.slice(0, eq).trim();
        map.set(key, trimmed);
      }
    }
  }
  return Array.from(map.values()).join('; ');
}

function hasYtSessionCookie(cookie: string | null): boolean {
  if (!cookie) return false;
  return (
    cookie.includes('SAPISID=') ||
    cookie.includes('__Secure-3PAPISID=') ||
    cookie.includes('__Secure-1PAPISID=')
  );
}

const EXTRACT_SESSION_JS = `
(function() {
  try {
    var host = window.location.hostname || '';
    var cookie = document.cookie || '';
    var hasSapisid = cookie.indexOf('SAPISID=') !== -1 || cookie.indexOf('__Secure-3PAPISID=') !== -1 || cookie.indexOf('__Secure-1PAPISID=') !== -1;
    var ytcfgData = (window.ytcfg && window.ytcfg.data_) ? window.ytcfg.data_ : {};
    var ytGet = function(k) {
      return (window.ytcfg && typeof window.ytcfg.get === 'function' ? window.ytcfg.get(k) : undefined) || ytcfgData[k] || (window.yt && window.yt.config_ ? window.yt.config_[k] : undefined);
    };
    var loggedIn = Boolean(ytGet('LOGGED_IN')) || (host === 'music.youtube.com' && hasSapisid);
    if (host === 'music.youtube.com' && hasSapisid && loggedIn) {
      var imgEl = document.querySelector('ytmusic-settings-button img, #avatar-btn img');
      var avatar = imgEl ? imgEl.src : null;
      var name = ytGet('ACCOUNT_NAME') || 'YouTube Music User';
      var email = ytGet('ACTIVE_ACCOUNT_EMAIL') || ytGet('DELEGATED_SESSION_ID') || '';
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'YT_SESSION',
        cookie: cookie,
        visitorData: ytGet('VISITOR_DATA') || '',
        dataSyncId: ytGet('DATASYNC_ID') || '',
        authUser: String(ytGet('SESSION_INDEX') != null ? ytGet('SESSION_INDEX') : '0'),
        delegatedSessionId: ytGet('DELEGATED_SESSION_ID') || '',
        displayName: name,
        email: email,
        avatarUrl: avatar
      }));
    }
  } catch (e) {}
})();
true;
`;

function GoogleOAuthCard({
  theme,
  busy,
  onOAuthSuccess,
}: {
  theme: StrackTheme;
  busy: boolean;
  onOAuthSuccess: (accessToken?: string, idToken?: string) => Promise<void>;
}) {
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    androidClientId: GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID,
    scopes: [
      'openid',
      'profile',
      'email',
      'https://www.googleapis.com/auth/youtube',
      'https://www.googleapis.com/auth/youtube.force-ssl',
    ],
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const accessToken = response.authentication?.accessToken;
      const idToken = response.authentication?.idToken;
      if (accessToken || idToken) {
        onOAuthSuccess(accessToken ?? undefined, idToken ?? undefined);
      }
    }
  }, [response, onOAuthSuccess]);

  return (
    <BrutalButton
      label={busy ? 'Sincronizando OAuth...' : 'Google OAuth (Sync playlists directo)'}
      onPress={() => promptAsync()}
      disabled={!request || busy}
      bgColor={theme.accentCyan}
      icon={<ShieldCheck size={18} color="#0A0A0A" strokeWidth={2.5} />}
    />
  );
}

export default function GoogleAuthModal() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const { email, displayName, accounts, activeAccountId, setAuth, setAccounts, logout } =
    useAuthStore();

  const webViewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const [showWebLogin, setShowWebLogin] = useState(false);
  const [webUrl, setWebUrl] = useState(YT_MUSIC_LOGIN_URL);
  const [demoEmail, setDemoEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const capturedRef = useRef(false);

  const prewarmLibrarySync = async () => {
    await Promise.allSettled([strackthatApi.getPlaylists(), strackthatApi.getLikedTracks()]);
  };

  const completeSessionFromWeb = async (payload: {
    cookie?: string;
    visitorData?: string;
    dataSyncId?: string;
    authUser?: string;
    delegatedSessionId?: string;
    displayName?: string;
    email?: string;
    avatarUrl?: string | null;
  }) => {
    if (capturedRef.current) return;
    capturedRef.current = true;
    setBusy(true);
    setShowWebLogin(false);

    try {
      const nativeCookies = getWebViewCookies('https://music.youtube.com');
      const fullCookie = mergeCookieStrings(nativeCookies, payload.cookie ?? '');
      if (!hasYtSessionCookie(fullCookie)) {
        capturedRef.current = false;
        setBusy(false);
        return;
      }

      const safeEmail =
        payload.email && payload.email.includes('@')
          ? payload.email
          : `${(payload.displayName || 'ytmusic').toLowerCase().replace(/[^a-z0-9]/g, '')}@ytmusic.strackthat.app`;

      const auth = await strackthatApi.authWithGoogle({
        email: safeEmail,
        displayName: payload.displayName || 'Usuario YouTube Music',
        avatarUrl: payload.avatarUrl ?? undefined,
      });
      await setAuth(auth);

      await strackthatApi.linkYtMusicCookie(fullCookie, auth.activeAccountId ?? undefined, {
        visitorData: payload.visitorData || undefined,
        dataSyncId: payload.dataSyncId || undefined,
        authUser: payload.authUser || '0',
        delegatedSessionId: payload.delegatedSessionId || undefined,
      });
      const updated = auth.accounts.map((acc) =>
        acc.accountId === auth.activeAccountId ? { ...acc, hasInnerTubeSession: true } : acc
      );
      await setAccounts(auth.activeAccountId ?? null, updated);
      await prewarmLibrarySync();

      Alert.alert(
        'Cuenta conectada',
        `Sesión de Google y listas de YouTube Music sincronizadas como ${auth.displayName}.`
      );
    } catch (err) {
      capturedRef.current = false;
      Alert.alert(
        'Error al vincular',
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleWebMessage = async (event: WebViewMessageEvent) => {
    if (capturedRef.current || busy) return;
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        cookie?: string;
        visitorData?: string;
        dataSyncId?: string;
        authUser?: string;
        delegatedSessionId?: string;
        displayName?: string;
        email?: string;
        avatarUrl?: string | null;
      };
      if (payload.type !== 'YT_SESSION' || !payload.cookie) return;
      await completeSessionFromWeb(payload);
    } catch {
      // ignore malformed bridge message
    }
  };

  const tryNativeCookieCapture = () => {
    if (capturedRef.current || busy) return;
    const nativeCookies = getWebViewCookies('https://music.youtube.com');
    if (hasYtSessionCookie(nativeCookies)) {
      completeSessionFromWeb({ cookie: nativeCookies ?? '' });
    }
  };

  const handleOAuthSuccess = async (accessToken?: string, idToken?: string) => {
    setBusy(true);
    try {
      const auth = await strackthatApi.authWithGoogle({ accessToken, idToken });
      await setAuth(auth);
      await prewarmLibrarySync();
      Alert.alert(
        'OAuth conectado',
        `Playlists de YouTube Music sincronizadas con Google OAuth para ${auth.displayName}.`
      );
    } catch (err) {
      Alert.alert(
        'Error de OAuth',
        err instanceof Error ? err.message : 'No se pudo autenticar con Google OAuth'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLocalLogin = async () => {
    setBusy(true);
    try {
      const cleanEmail = demoEmail.trim() || 'jandro@strackthat.app';
      const auth = await strackthatApi.authWithGoogle({
        email: cleanEmail,
        displayName: cleanEmail.split('@')[0],
      });
      await setAuth(auth);
      Alert.alert('Perfil activo', `Conectado como ${auth.displayName}`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Error al conectar');
    } finally {
      setBusy(false);
    }
  };

  const handlePickAccount = async (accountId: string) => {
    try {
      const res = await strackthatApi.selectAccount(accountId);
      await setAccounts(res.activeAccountId, res.accounts);
      await prewarmLibrarySync();
      router.back();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No se pudo seleccionar la cuenta');
    }
  };

  const handleLogout = () => {
    Alert.alert('Cerrar sesión', '¿Quieres cerrar tu sesión actual de Google y YouTube Music?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Cerrar sesión',
        style: 'destructive',
        onPress: async () => {
          clearWebViewCookies();
          await logout();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <View>
            <Text style={[styles.eyebrow, { color: theme.accentCyan }]}>GOOGLE OAUTH & YT MUSIC</Text>
            <Text style={[styles.title, { color: theme.text }]}>CUENTA YOUTUBE MUSIC</Text>
          </View>
          <Pressable
            onPress={() => router.back()}
            style={[brutalCardStyle(theme), styles.closeBtn, { backgroundColor: theme.surface }]}
          >
            <X size={20} color={theme.text} strokeWidth={2.5} />
          </Pressable>
        </View>

        {email ? (
          <View
            style={[
              brutalCardStyle(theme, theme.accentLime),
              styles.activeBanner,
              { backgroundColor: theme.surfaceAlt },
            ]}
          >
            <ShieldCheck size={20} color={theme.accentLime} strokeWidth={2.5} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.activeName, { color: theme.text }]}>{displayName}</Text>
              <Text style={[styles.activeEmail, { color: theme.textMuted }]}>{email}</Text>
            </View>
            <Pressable
              onPress={handleLogout}
              style={[styles.logoutChip, { backgroundColor: theme.accentPink }]}
            >
              <LogOut size={14} color="#09090B" strokeWidth={2.5} />
              <Text style={styles.logoutChipText}>SALIR</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Opción 1: Google Sign-In + Sincronización automática de Playlists (sin tokens manuales) */}
        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <View style={styles.cardHead}>
            <Globe size={18} color={theme.accentLime} strokeWidth={2.5} />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Conectar Google & Sincronizar Playlists
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textMuted }]}>
            Inicia sesión con tu cuenta de Google sin pegar tokens ni cookies: tus playlists, Mixes diarios y "Me gusta" de YouTube Music se sincronizan automáticamente.
          </Text>

          <BrutalButton
            label={busy ? 'Conectando...' : 'Iniciar sesión con Google'}
            onPress={() => {
              capturedRef.current = false;
              setWebUrl(YT_MUSIC_LOGIN_URL);
              setShowWebLogin(true);
            }}
            disabled={busy}
            bgColor={theme.accentLime}
            icon={<LogIn size={18} color="#0A0A0A" strokeWidth={2.5} />}
          />

          {HAS_NATIVE_GOOGLE_OAUTH ? (
            <GoogleOAuthCard theme={theme} busy={busy} onOAuthSuccess={handleOAuthSuccess} />
          ) : null}

          {email ? (
            <BrutalButton
              label="Cerrar sesión actual"
              onPress={handleLogout}
              disabled={busy}
              bgColor={theme.accentPink}
              icon={<LogOut size={16} color="#09090B" strokeWidth={2.5} />}
            />
          ) : null}
        </View>

        {/* Opción 2: Perfil rápido local */}
        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <View style={styles.cardHead}>
            <KeyRound size={18} color={theme.accentCyan} strokeWidth={2.5} />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Acceso rápido con email (Nube Strackthat)
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textMuted }]}>
            Guarda tus Swipe Matches y playlists en la nube de Strackthat sin vincular tu cuenta de Google.
          </Text>
          <TextInput
            value={demoEmail}
            onChangeText={setDemoEmail}
            placeholder="tu.correo@gmail.com"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.borderSoft,
                color: theme.text,
              },
            ]}
          />
          <BrutalButton
            label="Entrar con este email"
            onPress={handleLocalLogin}
            bgColor={theme.accentCyan}
            disabled={busy}
          />
        </View>

        {/* Selector de cuenta YT Music */}
        {accounts.length > 0 ? (
          <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Canales / Cuentas disponibles
            </Text>
            {accounts.map((acc) => {
              const selected = acc.accountId === activeAccountId;
              return (
                <Pressable
                  key={acc.accountId}
                  onPress={() => handlePickAccount(acc.accountId)}
                  style={[
                    styles.accountRow,
                    {
                      backgroundColor: selected ? theme.accentLime : theme.surfaceAlt,
                      borderColor: selected ? theme.border : theme.borderSoft,
                    },
                  ]}
                >
                  <User size={20} color={selected ? '#0A0A0A' : theme.text} strokeWidth={2.5} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.accountName,
                        { color: selected ? '#0A0A0A' : theme.text },
                      ]}
                    >
                      {acc.channelTitle}
                    </Text>
                    <Text
                      style={[
                        styles.accountHandle,
                        { color: selected ? '#1A1A1A' : theme.textMuted },
                      ]}
                    >
                      {acc.hasInnerTubeSession
                        ? 'Google / YT Music sincronizado'
                        : acc.handle || 'Perfil Strackthat'}
                    </Text>
                  </View>
                  {selected ? (
                    <CheckCircle2 size={20} color="#0A0A0A" strokeWidth={2.5} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      {/* Modal WebView de Google / YouTube Music */}
      <Modal
        visible={showWebLogin}
        animationType="slide"
        onRequestClose={() => setShowWebLogin(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0A0A0A' }} edges={['top', 'bottom']}>
          <View style={styles.webHeader}>
            <Text style={styles.webTitle}>CONECTAR GOOGLE → YT MUSIC</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => {
                  webViewRef.current?.injectJavaScript(EXTRACT_SESSION_JS);
                  tryNativeCookieCapture();
                }}
                style={[styles.webBtn, { backgroundColor: '#C8FF00' }]}
              >
                <RefreshCw size={15} color="#0A0A0A" strokeWidth={2.5} />
                <Text style={styles.webBtnText}>Sincronizar</Text>
              </Pressable>
              <Pressable
                onPress={() => setShowWebLogin(false)}
                style={[styles.webBtn, { backgroundColor: '#FF4D8D' }]}
              >
                <X size={16} color="#0A0A0A" strokeWidth={2.5} />
              </Pressable>
            </View>
          </View>

          <SafeWebView
            ref={webViewRef}
            source={{ uri: webUrl }}
            userAgent={CHROME_MOBILE_UA}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            javaScriptEnabled
            domStorageEnabled
            onLoadEnd={() => {
              webViewRef.current?.injectJavaScript(EXTRACT_SESSION_JS);
            }}
            onNavigationStateChange={(nav: WebViewNavigation) => {
              if (nav.url.includes('music.youtube.com')) {
                setTimeout(() => {
                  webViewRef.current?.injectJavaScript(EXTRACT_SESSION_JS);
                  tryNativeCookieCapture();
                }, 1200);
              }
            }}
            onMessage={handleWebMessage}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.webLoading}>
                <ActivityIndicator size="large" color="#C8FF00" />
                <Text style={{ color: '#FFFFFF', fontWeight: '800', marginTop: 10 }}>
                  Cargando Google Login...
                </Text>
              </View>
            )}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 18, paddingBottom: 36, gap: 16 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 0.4 },
  closeBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
  },
  activeName: { fontSize: 15, fontWeight: '900' },
  activeEmail: { fontSize: 12, fontWeight: '600' },
  logoutChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 2,
    borderColor: '#09090B',
    borderRadius: 4,
  },
  logoutChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#09090B',
  },
  card: { padding: 16, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '900', textTransform: 'uppercase', flex: 1 },
  desc: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  input: {
    borderWidth: 1.5,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '700',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1.5,
    borderRadius: 4,
  },
  accountName: { fontSize: 14, fontWeight: '900' },
  accountHandle: { fontSize: 12, fontWeight: '600' },
  webHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#121214',
    borderBottomWidth: 2,
    borderBottomColor: '#2A2A2E',
  },
  webTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '900', letterSpacing: 0.6 },
  webBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: '#0A0A0A',
  },
  webBtnText: { color: '#0A0A0A', fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  webLoading: {
    position: 'absolute',
    inset: 0,
    backgroundColor: '#0A0A0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
