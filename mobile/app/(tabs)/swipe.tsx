import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Heart, Pause, Play, RefreshCw, Sparkles, Volume2, X } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { audioEngine } from '../../src/audio/AudioEngine';
import { BrutalButton } from '../../src/components/BrutalButton';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { cardStyle } from '../../src/theme/themes';
import { SwipeCandidate, SwipeDirection } from '../../src/types/music';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.27;
const GENRE_CHIPS = ['Todo', 'Synthwave', 'Indie Rock', 'Urban Trap', 'Lo-Fi'];

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function SwipeScreen() {
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const hasMiniPlayer = usePlayerStore((s) => Boolean(s.currentTrack));

  const [deck, setDeck] = useState<SwipeCandidate[]>([]);
  const [selectedGenre, setSelectedGenre] = useState('Todo');
  const [loading, setLoading] = useState(true);
  const [previewElapsedMs, setPreviewElapsedMs] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [matchBanner, setMatchBanner] = useState<string | null>(null);
  const [isScreenFocused, setIsScreenFocused] = useState(true);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const currentCandidate = deck[0] ?? null;
  const nextCandidate = deck[1] ?? null;

  // Stop swipe preview immediately when leaving Swipe mode (tab switch or backgrounding)
  // while keeping normal playback untouched in background.
  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      return () => {
        setIsScreenFocused(false);
        setPreviewPlaying(false);
        audioEngine.stopPreview();
      };
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && isScreenFocused) {
        setPreviewPlaying(false);
        audioEngine.stopPreview();
      }
    });
    return () => sub.remove();
  }, [isScreenFocused]);

  const loadDeck = useCallback(async (genre: string) => {
    try {
      setLoading(true);
      setPreviewError(null);
      audioEngine.stopPreview();
      const filter = genre === 'Todo' ? undefined : genre;
      const items = await strackthatApi.getSwipeDeck(15, filter);
      setDeck(items);
    } catch {
      setDeck([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeck(selectedGenre);
    return () => {
      audioEngine.stopPreview();
    };
  }, [selectedGenre, loadDeck]);

  useEffect(() => {
    if (!isScreenFocused || !currentCandidate) {
      audioEngine.stopPreview();
      return;
    }
    setPreviewElapsedMs(0);
    setPreviewPlaying(true);
    setPreviewError(null);
    audioEngine.startSwipePreview(
      currentCandidate.track.videoId,
      currentCandidate.previewStartMs,
      currentCandidate.previewDurationMs,
      (elapsed) => setPreviewElapsedMs(elapsed),
      (err) => setPreviewError(err)
    );
  }, [isScreenFocused, currentCandidate?.track.videoId]);

  const completeSwipe = useCallback(
    async (direction: SwipeDirection) => {
      const card = deck[0];
      if (!card) return;

      if (direction === 'LEFT') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        setMatchBanner(`MATCH! "${card.track.title}" → Me Gusta`);
        setTimeout(() => setMatchBanner(null), 2200);
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }

      setDeck((prev) => prev.slice(1));
      translateX.value = 0;
      translateY.value = 0;

      strackthatApi
        .sendSwipeAction(card.track.videoId, direction, card.track)
        .catch(() => undefined);

      if (deck.length <= 3) {
        const filter = selectedGenre === 'Todo' ? undefined : selectedGenre;
        strackthatApi
          .getSwipeDeck(10, filter)
          .then((more) => {
            setDeck((prev) => {
              const existing = new Set(prev.map((c) => c.track.videoId));
              return [...prev, ...more.filter((m) => !existing.has(m.track.videoId))];
            });
          })
          .catch(() => undefined);
      }
    },
    [deck, selectedGenre, translateX, translateY]
  );

  const triggerButtonSwipe = (direction: SwipeDirection) => {
    const targetX = direction === 'LEFT' ? -SCREEN_WIDTH * 1.4 : SCREEN_WIDTH * 1.4;
    translateX.value = withTiming(targetX, { duration: 240 }, (finished) => {
      if (finished) {
        runOnJS(completeSwipe)(direction);
      }
    });
  };

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      translateX.value = event.translationX;
      translateY.value = event.translationY * 0.22;
    })
    .onEnd(() => {
      if (translateX.value < -SWIPE_THRESHOLD) {
        translateX.value = withTiming(-SCREEN_WIDTH * 1.4, { duration: 220 }, () => {
          runOnJS(completeSwipe)('LEFT');
        });
      } else if (translateX.value > SWIPE_THRESHOLD) {
        translateX.value = withTiming(SCREEN_WIDTH * 1.4, { duration: 220 }, () => {
          runOnJS(completeSwipe)('RIGHT');
        });
      } else {
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
      }
    });

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const rotateDeg = interpolate(
      translateX.value,
      [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
      [-11, 0, 11]
    );
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  });

  const matchOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-SWIPE_THRESHOLD, -20, 0], [1, 0.2, 0]),
  }));

  const skipOverlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 20, SWIPE_THRESHOLD], [0, 0.2, 1]),
  }));

  const previewProgressPct = currentCandidate
    ? Math.min(100, (previewElapsedMs / currentCandidate.previewDurationMs) * 100)
    : 0;

  const bottomReserve = 72 + Math.max(insets.bottom, 10) + (hasMiniPlayer ? 72 : 8);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.bg, paddingBottom: bottomReserve }]}
      edges={['top']}
    >
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>SWIPE RADAR</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            ← Izquierda = MATCH • Derecha = Skip →
          </Text>
        </View>
        <Pressable
          onPress={() => loadDeck(selectedGenre)}
          style={[
            cardStyle(theme),
            styles.iconSquare,
            {
              backgroundColor: theme.accentYellow,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              borderRadius: theme.accentRadius,
            },
          ]}
        >
          <RefreshCw size={17} color={theme.onAccent} strokeWidth={2.5} />
        </Pressable>
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {GENRE_CHIPS.map((genre) => {
            const active = selectedGenre === genre;
            return (
              <Pressable
                key={genre}
                onPress={() => setSelectedGenre(genre)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accentLime : theme.surface,
                    borderColor: active ? theme.accentBorderColor : theme.borderSoft,
                    borderWidth: active ? theme.accentBorderWidth : 1.5,
                    borderRadius: theme.accentRadius,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? theme.onAccent : theme.text }]}>
                  {genre}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {matchBanner ? (
        <View
          style={[
            styles.matchToast,
            {
              backgroundColor: theme.accentLime,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              borderRadius: theme.accentRadius,
            },
          ]}
        >
          <Sparkles size={15} color={theme.onAccent} strokeWidth={2.5} />
          <Text numberOfLines={1} style={[styles.matchToastText, { color: theme.onAccent }]}>
            {matchBanner}
          </Text>
        </View>
      ) : null}

      <View style={styles.deckArea}>
        {loading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator size="large" color={theme.accentLime} />
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Preparando previews aleatorios de 15s...
            </Text>
          </View>
        ) : !currentCandidate ? (
          <View style={[cardStyle(theme), styles.emptyCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Sin más canciones en la pila
            </Text>
            <BrutalButton label="Recargar Deck" onPress={() => loadDeck(selectedGenre)} />
          </View>
        ) : (
          <View style={styles.stackWrap}>
            {nextCandidate ? (
              <View
                pointerEvents="none"
                style={[
                  cardStyle(theme, theme.borderSoft),
                  styles.peekCard,
                  { backgroundColor: theme.surfaceAlt },
                ]}
              >
                <Image source={{ uri: nextCandidate.track.thumbnailUrl }} style={styles.peekArt} />
              </View>
            ) : null}

            <GestureDetector gesture={panGesture}>
              <Animated.View
                style={[
                  cardStyle(theme, theme.accentCyan),
                  styles.card,
                  { backgroundColor: theme.surface },
                  cardAnimatedStyle,
                ]}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.stamp,
                    styles.stampLeft,
                    {
                      backgroundColor: theme.accentLime,
                      borderColor: theme.accentBorderColor,
                      borderWidth: theme.accentBorderWidth,
                      borderRadius: theme.accentRadius,
                    },
                    matchOverlayStyle,
                  ]}
                >
                  <Text style={[styles.stampText, { color: theme.onAccent }]}>MATCH!</Text>
                </Animated.View>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.stamp,
                    styles.stampRight,
                    {
                      backgroundColor: theme.accentPink,
                      borderColor: theme.accentBorderColor,
                      borderWidth: theme.accentBorderWidth,
                      borderRadius: theme.accentRadius,
                    },
                    skipOverlayStyle,
                  ]}
                >
                  <Text style={[styles.stampText, { color: theme.onAccent }]}>SKIP</Text>
                </Animated.View>

                <View style={styles.artFrame}>
                  <Image
                    source={{ uri: currentCandidate.track.thumbnailUrl }}
                    style={[
                      styles.coverArt,
                      { borderColor: theme.borderSoft, borderRadius: theme.coverRadius },
                    ]}
                  />
                  <View
                    style={[
                      styles.previewBadge,
                      {
                        backgroundColor: theme.accentCyan,
                        borderColor: theme.accentBorderColor,
                        borderWidth: theme.accentBorderWidth,
                        borderRadius: theme.accentRadius,
                      },
                    ]}
                  >
                    <Volume2 size={12} color={theme.onAccent} strokeWidth={2.5} />
                    <Text style={[styles.tagText, { color: theme.onAccent }]}>
                      {formatMs(currentCandidate.previewStartMs)} • 15S
                    </Text>
                  </View>
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor: theme.accentYellow,
                          borderColor: theme.accentBorderColor,
                          borderWidth: theme.accentBorderWidth,
                          borderRadius: theme.accentRadius,
                        },
                      ]}
                    >
                      <Text style={[styles.tagText, { color: theme.onAccent }]}>
                        {currentCandidate.track.genre || 'Descubrimiento'}
                      </Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.reasonText, { color: theme.accentLime }]}>
                      {currentCandidate.reason}
                    </Text>
                  </View>

                  <Text numberOfLines={1} style={[styles.trackTitle, { color: theme.text }]}>
                    {currentCandidate.track.title}
                  </Text>
                  <Text numberOfLines={1} style={[styles.trackArtist, { color: theme.textMuted }]}>
                    {currentCandidate.track.artist}
                  </Text>

                  <View style={styles.previewProgressWrap}>
                    <View
                      style={[
                        styles.previewTrack,
                        { backgroundColor: theme.surfaceAlt, borderColor: theme.borderSoft },
                      ]}
                    >
                      <View
                        style={[
                          styles.previewFill,
                          { width: `${previewProgressPct}%`, backgroundColor: theme.accentLime },
                        ]}
                      />
                    </View>
                    <Text style={[styles.timerText, { color: previewError ? theme.accentPink : theme.textMuted }]}>
                      {previewError ? previewError : `${formatMs(previewElapsedMs)} / 0:15`}
                    </Text>
                  </View>
                </View>
              </Animated.View>
            </GestureDetector>
          </View>
        )}
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => triggerButtonSwipe('LEFT')}
          disabled={!currentCandidate}
          style={[
            cardStyle(theme),
            styles.circleAction,
            {
              backgroundColor: theme.accentLime,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              opacity: currentCandidate ? 1 : 0.4,
            },
          ]}
        >
          <Heart size={24} color={theme.onAccent} fill={theme.onAccent} strokeWidth={2.5} />
          <Text style={[styles.actionHint, { color: theme.onAccent }]}>MATCH</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            const playing = audioEngine.togglePreviewPlayPause();
            setPreviewPlaying(playing);
          }}
          disabled={!currentCandidate}
          style={[
            cardStyle(theme),
            styles.pauseAction,
            {
              backgroundColor: theme.accentYellow,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              opacity: currentCandidate ? 1 : 0.4,
            },
          ]}
        >
          {previewPlaying ? (
            <Pause size={21} color={theme.onAccent} strokeWidth={2.5} />
          ) : (
            <Play size={21} color={theme.onAccent} fill={theme.onAccent} strokeWidth={2.5} />
          )}
        </Pressable>

        <Pressable
          onPress={() => triggerButtonSwipe('RIGHT')}
          disabled={!currentCandidate}
          style={[
            cardStyle(theme),
            styles.circleAction,
            {
              backgroundColor: theme.accentPink,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              opacity: currentCandidate ? 1 : 0.4,
            },
          ]}
        >
          <X size={24} color={theme.onAccent} strokeWidth={3} />
          <Text style={[styles.actionHint, { color: theme.onAccent }]}>SKIP</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 0.8 },
  subtitle: { fontSize: 11, fontWeight: '700' },
  iconSquare: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  chipsRow: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 4, paddingHorizontal: 11, paddingVertical: 5 },
  chipText: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  matchToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  matchToastText: { fontWeight: '900', fontSize: 11, textTransform: 'uppercase' },
  deckArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  stackWrap: { width: '100%', maxWidth: 360, alignItems: 'center', justifyContent: 'center' },
  peekCard: {
    position: 'absolute',
    width: '94%',
    height: '92%',
    transform: [{ translateY: 12 }],
    padding: 12,
    opacity: 0.55,
  },
  peekArt: { width: '100%', height: '65%', borderRadius: 4 },
  emptyBox: { alignItems: 'center', gap: 10 },
  emptyCard: { padding: 24, alignItems: 'center', gap: 14 },
  emptyTitle: { fontSize: 16, fontWeight: '900' },
  card: { width: '100%', padding: 12, gap: 10 },
  artFrame: { position: 'relative' },
  coverArt: { width: '100%', aspectRatio: 1.32, borderWidth: 1.5 },
  previewBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  stamp: {
    position: 'absolute',
    top: 22,
    zIndex: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  stampLeft: { left: 18, transform: [{ rotate: '-10deg' }] },
  stampRight: { right: 18, transform: [{ rotate: '10deg' }] },
  stampText: { fontSize: 17, fontWeight: '900', letterSpacing: 1 },
  cardBody: { gap: 5 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  tagText: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase' },
  reasonText: { flex: 1, fontSize: 11, fontWeight: '800' },
  trackTitle: { fontSize: 18, fontWeight: '900', letterSpacing: -0.2 },
  trackArtist: { fontSize: 13, fontWeight: '700' },
  previewProgressWrap: { marginTop: 4, gap: 4 },
  previewTrack: { height: 8, borderWidth: 1.5, borderRadius: 3, overflow: 'hidden' },
  previewFill: { height: '100%' },
  timerText: { fontSize: 11, fontWeight: '800', textAlign: 'right', fontVariant: ['tabular-nums'] },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  circleAction: { width: 84, height: 56, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pauseAction: { width: 54, height: 54, alignItems: 'center', justifyContent: 'center' },
  actionHint: { fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
});
