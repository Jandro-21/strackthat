import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { brutalCardStyle } from '../../src/theme/themes';
import { SwipeCandidate, SwipeDirection } from '../../src/types/music';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.28;

const GENRE_CHIPS = ['Todo', 'Synthwave', 'Indie Rock', 'Urban Trap', 'Lo-Fi'];

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function SwipeScreen() {
  const theme = useSettingsStore((s) => s.getTheme());

  const [deck, setDeck] = useState<SwipeCandidate[]>([]);
  const [selectedGenre, setSelectedGenre] = useState('Todo');
  const [loading, setLoading] = useState(true);
  const [previewElapsedMs, setPreviewElapsedMs] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [matchBanner, setMatchBanner] = useState<string | null>(null);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);

  const currentCandidate = deck[0] ?? null;

  const loadDeck = useCallback(async (genre: string) => {
    try {
      setLoading(true);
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

  // Start random 15-second preview whenever the top card changes
  useEffect(() => {
    if (!currentCandidate) {
      audioEngine.stopPreview();
      return;
    }
    setPreviewElapsedMs(0);
    setPreviewPlaying(true);
    audioEngine.startSwipePreview(
      currentCandidate.track.videoId,
      currentCandidate.previewStartMs,
      currentCandidate.previewDurationMs,
      (elapsed) => setPreviewElapsedMs(elapsed)
    );
  }, [currentCandidate?.track.videoId]);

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
      translateY.value = event.translationY * 0.25;
    })
    .onEnd(() => {
      if (translateX.value < -SWIPE_THRESHOLD) {
        // LEFT = MATCH!
        translateX.value = withTiming(-SCREEN_WIDTH * 1.4, { duration: 220 }, () => {
          runOnJS(completeSwipe)('LEFT');
        });
      } else if (translateX.value > SWIPE_THRESHOLD) {
        // RIGHT = SKIP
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
      [-12, 0, 12]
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>SWIPE RADAR</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            ← Izquierda = MATCH (Me Gusta) • Derecha = Skip →
          </Text>
        </View>
        <Pressable
          onPress={() => loadDeck(selectedGenre)}
          style={[brutalCardStyle(theme), styles.iconSquare, { backgroundColor: theme.accentYellow }]}
        >
          <RefreshCw size={18} color="#0A0A0A" strokeWidth={2.5} />
        </Pressable>
      </View>

      {/* Filtros por género */}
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
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? '#0A0A0A' : theme.text }]}>
                  {genre}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {matchBanner ? (
        <View style={[styles.matchToast, { backgroundColor: theme.accentLime, borderColor: '#0A0A0A' }]}>
          <Sparkles size={16} color="#0A0A0A" strokeWidth={2.5} />
          <Text style={styles.matchToastText}>{matchBanner}</Text>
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
          <View style={[brutalCardStyle(theme), styles.emptyCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Sin más canciones en la pila
            </Text>
            <BrutalButton label="Recargar Deck" onPress={() => loadDeck(selectedGenre)} />
          </View>
        ) : (
          <GestureDetector gesture={panGesture}>
            <Animated.View
              style={[
                brutalCardStyle(theme, theme.accentCyan),
                styles.card,
                { backgroundColor: theme.surface },
                cardAnimatedStyle,
              ]}
            >
              {/* Stamps MATCH (Left) / SKIP (Right) */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.stamp,
                  styles.stampLeft,
                  { backgroundColor: theme.accentLime, borderColor: '#0A0A0A' },
                  matchOverlayStyle,
                ]}
              >
                <Text style={styles.stampText}>MATCH! ♥</Text>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.stamp,
                  styles.stampRight,
                  { backgroundColor: theme.accentPink, borderColor: '#0A0A0A' },
                  skipOverlayStyle,
                ]}
              >
                <Text style={styles.stampText}>SKIP ✕</Text>
              </Animated.View>

              <Image
                source={{ uri: currentCandidate.track.thumbnailUrl }}
                style={[styles.coverArt, { borderColor: theme.border }]}
              />

              <View style={styles.cardBody}>
                <View style={styles.badgeRow}>
                  <View style={[styles.tagPill, { backgroundColor: theme.accentYellow }]}>
                    <Text style={styles.tagText}>
                      {currentCandidate.track.genre || 'Descubrimiento'}
                    </Text>
                  </View>
                  <View style={[styles.tagPill, { backgroundColor: theme.accentCyan }]}>
                    <Volume2 size={12} color="#0A0A0A" strokeWidth={2.5} />
                    <Text style={styles.tagText}>
                      Desde {formatMs(currentCandidate.previewStartMs)} • 15s
                    </Text>
                  </View>
                </View>

                <Text numberOfLines={2} style={[styles.trackTitle, { color: theme.text }]}>
                  {currentCandidate.track.title}
                </Text>
                <Text numberOfLines={1} style={[styles.trackArtist, { color: theme.textMuted }]}>
                  {currentCandidate.track.artist}
                </Text>
                <Text numberOfLines={1} style={[styles.reasonText, { color: theme.accentLime }]}>
                  {currentCandidate.reason}
                </Text>

                {/* Barra de progreso 15s */}
                <View style={styles.previewProgressWrap}>
                  <View style={[styles.previewTrack, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
                    <View
                      style={[
                        styles.previewFill,
                        { width: `${previewProgressPct}%`, backgroundColor: theme.accentLime },
                      ]}
                    />
                  </View>
                  <Text style={[styles.timerText, { color: theme.textMuted }]}>
                    {formatMs(previewElapsedMs)} / 0:15
                  </Text>
                </View>
              </View>
            </Animated.View>
          </GestureDetector>
        )}
      </View>

      {/* Botones accesibles debajo de la tarjeta */}
      <View style={styles.controlsRow}>
        <Pressable
          onPress={() => triggerButtonSwipe('LEFT')}
          disabled={!currentCandidate}
          style={[
            brutalCardStyle(theme),
            styles.circleAction,
            { backgroundColor: theme.accentLime, opacity: currentCandidate ? 1 : 0.4 },
          ]}
        >
          <Heart size={28} color="#0A0A0A" fill="#0A0A0A" strokeWidth={2.5} />
          <Text style={styles.actionHint}>MATCH</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            const playing = audioEngine.togglePreviewPlayPause();
            setPreviewPlaying(playing);
          }}
          disabled={!currentCandidate}
          style={[
            brutalCardStyle(theme),
            styles.pauseAction,
            { backgroundColor: theme.accentYellow, opacity: currentCandidate ? 1 : 0.4 },
          ]}
        >
          {previewPlaying ? (
            <Pause size={22} color="#0A0A0A" strokeWidth={2.5} />
          ) : (
            <Play size={22} color="#0A0A0A" fill="#0A0A0A" strokeWidth={2.5} />
          )}
        </Pressable>

        <Pressable
          onPress={() => triggerButtonSwipe('RIGHT')}
          disabled={!currentCandidate}
          style={[
            brutalCardStyle(theme),
            styles.circleAction,
            { backgroundColor: theme.accentPink, opacity: currentCandidate ? 1 : 0.4 },
          ]}
        >
          <X size={28} color="#0A0A0A" strokeWidth={3} />
          <Text style={styles.actionHint}>SKIP</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingBottom: 132,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconSquare: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  chip: {
    borderWidth: 2,
    borderRadius: 2,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  matchToast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 8,
    borderWidth: 2.5,
    borderRadius: 2,
  },
  matchToastText: {
    color: '#0A0A0A',
    fontWeight: '900',
    fontSize: 12,
    textTransform: 'uppercase',
  },
  deckArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  emptyBox: {
    alignItems: 'center',
    gap: 10,
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    padding: 14,
    gap: 12,
  },
  coverArt: {
    width: '100%',
    aspectRatio: 1.15,
    borderWidth: 2.5,
    borderRadius: 2,
  },
  stamp: {
    position: 'absolute',
    top: 26,
    zIndex: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 3,
    borderRadius: 2,
  },
  stampLeft: {
    left: 22,
    transform: [{ rotate: '-10deg' }],
  },
  stampRight: {
    right: 22,
    transform: [{ rotate: '10deg' }],
  },
  stampText: {
    color: '#0A0A0A',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
  cardBody: {
    gap: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: '#0A0A0A',
    borderRadius: 2,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0A0A0A',
    textTransform: 'uppercase',
  },
  trackTitle: {
    fontSize: 20,
    fontWeight: '900',
  },
  trackArtist: {
    fontSize: 14,
    fontWeight: '700',
  },
  reasonText: {
    fontSize: 12,
    fontWeight: '800',
  },
  previewProgressWrap: {
    marginTop: 6,
    gap: 4,
  },
  previewTrack: {
    height: 10,
    borderWidth: 2,
    borderRadius: 2,
    overflow: 'hidden',
  },
  previewFill: {
    height: '100%',
  },
  timerText: {
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'right',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    paddingTop: 10,
  },
  circleAction: {
    width: 86,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pauseAction: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionHint: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0A0A0A',
  },
});
