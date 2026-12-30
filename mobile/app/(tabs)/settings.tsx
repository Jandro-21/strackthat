import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Check, LogOut, Moon, Palette, Server, Sun, UserCheck } from 'lucide-react-native';
import { BrutalButton } from '../../src/components/BrutalButton';
import { clearWebViewCookies } from '../../modules/yt-cookie-bridge';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import {
  cardStyle,
  ColorMode,
  resolveTheme,
  STRACK_THEMES,
  VISUAL_STYLES,
  VisualStyleId,
} from '../../src/theme/themes';

const MODE_OPTIONS: { id: ColorMode; label: string; icon: 'sun' | 'moon' }[] = [
  { id: 'light', label: 'Claro', icon: 'sun' },
  { id: 'dark', label: 'Oscuro', icon: 'moon' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { styleId, mode, apiUrl, setStyleId, setMode, setApiUrl } = useSettingsStore();
  const theme = resolveTheme(styleId, mode);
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

        {/* Estilo visual */}
        <View style={[cardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <Palette size={18} color={theme.accentLime} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>ESTILO VISUAL</Text>
          </View>

          <View style={styles.styleGrid}>
            {VISUAL_STYLES.map((opt) => {
              const preview = STRACK_THEMES[`${opt.id}-${mode}`];
              const selected = styleId === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setStyleId(opt.id as VisualStyleId)}
                  style={[
                    styles.styleCard,
                    {
                      backgroundColor: preview.bg,
                      borderColor: selected ? theme.accentLime : preview.borderSoft,
                      borderWidth: selected ? 2.5 : 1.5,
                    },
                  ]}
                >
                  {selected ? (
                    <View style={[styles.checkBadge, { backgroundColor: theme.accentLime }]}>
                      <Check size={12} color={theme.onAccent} strokeWidth={3} />
                    </View>
                  ) : null}
                  {/* Mini tarjeta de muestra con la estética del estilo */}
                  <View
                    style={[
                      styles.miniCard,
                      cardStyle(preview),
                      { shadowColor: preview.accentPink },
                    ]}
                  >
                    <View style={[styles.miniAccent, { backgroundColor: preview.accentLime }]} />
                    <View style={[styles.miniLine, { backgroundColor: preview.textMuted }]} />
                  </View>
                  <Text style={[styles.styleLabel, { color: preview.text }]}>{opt.label}</Text>
                  <Text numberOfLines={2} style={[styles.styleDesc, { color: preview.textMuted }]}>
                    {opt.description}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Modo claro / oscuro */}
        <View style={[cardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <Palette size={18} color={theme.accentCyan} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>MODO DE COLOR</Text>
          </View>

          <View style={styles.modeRow}>
            {MODE_OPTIONS.map((opt) => {
              const selected = mode === opt.id;
              const preview = STRACK_THEMES[`${styleId}-${opt.id}`];
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setMode(opt.id)}
                  style={[
                    styles.modeCard,
                    {
                      backgroundColor: preview.bg,
                      borderColor: selected ? theme.accentLime : preview.borderSoft,
                      borderWidth: selected ? 2.5 : 1.5,
                    },
                  ]}
                >
                  {opt.icon === 'sun' ? (
                    <Sun size={18} color={preview.text} strokeWidth={2.5} />
                  ) : (
                    <Moon size={18} color={preview.text} strokeWidth={2.5} />
                  )}
                  <Text style={[styles.modeLabel, { color: preview.text }]}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Cuenta Google / YouTube Music */}
        <View style={[cardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHead}>
            <UserCheck size={18} color={theme.accentCyan} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>CUENTA GOOGLE & YT MUSIC</Text>
          </View>

          {email ? (
            <View style={styles.accountSummary}>
              {activeAvatar ? (
                <Image
                  source={{ uri: activeAvatar }}
                  style={[styles.accountAvatar, { borderColor: theme.accentCyan }]}
                />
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
                icon={<LogOut size={16} color={theme.onAccent} strokeWidth={2.5} />}
              />
            ) : null}
          </View>
        </View>

        {/* URL del Backend */}
        <View style={[cardStyle(theme), styles.section, { backgroundColor: theme.surface }]}>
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
                borderRadius: theme.accentRadius,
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
  styleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  styleCard: {
    width: '47%',
    flexGrow: 1,
    minHeight: 128,
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  miniCard: {
    padding: 8,
    gap: 5,
    minHeight: 46,
    justifyContent: 'center',
  },
  miniAccent: { height: 8, width: 34, borderRadius: 4 },
  miniLine: { height: 4, width: '70%', borderRadius: 2, opacity: 0.6 },
  styleLabel: { fontSize: 12, fontWeight: '900' },
  styleDesc: { fontSize: 10, fontWeight: '600', lineHeight: 13 },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 10,
  },
  modeLabel: { fontSize: 13, fontWeight: '900' },
  accountSummary: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
  },
  infoText: { fontSize: 12, fontWeight: '600', lineHeight: 18 },
  input: {
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
});