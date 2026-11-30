import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { CheckCircle2, LogIn, User, X } from 'lucide-react-native';
import { strackthatApi } from '../src/api/client';
import { BrutalButton } from '../src/components/BrutalButton';
import { useAuthStore } from '../src/store/useAuthStore';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { brutalCardStyle } from '../src/theme/themes';

WebBrowser.maybeCompleteAuthSession();

export default function GoogleAuthModal() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const { accounts, activeAccountId, setAuth, setAccounts } = useAuthStore();

  const [demoEmail, setDemoEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: webClientId || 'placeholder-web-client-id',
    androidClientId: androidClientId || undefined,
    iosClientId: iosClientId || undefined,
    scopes: ['openid', 'profile', 'email', 'https://www.googleapis.com/auth/youtube.readonly'],
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const token = response.authentication?.accessToken;
      const idToken = response.authentication?.idToken;
      setBusy(true);
      strackthatApi
        .authWithGoogle({ accessToken: token ?? undefined, idToken: idToken ?? undefined })
        .then((res) => setAuth(res))
        .catch((err) => Alert.alert('Error de Auth', err.message))
        .finally(() => setBusy(false));
    }
  }, [response, setAuth]);

  const handleGooglePress = async () => {
    if (!webClientId && !androidClientId && !iosClientId) {
      Alert.alert(
        'Configura OAuth de Google',
        'Añade EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / ANDROID_CLIENT_ID en .env o usa el acceso rápido local más abajo.'
      );
      return;
    }
    await promptAsync();
  };

  const handleLocalLogin = async () => {
    setBusy(true);
    try {
      const auth = await strackthatApi.authWithGoogle({
        email: demoEmail.trim() || 'jandro@strackthat.app',
        displayName: (demoEmail.trim() || 'Jandro').split('@')[0],
      });
      await setAuth(auth);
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
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <Text style={[styles.title, { color: theme.text }]}>CONECTAR YOUTUBE MUSIC</Text>
          <Pressable
            onPress={() => router.back()}
            style={[brutalCardStyle(theme), styles.closeBtn, { backgroundColor: theme.surface }]}
          >
            <X size={20} color={theme.text} strokeWidth={2.5} />
          </Pressable>
        </View>

        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>1. Google OAuth</Text>
          <Text style={[styles.desc, { color: theme.textMuted }]}>
            Inicia sesión con Google para listar tus canales / cuentas de marca de YouTube Music y elegir cuál usar en Strackthat.
          </Text>
          <BrutalButton
            label={busy ? 'Conectando...' : 'Continuar con Google'}
            onPress={handleGooglePress}
            disabled={!request || busy}
            bgColor={theme.accentLime}
            icon={<LogIn size={18} color="#0A0A0A" strokeWidth={2.5} />}
          />
        </View>

        <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            Acceso rápido local (Dev / Sin OAuth)
          </Text>
          <TextInput
            value={demoEmail}
            onChangeText={setDemoEmail}
            placeholder="tu.correo@gmail.com"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            style={[
              styles.input,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border, color: theme.text },
            ]}
          />
          <BrutalButton
            label="Entrar con perfil local"
            onPress={handleLocalLogin}
            bgColor={theme.accentCyan}
            disabled={busy}
          />
        </View>

        {accounts.length > 0 ? (
          <View style={[brutalCardStyle(theme), styles.card, { backgroundColor: theme.surface }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              2. Elige tu cuenta de YouTube Music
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
                      borderColor: theme.border,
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
                    {acc.handle ? (
                      <Text
                        style={[
                          styles.accountHandle,
                          { color: selected ? '#1A1A1A' : theme.textMuted },
                        ]}
                      >
                        {acc.handle}
                      </Text>
                    ) : null}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, gap: 16 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontSize: 19, fontWeight: '900' },
  closeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 14, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '900', textTransform: 'uppercase' },
  desc: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  input: {
    borderWidth: 2,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '700',
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 2,
    borderRadius: 2,
  },
  accountName: { fontSize: 14, fontWeight: '900' },
  accountHandle: { fontSize: 12, fontWeight: '600' },
});
