/**
 * Stylish Pulse boot splash — branded gate for auth, fonts, and route boot.
 *
 * Look: clear portrait ring · arrow handshake · letter-by-letter PULSE.
 * Motion: RN Animated everywhere (web-safe). Moti only for one-shot fades on native.
 */
import Layout from '@/constants/Layout';
import Theme from '@/constants/Theme';
import { tGlobal, useOptionalLanguage } from '@/contexts/LanguageContext';
import { Asset } from 'expo-asset';
import { Image as ExpoImage } from 'expo-image';
import { MotiView } from 'moti';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image as RNImage,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';

const WORD = 'PULSE';
const LETTER_MS = 105;
const DOT_DELAY_MS = 160;
const CONNECT_MS = 1100;
const CONNECT_GAP_MS = 180;
const BREATHE_MS = 3200;
const RING_COUNT = 6;
/** Orbit radius as a fraction of the shorter screen edge — tighter than corner placement. */
const RING_RADIUS_FRAC = 0.42;
/** Avatar diameter vs short edge — large enough to read, small enough to keep PULSE clear. */
const AVATAR_SIZE_FRAC = 0.15;
const AVATAR_OPACITY = 0.94;
const AVATAR_OPACITY_LIVE = 1;

/**
 * Curated `assets/avatars` presets (user-* catalog) — clear face portraits only.
 * Direct requires keep the splash graph off the full 64-avatar import.
 */
const SPLASH_NETWORK_AVATARS: ReadonlyArray<{
  seed: string;
  image: ImageSourcePropType;
}> = [
  { seed: 'user-10', image: require('../assets/avatars/businessman.png') },
  { seed: 'user-52', image: require('../assets/avatars/business-woman.png') },
  { seed: 'user-13', image: require('../assets/avatars/cool-man.png') },
  { seed: 'user-59', image: require('../assets/avatars/girl-avatar.png') },
  { seed: 'user-38', image: require('../assets/avatars/pilot.png') },
  { seed: 'user-18', image: require('../assets/avatars/employee-young-man.png') },
];

/** Resolve bundled avatar URI safely (web may lack Image.resolveAssetSource). */
function splashAvatarUri(source: ImageSourcePropType): string {
  if (typeof source === 'number') {
    try {
      const asset = Asset.fromModule(source);
      const uri = (asset.localUri ?? asset.uri ?? '').trim();
      if (uri) return uri;
    } catch {
      // fall through
    }
  }
  if (typeof RNImage.resolveAssetSource === 'function') {
    try {
      const resolved = RNImage.resolveAssetSource(source as number);
      const uri = resolved?.uri?.trim() ?? '';
      if (uri) return uri;
    } catch {
      // ignore
    }
  }
  return '';
}

function splashAvatarUris(): string[] {
  return SPLASH_NETWORK_AVATARS.map((a) => splashAvatarUri(a.image)).filter(
    Boolean,
  );
}

function prefetchSplashAvatars(): void {
  const uris = splashAvatarUris();
  if (uris.length === 0) return;
  void ExpoImage.prefetch(uris, 'memory-disk').catch(() => {});
}

/** Sequential ring handshakes — adjacent avatars only (no crossing chords). */
const NETWORK_EDGES: ReadonlyArray<readonly [number, number]> = Array.from(
  { length: RING_COUNT },
  (_, i) => [i, (i + 1) % RING_COUNT] as const,
);

export type AppLoadingSplashVariant =
  | 'preparing'
  | 'session'
  | 'verify'
  | 'generic';

export interface AppLoadingSplashProps {
  variant?: AppLoadingSplashVariant;
  message?: string;
  style?: StyleProp<ViewStyle>;
  accentColor?: string;
  useGlobalI18n?: boolean;
}

function useSplashCopy(
  variant: AppLoadingSplashVariant,
  message: string | undefined,
  translate: (key: string) => string,
) {
  const preparingMessages = useMemo(
    () => [
      translate('splashPreparingWorkspace'),
      translate('splashAlmostReady'),
      translate('splashCalmTagline'),
    ],
    [translate],
  );

  const [preparingIndex, setPreparingIndex] = useState(0);

  useEffect(() => {
    if (variant !== 'preparing' || message != null) return;
    const id = setInterval(() => {
      setPreparingIndex((i) => (i + 1) % preparingMessages.length);
    }, 3200);
    return () => clearInterval(id);
  }, [variant, message, preparingMessages.length]);

  const eyebrow = useMemo(() => {
    switch (variant) {
      case 'session':
        return 'SECURE SESSION';
      case 'verify':
        return 'ACCOUNT CHECK';
      case 'preparing':
        return 'WORKSPACE';
      default:
        return 'PULSE PLATFORM';
    }
  }, [variant]);

  const resolvedMessage = useMemo(() => {
    if (message != null && message !== '') return message;
    switch (variant) {
      case 'session':
        return translate('splashRestoringSession');
      case 'verify':
        return translate('splashVerifyingAccount');
      case 'preparing':
        return preparingMessages[preparingIndex] ?? translate('loading');
      default:
        return translate('loading');
    }
  }, [message, variant, translate, preparingMessages, preparingIndex]);

  return { eyebrow, resolvedMessage };
}

function usePulseTypingMark() {
  const [letterCount, setLetterCount] = useState(0);
  const [showDot, setShowDot] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          timer = null;
          resolve();
        }, ms);
      });

    const run = async () => {
      for (let i = 1; i <= WORD.length; i += 1) {
        if (cancelled) return;
        setLetterCount(i);
        await wait(LETTER_MS);
      }
      if (cancelled) return;
      await wait(DOT_DELAY_MS);
      if (!cancelled) setShowDot(true);
    };

    void run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  return {
    letterCount,
    showDot,
    complete: letterCount >= WORD.length && showDot,
  };
}

/** Clearance past avatar face + white ring so chords never cross the portrait. */
const AVATAR_LINK_GAP = 6;

type NetworkNode = {
  size: number;
  cx: number;
  cy: number;
  opacity: number;
  image: ImageSourcePropType;
  seed: string;
};

type NetworkChord = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  len: number;
  angle: number;
};

/** Trim a center-to-center segment so endpoints sit just outside each avatar ring. */
function chordOutsideAvatars(
  a: NetworkNode,
  b: NetworkNode,
): NetworkChord | null {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const ra = a.size / 2 + AVATAR_LINK_GAP;
  const rb = b.size / 2 + AVATAR_LINK_GAP;
  if (!(dist > ra + rb + 8)) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = a.cx + ux * ra;
  const y1 = a.cy + uy * ra;
  const x2 = b.cx - ux * rb;
  const y2 = b.cy - uy * rb;
  const len = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return { x1, y1, x2, y2, len, angle };
}

/** Portrait ring — one handshake arrow at a time, live face at full clarity. */
function NetworkAvatarWatermark({ accentColor }: { accentColor: string }) {
  const { width, height } = useWindowDimensions();
  const shortEdge = Math.min(width, height);
  const draw = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const linkBoost = useRef(
    Array.from({ length: RING_COUNT }, () => new Animated.Value(0)),
  ).current;
  const [activeEdge, setActiveEdge] = useState(0);

  useEffect(() => {
    prefetchSplashAvatars();
  }, []);

  // One shared breathe loop — cheaper than per-avatar float timers.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: BREATHE_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: BREATHE_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);

  useEffect(() => {
    let cancelled = false;
    let loop: Animated.CompositeAnimation | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const runEdge = (index: number) => {
      if (cancelled) return;
      linkBoost.forEach((v) => v.setValue(0));
      const pair = NETWORK_EDGES[index];
      if (pair) {
        linkBoost[pair[0]]?.setValue(1);
        linkBoost[pair[1]]?.setValue(1);
      }
      setActiveEdge(index);
      draw.setValue(0);
      loop = Animated.timing(draw, {
        toValue: 1,
        duration: CONNECT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });
      loop.start(({ finished }) => {
        if (!finished || cancelled) return;
        timer = setTimeout(() => {
          runEdge((index + 1) % NETWORK_EDGES.length);
        }, CONNECT_GAP_MS);
      });
    };

    runEdge(0);
    return () => {
      cancelled = true;
      loop?.stop();
      if (timer) clearTimeout(timer);
    };
  }, [draw, linkBoost]);

  const nodes = useMemo((): NetworkNode[] => {
    const size = Math.max(72, Math.min(104, shortEdge * AVATAR_SIZE_FRAC));
    const radius = shortEdge * RING_RADIUS_FRAC;
    const cx0 = width / 2;
    const cy0 = height / 2;
    // Start at top (−90°) so the ring frames PULSE evenly.
    const start = -Math.PI / 2;

    return Array.from({ length: RING_COUNT }, (_, i) => {
      const preset = SPLASH_NETWORK_AVATARS[i % SPLASH_NETWORK_AVATARS.length]!;
      const theta = start + (i / RING_COUNT) * Math.PI * 2;
      return {
        size,
        opacity: AVATAR_OPACITY,
        cx: cx0 + Math.cos(theta) * radius,
        cy: cy0 + Math.sin(theta) * radius,
        image: preset.image,
        seed: preset.seed,
      };
    });
  }, [width, height, shortEdge]);

  const chords = useMemo(() => {
    return NETWORK_EDGES.map(([ai, bi], i) => {
      const a = nodes[ai];
      const b = nodes[bi];
      if (!a || !b) return null;
      const chord = chordOutsideAvatars(a, b);
      return chord
        ? { ...chord, key: `edge-${i}`, aIndex: ai, bIndex: bi }
        : null;
    }).filter(
      (
        c,
      ): c is NetworkChord & {
        key: string;
        aIndex: number;
        bIndex: number;
      } => c != null,
    );
  }, [nodes]);

  const active = chords[activeEdge] ?? null;
  const ringScale = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.018],
  });
  const drawScaleX = draw.interpolate({
    inputRange: [0, 1],
    outputRange: [0.08, 1],
  });
  const drawOpacity = draw.interpolate({
    inputRange: [0, 0.1, 0.75, 1],
    outputRange: [0, 1, 0.92, 0.35],
  });
  const beadTravel = active
    ? draw.interpolate({
        inputRange: [0, 1],
        outputRange: [0, Math.max(0, active.len - 6)],
      })
    : draw;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.networkHost, { transform: [{ scale: ringScale }] }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {chords.map((c) => (
          <Line
            key={c.key}
            x1={c.x1}
            y1={c.y1}
            x2={c.x2}
            y2={c.y2}
            stroke={Theme.driverEmeraldBorderSoft}
            strokeWidth={1}
            strokeOpacity={0.22}
            strokeLinecap="round"
          />
        ))}
      </Svg>

      {active ? (
        <>
          <Animated.View
            style={[
              styles.connectStrokeHost,
              {
                left: active.x1,
                top: active.y1 - 1.25,
                width: active.len,
                opacity: drawOpacity,
                transform: [
                  { rotate: `${active.angle}deg` },
                  { scaleX: drawScaleX },
                ],
              },
            ]}
          >
            <View
              style={[styles.connectStroke, { backgroundColor: accentColor }]}
            />
          </Animated.View>
          <Animated.View
            style={[
              styles.connectBeadHost,
              {
                left: active.x1 - 2,
                top: active.y1 - 7,
                opacity: drawOpacity,
                transform: [
                  { rotate: `${active.angle}deg` },
                  { translateX: beadTravel },
                ],
              },
            ]}
          >
            <View
              style={[styles.connectBead, { backgroundColor: accentColor }]}
            />
            <View
              style={[
                styles.connectArrow,
                { borderLeftColor: accentColor },
              ]}
            />
          </Animated.View>
        </>
      ) : null}

      {nodes.map((n, i) => {
        const boost = linkBoost[i]!;
        const nodeOpacity = boost.interpolate({
          inputRange: [0, 1],
          outputRange: [n.opacity, AVATAR_OPACITY_LIVE],
        });
        const nodeScale = boost.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.1],
        });
        const ringBoost = boost.interpolate({
          inputRange: [0, 1],
          outputRange: [0.45, 1],
        });

        return (
          <Animated.View
            key={n.seed}
            style={[
              styles.avatarWrap,
              {
                left: n.cx - n.size / 2,
                top: n.cy - n.size / 2,
                width: n.size,
                height: n.size,
                opacity: nodeOpacity,
                transform: [{ scale: nodeScale }],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.avatarHalo,
                {
                  borderRadius: n.size / 2 + 10,
                  backgroundColor: accentColor,
                  opacity: boost.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 0.22],
                  }),
                },
              ]}
            />
            <View
              style={[
                styles.avatarNode,
                {
                  width: n.size,
                  height: n.size,
                  borderRadius: n.size / 2,
                },
              ]}
            >
              <ExpoImage
                source={n.image}
                style={{
                  width: n.size,
                  height: n.size,
                  borderRadius: n.size / 2,
                }}
                contentFit="cover"
                cachePolicy="memory-disk"
                priority="high"
                recyclingKey={n.seed}
                transition={0}
                allowDownscaling
              />
              <Animated.View
                style={[
                  styles.avatarRing,
                  {
                    borderRadius: n.size / 2,
                    borderColor: accentColor,
                    opacity: ringBoost,
                  },
                ]}
              />
            </View>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

/** Expanding concentric rings — the literal “pulse”. */
function PulseRings({ color, active }: { color: string; active: boolean }) {
  const ring0 = useRef(new Animated.Value(0)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const rings = useMemo(() => [ring0, ring1, ring2], [ring0, ring1, ring2]);

  useEffect(() => {
    if (!active) return;
    const loops = rings.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 420),
          Animated.timing(v, {
            toValue: 1,
            duration: 1800,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => {
      loops.forEach((l) => l.stop());
      rings.forEach((v) => v.setValue(0));
    };
  }, [active, rings]);

  return (
    <View style={styles.ringsHost} pointerEvents="none">
      {rings.map((v, i) => {
        const scale = v.interpolate({
          inputRange: [0, 1],
          outputRange: [0.55, 1.55 + i * 0.12],
        });
        const opacity = v.interpolate({
          inputRange: [0, 0.15, 1],
          outputRange: [0, 0.35 - i * 0.06, 0],
        });
        return (
          <Animated.View
            key={i}
            style={[
              styles.ring,
              {
                borderColor: color,
                opacity,
                transform: [{ scale }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function AnimatedLetter({
  char,
  active,
}: {
  char: string;
  active: boolean;
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    Animated.spring(anim, {
      toValue: 1,
      friction: 6,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [active, anim]);

  return (
    <Animated.Text
      style={[
        styles.wordmarkLetter,
        {
          opacity: anim,
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
            {
              scale: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.72, 1],
              }),
            },
          ],
        },
      ]}
    >
      {char}
    </Animated.Text>
  );
}

function AnimatedPeriod({ active, color }: { active: boolean; color: string }) {
  const anim = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (!active) return;
    Animated.sequence([
      Animated.spring(anim, {
        toValue: 1,
        friction: 5,
        tension: 140,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glow, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glow, {
            toValue: 0.45,
            duration: 900,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
    ]).start();
  }, [active, anim, glow]);

  return (
    <Animated.Text
      style={[
        styles.wordmarkDot,
        {
          color,
          opacity: anim,
          transform: [
            {
              scale: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [0.2, 1],
              }),
            },
            {
              translateY: glow.interpolate({
                inputRange: [0.45, 1],
                outputRange: [0, -1.5],
              }),
            },
          ],
        },
      ]}
    >
      .
    </Animated.Text>
  );
}

function TypingCaret({ visible }: { visible: boolean }) {
  const blink = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, {
          toValue: 0.15,
          duration: 420,
          useNativeDriver: true,
        }),
        Animated.timing(blink, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, blink]);

  if (!visible) return null;
  return (
    <Animated.Text style={[styles.caret, { opacity: blink }]}>|</Animated.Text>
  );
}

/** Dual-thumb progress — feels like a live system heartbeat. */
function PulseProgressRail({ color }: { color: string }) {
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.timing(a, {
        toValue: 1,
        duration: 1600,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.delay(380),
        Animated.timing(b, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    );
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
      a.setValue(0);
      b.setValue(0);
    };
  }, [a, b]);

  const txA = a.interpolate({ inputRange: [0, 1], outputRange: [-80, 160] });
  const txB = b.interpolate({ inputRange: [0, 1], outputRange: [-80, 160] });

  return (
    <View
      style={styles.railTrack}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          styles.railThumbWide,
          { backgroundColor: color, opacity: 0.35, transform: [{ translateX: txB }] },
        ]}
      />
      <Animated.View
        style={[
          styles.railThumb,
          { backgroundColor: color, transform: [{ translateX: txA }] },
        ]}
      />
    </View>
  );
}

function PulseWordmark({
  letterCount,
  showDot,
  complete,
  accentColor,
}: {
  letterCount: number;
  showDot: boolean;
  complete: boolean;
  accentColor: string;
}) {
  const letters = WORD.split('');
  const showCaret = !showDot && letterCount < WORD.length;

  return (
    <View style={styles.logoWrap}>
      <View style={styles.logoDisk}>
        <PulseRings color={accentColor} active={complete} />
        <View
          style={styles.wordmarkRow}
          accessibilityRole="header"
          accessibilityLabel="Pulse"
        >
          {letters.map((ch, i) => (
            <AnimatedLetter key={`${ch}-${i}`} char={ch} active={i < letterCount} />
          ))}
          <AnimatedPeriod active={showDot} color={accentColor} />
          <TypingCaret visible={showCaret} />
        </View>
      </View>
    </View>
  );
}

function AppLoadingSplashView({
  variant = 'generic',
  message,
  style,
  accentColor = Theme.driverForest,
  translate,
}: AppLoadingSplashProps & { translate: (key: string) => string }) {
  const insets = useSafeAreaInsets();
  const { eyebrow, resolvedMessage } = useSplashCopy(variant, message, translate);
  const typing = usePulseTypingMark();
  const motionOk = Platform.OS !== 'web';

  const statusBlock = (
    <View style={styles.messageWrap}>
      <View style={styles.eyebrowRow}>
        <View style={[styles.eyebrowPip, { backgroundColor: accentColor }]} />
        <Text style={styles.eyebrow}>{eyebrow}</Text>
      </View>
      <Text
        style={styles.title}
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
      >
        {resolvedMessage}
      </Text>
      <Text style={styles.subtitle}>{translate('splashCalmFooter')}</Text>
    </View>
  );

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
        style,
      ]}
      accessibilityRole="none"
      accessibilityState={{ busy: true }}
    >
      <View pointerEvents="none" style={styles.ambientStage}>
        <View style={styles.ambientMesh} />
        <View style={styles.ambientOrbTop} />
        <View style={styles.ambientOrbBottom} />
        <NetworkAvatarWatermark accentColor={accentColor} />
      </View>

      <View style={styles.stage}>
        <PulseWordmark
          letterCount={typing.letterCount}
          showDot={typing.showDot}
          complete={typing.complete}
          accentColor={accentColor}
        />

        <PulseProgressRail color={accentColor} />

        {motionOk ? (
          <MotiView
            key={resolvedMessage}
            from={{ opacity: 0, translateY: 6 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={{ type: 'timing', duration: 400 }}
          >
            {statusBlock}
          </MotiView>
        ) : (
          statusBlock
        )}
      </View>
    </View>
  );
}

export function AppLoadingSplash(props: AppLoadingSplashProps) {
  if (props.useGlobalI18n) {
    return <AppLoadingSplashView {...props} translate={tGlobal} />;
  }
  return <AppLoadingSplashWithLanguage {...props} />;
}

function AppLoadingSplashWithLanguage(props: AppLoadingSplashProps) {
  const { t } = useOptionalLanguage();
  return <AppLoadingSplashView {...props} translate={t} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.brandBlueMist,
    overflow: 'hidden',
  },
  ambientStage: {
    ...StyleSheet.absoluteFillObject,
  },
  ambientMesh: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Theme.screenBackground,
    opacity: 0.92,
  },
  ambientOrbTop: {
    position: 'absolute',
    top: '-28%',
    left: '10%',
    right: '10%',
    height: '52%',
    borderRadius: 999,
    backgroundColor: Theme.brandBlueWash,
    opacity: 0.4,
  },
  ambientOrbBottom: {
    position: 'absolute',
    bottom: '-24%',
    left: '-8%',
    width: '55%',
    height: '40%',
    borderRadius: 999,
    backgroundColor: Theme.driverEmeraldWash,
    opacity: 0.55,
  },
  networkHost: {
    ...StyleSheet.absoluteFillObject,
  },
  avatarWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHalo: {
    position: 'absolute',
    top: -10,
    right: -10,
    bottom: -10,
    left: -10,
  },
  avatarNode: {
    overflow: 'hidden',
    backgroundColor: Theme.cardWhite,
    shadowColor: Theme.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 4,
  },
  avatarRing: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2.5,
  },
  connectStrokeHost: {
    position: 'absolute',
    height: 2.5,
    overflow: 'visible',
  },
  connectStroke: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
  },
  connectBeadHost: {
    position: 'absolute',
    width: 16,
    height: 14,
    overflow: 'visible',
    flexDirection: 'row',
    alignItems: 'center',
  },
  connectBead: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  connectArrow: {
    width: 0,
    height: 0,
    marginLeft: -1,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderLeftWidth: 10,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Layout.screenPaddingHorizontal + 8,
    zIndex: 1,
  },
  logoWrap: {
    marginBottom: 32,
    minHeight: 120,
    minWidth: 240,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoDisk: {
    minWidth: 220,
    minHeight: 108,
    paddingHorizontal: 22,
    paddingVertical: 18,
    borderRadius: 999,
    backgroundColor: Theme.screenBackground,
    borderWidth: 1,
    borderColor: Theme.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Theme.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 3,
  },
  ringsHost: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 168,
    height: 168,
    borderRadius: 84,
    borderWidth: 1.5,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    zIndex: 2,
  },
  wordmarkLetter: {
    fontSize: 46,
    lineHeight: 54,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -1.8,
    textTransform: 'uppercase',
    color: Theme.textPrimaryDark,
  },
  wordmarkDot: {
    fontSize: 46,
    lineHeight: 54,
    fontWeight: '800',
    fontStyle: 'italic',
    marginLeft: 1,
  },
  caret: {
    fontSize: 42,
    lineHeight: 60,
    fontWeight: '300',
    fontStyle: 'normal',
    color: Theme.driverForest,
    marginLeft: 2,
  },
  railTrack: {
    width: 148,
    height: 3,
    borderRadius: 3,
    backgroundColor: Theme.borderLight,
    overflow: 'hidden',
    marginBottom: 30,
  },
  railThumb: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 64,
    height: 3,
    borderRadius: 3,
  },
  railThumbWide: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 88,
    height: 3,
    borderRadius: 3,
  },
  messageWrap: {
    alignItems: 'center',
    maxWidth: 340,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  eyebrowPip: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
    color: Theme.textMutedDemo,
    textAlign: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: Theme.textPrimaryDark,
    textAlign: 'center',
    letterSpacing: -0.3,
    lineHeight: 22,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '400',
    color: Theme.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
});
