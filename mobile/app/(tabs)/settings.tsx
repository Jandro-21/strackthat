import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Check, KeyRound, Palette, Server, UserCheck } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { BrutalButton } from '../../src/components/BrutalButton';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { BackgroundThemeId, brutalCardStyle, STRACK_THEMES } from '../../src/theme/themes';

const THEME_OPTIONS: { id: BackgroundThemeId; label: string; previewBg: string; previewBorder: string }[] = [
  { id: 'black', label: 'Negro (Defecto)', previewBg: '#0A0A0A', previewBorder: '#FFFFFF' },
  { id: 'white', label: 'Blanco', previewBg: '#F7F7F2', previewBorder: '#000000' },
  { id: 'darkBlue', label: 'Azul Oscuro', previewBg: '#081126', previewBorder: '#00E5FF' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { themeId, apiUrl, setThemeId, setApiUrl } = useSettingsStore();
  const theme = STRACK_THEMES[themeId];
  const { email, displayName, accounts, activeAccountId, logout } = useAuthStore();

  const [draftApiUrl, setDraftApiUrl] = useState(apiUrl);
  const [ytCookie, setYtCookie] = useState('');

  const activeAccount = accounts.find((a) => a.accountId === activeAccountId);

  const handleSaveUrl = async () => {
    await setApiUrl(draftApiUrl);
    Alert.alert('Guardado', 'URL del backend Kotlin actualizada.');
  };

  const handleBindCookie = async () => {
    if (!ytCookie.trim()) return;
    try {
      await strackthatApi.linkYtMusicCookie(ytCookie.trim(), activeAccountId ?? undefined);
      setYtCookie('');
      Alert.alert('Sesión vinculada', 'Tus "Me gusta" y Mixes ahora sincronizan con YouTube Music.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'No se pudo vincular la cookie');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>AJUSTES DE STRACKTHAT</Text>

        {/* Tema Neobrutalista */}
        <View style={[brutalCardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <Palette size={18} color={theme.accentLime} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>FONDO NEOBRUTALISTA</Text>
          </View>

          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => {
              const selected = themeId === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setThemeId(opt.id)}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: opt.previewBg,
                      borderColor: selected ? theme.accentLime : opt.previewBorder,
                      borderWidth: selected ? 3.5 : 2,
                    },
                  ]}
                >
                  {selected ? (
                    <View style={[styles.checkBadge, { backgroundColor: theme.accentLime }]}>
                      <Check size={12} color="#0A0A0A" strokeWidth={3} />
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.themeLabel,
                      { color: opt.id === 'white' ? '#0A0A0A' : '#FFFFFF' },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Cuenta Google / YouTube Music */}
        <View style={[brutalCardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <UserCheck size={18} color={theme.accentCyan} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>CUENTA GOOGLE & YT MUSIC</Text>
          </View>

          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            {email
              ? `Conectado: ${displayName} (${email})\nCanal YT Music: ${activeAccount?.channelTitle ?? 'Principal'}`
              : 'No hay cuenta Google conectada todavía.'}
          </Text>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <BrutalButton
              label={email ? 'Cambiar cuenta' : 'Iniciar con Google'}
              onPress={() => router.push('/auth')}
              bgColor={theme.accentCyan}
              style={{ flex: 1 }}
            />
            {email ? (
              <BrutalButton label="Salir" onPress={logout} bgColor={theme.accentPink} />
            ) : null}
          </View>
        </View>

        {/* Cookie InnerTube (opcional estilo Metrolist) */}
        <View style={[brutalCardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <KeyRound size={18} color={theme.accentYellow} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              SESIÓN INNERTUBE (ESTILO METROLIST)
            </Text>
          </View>
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            Pega tus cookies de music.youtube.com (SAPISID) si quieres sincronizar tus "Me gusta" y Mixes privados directamente con YouTube Music.
          </Text>
          <TextInput
            value={ytCookie}
            onChangeText={setYtCookie}
            placeholder="SAPISID=...; __Secure-3PAPISID=..."
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />
          <BrutalButton
            label="Vincular Cookie YT Music"
            onPress={handleBindCookie}
            bgColor={theme.accentYellow}
          />
        </View>

        {/* URL del Backend Kotlin */}
        <View style={[brutalCardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <Server size={18} color={theme.accentPink} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>SERVIDOR BACKEND KOTLIN</Text>
          </View>
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            En móvil físico con Expo Go, usa la IP local de tu PC (ej. http://192.168.1.50:8080).
          </Text>
          <TextInput
            value={draftApiUrl}
            onChangeText={setDraftApiUrl}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />
          <BrutalButton label="Guardar URL" onPress={handleSaveUrl} bgColor={theme.accentLime} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, paddingBottom: 140, gap: 16 },
  headerTitle: { fontSize: 20, fontWeight: '900' },
  section: { padding: 14, gap: 12 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '900' },
  themeGrid: { flexDirection: 'row', gap: 10 },
  themeCard: {
    flex: 1,
    height: 76,
    borderRadius: 4,
    padding: 8,
    justifyContent: 'flex-end',
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeLabel: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  infoText: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  input: {
    borderWidth: 2,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
});
