import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Check, LogOut, Palette, Server, UserCheck } from 'lucide-react-native';
import { BrutalButton } from '../../src/components/BrutalButton';
import { clearWebViewCookies } from '../../modules/yt-cookie-bridge';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { BackgroundThemeId, brutalCardStyle, STRACK_THEMES } from '../../src/theme/themes';

const THEME_OPTIONS: { id: BackgroundThemeId; label: string; previewBg: string; previewBorder: string }[] = [
  { id: 'black', label: 'Negro (Defecto)', previewBg: '#09090B', previewBorder: '#FAFAFA' },
  { id: 'white', label: 'Blanco', previewBg: '#F4F3EC', previewBorder: '#09090B' },
  { id: 'darkBlue', label: 'Azul Oscuro', previewBg: '#071024', previewBorder: '#38BDF8' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { themeId, apiUrl, setThemeId, setApiUrl } = useSettingsStore();
  const theme = STRACK_THEMES[themeId];
  const { email, displayName, avatarUrl, accounts, activeAccountId, logout } = useAuthStore();

  const [draftApiUrl, setDraftApiUrl] = useState(apiUrl);

  const activeAccount = accounts.find((a) => a.accountId === activeAccountId);
  const activeAvatar = activeAccount?.avatarUrl || avatarUrl || null;
  const activeName = activeAccount?.channelTitle || displayName || 'Cuenta conectada';

  const handleSaveUrl = async () => {
    await setApiUrl(draftApiUrl);
    Alert.alert('Guardado', 'URL del servidor actualizada.');
  };

  const handleLogout = () => {
    Alert.alert('Cerrar sesión', '¿Seguro que quieres cerrar tu sesión de Google y YouTube Music?', [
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
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 156 + Math.max(insets.bottom, 10) },
        ]}
      >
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
                      borderWidth: selected ? 3 : 1.5,
                    },
                  ]}
                >
                  {selected ? (
                    <View style={[styles.checkBadge, { backgroundColor: theme.accentLime }]}>
                      <Check size={12} color="#09090B" strokeWidth={3} />
                    </View>
                  ) : null}
                  <Text
                    style={[
                      styles.themeLabel,
                      { color: opt.id === 'white' ? '#09090B' : '#FFFFFF' },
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

          {email ? (
            <View style={styles.accountSummary}>
              {activeAvatar ? (
                <Image source={{ uri: activeAvatar }} style={styles.accountAvatar} />
              ) : null}
              <Text style={[styles.infoText, { color: theme.textMuted, flex: 1 }]}>
                {`Conectado: ${activeName}\n${activeAccount?.handle || email}`}
              </Text>
            </View>
          ) : (
            <Text style={[styles.infoText, { color: theme.textMuted }]}>
              No hay cuenta Google conectada todavía.
            </Text>
          )}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <BrutalButton
              label={email ? 'Cambiar cuenta' : 'Iniciar con Google'}
              onPress={() => router.push('/auth')}
              bgColor={theme.accentCyan}
              style={{ flex: 1 }}
            />
            {email ? (
              <BrutalButton
                label="Cerrar sesión"
                onPress={handleLogout}
                bgColor={theme.accentPink}
                icon={<LogOut size={16} color="#09090B" strokeWidth={2.5} />}
              />
            ) : null}
          </View>
        </View>

        {/* URL del Backend */}
        <View style={[brutalCardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <Server size={18} color={theme.accentPink} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>SERVIDOR BACKEND</Text>
          </View>
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            Por defecto conectado a Cloudflare Workers. Puedes cambiarlo a tu backend Kotlin local si lo prefieres.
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
                borderColor: theme.borderSoft,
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
  content: { padding: 16, gap: 16 },
  headerTitle: { fontSize: 20, fontWeight: '900', letterSpacing: 0.4 },
  section: { padding: 14, gap: 12 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
  themeGrid: { flexDirection: 'row', gap: 10 },
  themeCard: {
    flex: 1,
    height: 76,
    borderRadius: 6,
    padding: 8,
    justifyContent: 'flex-end',
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeLabel: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  accountSummary: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: '#00E5FF',
  },
  infoText: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  input: {
    borderWidth: 1.5,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
});
