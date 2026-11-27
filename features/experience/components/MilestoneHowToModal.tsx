/**
 * How-to sheet for one experience roadmap level.
 * Hero progress + soft icon motion; steps stay short and scannable.
 */
import { PulsePillButton } from "@/components/PulsePillButton";
import Theme from "@/constants/Theme";
import {
  formatExperienceMilestoneTitle,
  getMilestoneCount,
  getMilestoneGuide,
  type ExperienceGoalType,
  type ExperienceLevelConfig,
  type ExperienceProgress,
  type MilestoneGuideActionKind,
  type MilestoneGuideAudience,
} from "@/features/experience/experienceProgress";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Flag,
  FolderOpen,
  Lock,
  PackageCheck,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Upload,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type MilestoneHowToModalProps = {
  visible: boolean;
  level: ExperienceLevelConfig | null;
  progress: ExperienceProgress;
  audience?: MilestoneGuideAudience;
  onClose: () => void;
  onAction?: (kind: MilestoneGuideActionKind) => void;
};

const STEP_ICONS: Record<ExperienceGoalType, LucideIcon[]> = {
  signup: [UserPlus, BadgeCheck, Flag],
  trips: [Search, PackageCheck, Flag],
  verification: [FolderOpen, Upload, ShieldCheck],
  ratings: [Truck, Star, Flag],
};

function milestoneHeroIcon(type: ExperienceGoalType): LucideIcon {
  switch (type) {
    case "trips":
      return Truck;
    case "ratings":
      return Star;
    case "verification":
      return ShieldCheck;
    case "signup":
    default:
      return BadgeCheck;
  }
}

function statusTone(status: "completed" | "in_progress" | "upcoming") {
  if (status === "completed") {
    return {
      kicker: Theme.success,
      wash: "rgba(16, 185, 129, 0.12)",
      ring: Theme.success,
      Icon: CheckCircle2,
    };
  }
  if (status === "upcoming") {
    return {
      kicker: Theme.textMuted,
      wash: Theme.surface,
      ring: Theme.border,
      Icon: Lock,
    };
  }
  return {
    kicker: Theme.warning,
    wash: Theme.warningMuted,
    ring: Theme.accentGold,
    Icon: null as LucideIcon | null,
  };
}

function MilestoneHeroIcon({
  type,
  status,
  visible,
}: {
  type: ExperienceGoalType;
  status: "completed" | "in_progress" | "upcoming";
  visible: boolean;
}) {
  const tone = statusTone(status);
  const HeroIcon = tone.Icon ?? milestoneHeroIcon(type);
  const pulse = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible || status !== "in_progress") {
      pulse.stopAnimation();
      breathe.stopAnimation();
      pulse.setValue(0);
      breathe.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    const breath = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    breath.start();
    return () => {
      loop.stop();
      breath.stop();
    };
  }, [visible, status, pulse, breathe]);

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.35],
  });
  const ringOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0],
  });
  const iconScale = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.05],
  });

  return (
    <View style={styles.heroIconWrap}>
      {status === "in_progress" ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.heroPulse,
            {
              borderColor: tone.ring,
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />
      ) : null}
      <Animated.View
        style={[
          styles.heroIcon,
          { backgroundColor: tone.wash },
          status === "in_progress" ? { transform: [{ scale: iconScale }] } : null,
        ]}
      >
        <HeroIcon
          size={26}
          color={status === "upcoming" ? Theme.textMuted : Theme.textPrimary}
          strokeWidth={2.1}
        />
      </Animated.View>
    </View>
  );
}

function ProgressTrack({
  done,
  target,
  pct,
  status,
  remaining,
  visible,
}: {
  done: number;
  target: number;
  pct: number;
  remaining: number;
  status: "completed" | "in_progress" | "upcoming";
  visible: boolean;
}) {
  const fill = useRef(new Animated.Value(0)).current;
  const shine = useRef(new Animated.Value(0)).current;
  const remainPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fill, {
      toValue: Math.max(0, Math.min(100, pct)) / 100,
      duration: 720,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [pct, fill]);

  useEffect(() => {
    if (!visible || status !== "in_progress") {
      shine.stopAnimation();
      remainPulse.stopAnimation();
      shine.setValue(0);
      remainPulse.setValue(0);
      return;
    }
    const shineLoop = Animated.loop(
      Animated.timing(shine, {
        toValue: 1,
        duration: 1800,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    );
    const remainLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(remainPulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(remainPulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    shineLoop.start();
    remainLoop.start();
    return () => {
      shineLoop.stop();
      remainLoop.stop();
    };
  }, [visible, status, shine, remainPulse]);

  const width = fill.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });
  const shineX = shine.interpolate({
    inputRange: [0, 1],
    outputRange: [-28, 220],
  });
  const remainScale = remainPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });
  const barColor =
    status === "completed"
      ? Theme.success
      : status === "upcoming"
        ? Theme.border
        : Theme.accentGold;

  const ticks = Math.max(1, Math.min(target, 8));
  // Ticks are capped at 8, so scale progress to the tick count
  // (target 50, done 8 lights 1 tick, not all 8).
  const litTicks =
    target > 0 ? Math.min(ticks, Math.floor((Math.max(0, done) / target) * ticks)) : 0;

  return (
    <View style={styles.progressBlock}>
      <View style={styles.progressMeta}>
        <Text style={styles.progressLabel}>TASK PROGRESS</Text>
        <View style={styles.progressMetaRight}>
          {status === "in_progress" && remaining > 0 ? (
            <Animated.View
              style={[
                styles.remainChip,
                { transform: [{ scale: remainScale }] },
              ]}
            >
              <Text style={styles.remainChipText}>
                {remaining} to go
              </Text>
            </Animated.View>
          ) : null}
          <Text style={styles.progressCount}>
            {done}
            <Text style={styles.progressTarget}> / {target}</Text>
          </Text>
        </View>
      </View>
      <View style={styles.track}>
        <Animated.View
          style={[styles.trackFill, { width, backgroundColor: barColor }]}
        >
          {status === "in_progress" ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.trackShine, { transform: [{ translateX: shineX }] }]}
            />
          ) : null}
        </Animated.View>
      </View>
      <View style={styles.tickRow}>
        {Array.from({ length: ticks }, (_, i) => {
          const on = i < litTicks;
          return (
            <View
              key={`tick-${i}`}
              style={[
                styles.tick,
                on
                  ? status === "completed"
                    ? styles.tickDone
                    : styles.tickOn
                  : null,
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

function NextMilestoneCard({
  next,
  visible,
  currentDone,
}: {
  next: ExperienceLevelConfig;
  visible: boolean;
  currentDone: boolean;
}) {
  const slide = useRef(new Animated.Value(0)).current;
  const chevron = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      slide.setValue(0);
      chevron.stopAnimation();
      return;
    }
    Animated.spring(slide, {
      toValue: 1,
      damping: 16,
      stiffness: 140,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(chevron, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(chevron, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, slide, chevron]);

  const translateY = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  });
  const chevronX = chevron.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 5],
  });

  return (
    <Animated.View
      style={[
        styles.nextCard,
        currentDone ? styles.nextCardReady : null,
        { opacity: slide, transform: [{ translateY }] },
      ]}
    >
      <View style={styles.nextIcon}>
        <Sparkles
          size={16}
          color={currentDone ? Theme.success : Theme.accentGold}
          strokeWidth={2.2}
        />
      </View>
      <View style={styles.nextText}>
        <Text style={styles.nextKicker}>
          {currentDone ? "UNLOCKED NEXT" : "NEXT MILESTONE"}
        </Text>
        <Text style={styles.nextTitle} numberOfLines={1}>
          {formatExperienceMilestoneTitle(next)}
        </Text>
        <Text style={styles.nextGoal} numberOfLines={1}>
          {next.goalText} · Unlocks {next.privilege}
        </Text>
      </View>
      <Animated.View style={{ transform: [{ translateX: chevronX }] }}>
        <ArrowRight
          size={18}
          color={currentDone ? Theme.success : Theme.textMuted}
          strokeWidth={2.4}
        />
      </Animated.View>
    </Animated.View>
  );
}

function PathStep({
  step,
  index,
  isLast,
  doneStep,
  Icon,
  visible,
}: {
  step: string;
  index: number;
  isLast: boolean;
  doneStep: boolean;
  Icon: LucideIcon;
  visible: boolean;
}) {
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) {
      enter.setValue(0);
      return;
    }
    Animated.timing(enter, {
      toValue: 1,
      delay: 90 * index,
      duration: 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, index, enter]);

  const translateX = enter.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });

  return (
    <Animated.View
      style={[
        styles.stepRow,
        { opacity: enter, transform: [{ translateX }] },
      ]}
    >
      <View style={styles.stepRail}>
        <View style={[styles.stepIcon, doneStep ? styles.stepIconDone : null]}>
          <Icon
            size={14}
            color={doneStep ? Theme.success : Theme.textPrimary}
            strokeWidth={2.2}
          />
        </View>
        {!isLast ? <View style={styles.stepConnector} /> : null}
      </View>
      <Text style={[styles.stepText, doneStep ? styles.stepTextDone : null]}>
        {step}
      </Text>
    </Animated.View>
  );
}

export function MilestoneHowToModal({
  visible,
  level,
  progress,
  audience = "driver",
  onClose,
  onAction,
}: MilestoneHowToModalProps) {
  const insets = useSafeAreaInsets();
  const guide = useMemo(
    () => (level ? getMilestoneGuide(level, progress, { audience }) : null),
    [level, progress, audience],
  );
  const count = useMemo(
    () =>
      level
        ? getMilestoneCount(level, progress.metrics)
        : { done: 0, target: 1, pct: 0 },
    [level, progress.metrics],
  );

  if (!guide || !level) return null;

  const stepIcons = STEP_ICONS[level.type] ?? STEP_ICONS.trips;
  const tone = statusTone(guide.status);
  const remaining = Math.max(0, count.target - count.done);
  const nextLevel =
    progress.levels.find((row) => row.level === level.level + 1) ?? null;
  const showNext =
    Boolean(nextLevel) &&
    (guide.status === "in_progress" || guide.status === "completed");

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.overlay,
          {
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 16,
          },
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.cardHead}>
            <MilestoneHeroIcon
              type={level.type}
              status={guide.status}
              visible={visible}
            />
            <View style={styles.cardHeadText}>
              <Text style={[styles.kicker, { color: tone.kicker }]}>
                {guide.statusLabel.toUpperCase()}
              </Text>
              <Text style={styles.title}>{guide.title}</Text>
              <Text style={styles.goal}>{guide.goal}</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={18} color={Theme.textSecondary} strokeWidth={2.2} />
            </Pressable>
          </View>

          <View style={styles.unlockChip}>
            <Flag size={12} color={Theme.textSecondary} strokeWidth={2.4} />
            <Text style={styles.unlockChipText}>Unlocks {guide.unlocks}</Text>
          </View>

          <ProgressTrack
            done={count.done}
            target={count.target}
            pct={guide.status === "completed" ? 100 : count.pct}
            remaining={remaining}
            status={guide.status}
            visible={visible}
          />

          {showNext && nextLevel ? (
            <NextMilestoneCard
              next={nextLevel}
              visible={visible}
              currentDone={guide.status === "completed"}
            />
          ) : null}

          <Text style={styles.intro}>{guide.intro}</Text>

          {guide.lockedHint ? (
            <View style={styles.lockedRow}>
              <Lock size={14} color={Theme.warning} strokeWidth={2.2} />
              <Text style={styles.locked}>{guide.lockedHint}</Text>
            </View>
          ) : null}

          <Text style={styles.stepsLabel}>PATH TO COMPLETE</Text>
          {guide.steps.map((step, i) => {
            const StepIcon = stepIcons[Math.min(i, stepIcons.length - 1)]!;
            return (
              <PathStep
                key={step}
                step={step}
                index={i}
                isLast={i === guide.steps.length - 1}
                doneStep={guide.status === "completed"}
                Icon={StepIcon}
                visible={visible}
              />
            );
          })}

          {guide.action && onAction ? (
            <PulsePillButton
              label={guide.action.label}
              onPress={() => onAction(guide.action!.kind)}
              fullWidth
              style={styles.cta}
            />
          ) : (
            <PulsePillButton
              label="Got it"
              onPress={onClose}
              fullWidth
              variant="outline"
              style={styles.cta}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
  },
  card: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 22,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    zIndex: 2,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  cardHeadText: { flex: 1, minWidth: 0, paddingTop: 2 },
  heroIconWrap: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  heroPulse: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    borderWidth: 2,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  kicker: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
    color: Theme.textPrimary,
    letterSpacing: -0.3,
  },
  goal: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -4,
    marginRight: -6,
  },
  unlockChip: {
    marginTop: 14,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
  },
  unlockChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  progressBlock: {
    marginTop: 16,
    gap: 8,
  },
  progressMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  progressMetaRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  remainChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: Theme.warningMuted,
  },
  remainChipText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
    color: Theme.warning,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: Theme.textMuted,
  },
  progressCount: {
    fontSize: 16,
    fontWeight: "800",
    color: Theme.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  progressTarget: {
    fontSize: 13,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  track: {
    height: 10,
    borderRadius: 999,
    backgroundColor: Theme.surface,
    overflow: "hidden",
  },
  trackFill: {
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
  },
  trackShine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 28,
    backgroundColor: Theme.cardWhite,
    opacity: 0.35,
  },
  tickRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 2,
  },
  tick: {
    flex: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: Theme.borderLight,
  },
  tickOn: {
    backgroundColor: Theme.accentGold,
  },
  tickDone: {
    backgroundColor: Theme.success,
  },
  nextCard: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: Theme.warningMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.accentGold,
  },
  nextCardReady: {
    backgroundColor: Theme.milestoneNextReadyBg,
    borderColor: Theme.success,
  },
  nextIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  nextText: { flex: 1, minWidth: 0, gap: 2 },
  nextKicker: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.1,
    color: Theme.textMuted,
  },
  nextTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: Theme.textPrimary,
    letterSpacing: -0.2,
  },
  nextGoal: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textSecondary,
  },
  intro: {
    marginTop: 14,
    fontSize: 14,
    lineHeight: 20,
    color: Theme.textSecondary,
  },
  lockedRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: Theme.warningMuted,
  },
  locked: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: Theme.warning,
  },
  stepsLabel: {
    marginTop: 18,
    marginBottom: 10,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    color: Theme.textMuted,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    minHeight: 36,
  },
  stepRail: {
    width: 28,
    alignItems: "center",
  },
  stepIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: Theme.brandBlueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIconDone: {
    backgroundColor: "rgba(16, 185, 129, 0.14)",
  },
  stepConnector: {
    width: 2,
    flex: 1,
    minHeight: 10,
    marginVertical: 3,
    borderRadius: 1,
    backgroundColor: Theme.borderLight,
  },
  stepText: {
    flex: 1,
    minWidth: 0,
    paddingTop: 4,
    paddingBottom: 12,
    fontSize: 14,
    lineHeight: 20,
    color: Theme.textPrimary,
  },
  stepTextDone: {
    color: Theme.textSecondary,
  },
  cta: { marginTop: 4 },
});
