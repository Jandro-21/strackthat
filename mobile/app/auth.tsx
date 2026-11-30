import React, { useRef, useState } from 'react';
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
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
const SafeWebView = WebView as unknown as React.ComponentType<any>;
import {
  CheckCircle2,
  Globe,
  KeyRound,
  LogIn,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react-native';
import { strackthatApi } from '../src/api/client';
import { BrutalButton } from '../src/components/BrutalButton';
import { getWebViewCookies } from '../modules/yt-cookie-bridge';
import { useAuthStore } from '../src/store/useAuthStore';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { brutalCardStyle } from '../src/theme/themes';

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

export default function GoogleAuthModal() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const { email, displayName, accounts, activeAccountId, setAuth, setAccounts } = useAuthStore();

  const webViewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const [showWebLogin, setShowWebLogin] = useState(false);
  const [webUrl, setWebUrl] = useState(YT_MUSIC_LOGIN_URL);
  const [demoEmail, setDemoEmail] = useState('');
  const [manualCookie, setManualCookie] = useState('');
  const [busy, setBusy] = useState(false);
  const [capturedOnce, setCapturedOnce] = useState(false);

  const handleWebMessage = async (event: WebViewMessageEvent) => {
    if (capturedOnce || busy) return;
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

      setCapturedOnce(true);
      setBusy(true);
      setShowWebLogin(false);

      // Combine JS cookie with full Android WebView CookieManager (captures HttpOnly SID/HSID/SSID/3PSID)
      const nativeCookies = getWebViewCookies('https://music.youtube.com');
      const fullCookie = mergeCookieStrings(nativeCookies, payload.cookie);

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

      Alert.alert(
        'Cuenta conectada',
        `Sesión completa de YouTube Music vinculada como ${auth.displayName}.`
      );
    } catch (err) {
      setCapturedOnce(false);
      Alert.alert(
        'Error al vincular',
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleManualCookieLink = async () => {
    const clean = manualCookie.trim();
    if (!clean.includes('SAPISID=') && !clean.includes('__Secure-3PAPISID=')) {
      Alert.alert(
        'Cookie inválida',
        'La cookie debe incluir SAPISID o __Secure-3PAPISID de music.youtube.com.'
      );
      return;
    }
    setBusy(true);
    try {
      let currentActiveId = activeAccountId;
      if (!email) {
        const auth = await strackthatApi.authWithGoogle({
          email: demoEmail.trim() || 'jandro@strackthat.app',
          displayName: (demoEmail.trim() || 'jandro').split('@')[0],
        });
        await setAuth(auth);
        currentActiveId = auth.activeAccountId ?? null;
      }
      await strackthatApi.linkYtMusicCookie(clean, currentActiveId ?? undefined);
      Alert.alert('Vinculado', 'Cookie de InnerTube guardada estilo Metrolist.');
      setManualCookie('');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No se pudo guardar la cookie');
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
      router.back();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No se pudo seleccionar la cuenta');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <View>
            <Text style={[styles.eyebrow, { color: theme.accentCyan }]}>GOOGLE & INNERTUBE</Text>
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
          </View>
        ) : null}

        {/* Opción 1: WebView oficial estilo Metrolist */}
        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <View style={styles.cardHead}>
            <Globe size={18} color={theme.accentLime} strokeWidth={2.5} />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Inicio real con Google (Estilo Metrolist)
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textMuted }]}>
            Inicia sesión con tu cuenta de Google dentro de YouTube Music, elige tu canal y sincroniza tus Mixes diarios y la playlist de Me gusta automáticamente.
          </Text>
          <BrutalButton
            label={busy ? 'Conectando...' : 'Iniciar sesión con Google'}
            onPress={() => {
              setCapturedOnce(false);
              setWebUrl(YT_MUSIC_LOGIN_URL);
              setShowWebLogin(true);
            }}
            disabled={busy}
            bgColor={theme.accentLime}
            icon={<LogIn size={18} color="#0A0A0A" strokeWidth={2.5} />}
          />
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
            Guarda tus Swipe Matches, Mixes y playlists exportadas en la nube de Strackthat sin vincular cookies de YouTube.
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

        {/* Opción 3: Cookie manual estilo Metrolist */}
        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <View style={styles.cardHead}>
            <ShieldCheck size={18} color={theme.accentYellow} strokeWidth={2.5} />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Cookie InnerTube directa (Avanzado)
            </Text>
          </View>
          <Text style={[styles.desc, { color: theme.textMuted }]}>
            Igual que en Metrolist: pega la cabecera Cookie completa de music.youtube.com (incluyendo SAPISID y SID) para habilitar playlists privadas y exportación garantizada.
          </Text>
          <TextInput
            value={manualCookie}
            onChangeText={setManualCookie}
            placeholder="SAPISID=...; SID=...; HSID=..."
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            multiline
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.borderSoft,
                color: theme.text,
                minHeight: 64,
              },
            ]}
          />
          <BrutalButton
            label="Guardar Cookie InnerTube"
            onPress={handleManualCookieLink}
            bgColor={theme.accentYellow}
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
                      {acc.hasInnerTubeSession ? 'Sesión YT Music activa' : acc.handle || 'Perfil Strackthat'}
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
      <Modal visible={showWebLogin} animationType="slide" onRequestClose={() => setShowWebLogin(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0A0A0A' }} edges={['top', 'bottom']}>
          <View style={styles.webHeader}>
            <Text style={styles.webTitle}>CONECTAR GOOGLE → YT MUSIC</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => webViewRef.current?.injectJavaScript(EXTRACT_SESSION_JS)}
                style={[styles.webBtn, { backgroundColor: '#C8FF00' }]}
              >
                <RefreshCw size={15} color="#0A0A0A" strokeWidth={2.5} />
                <Text style={styles.webBtnText}>Capturar</Text>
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
