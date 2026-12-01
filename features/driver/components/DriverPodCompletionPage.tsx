/**
 * Full-screen stage attachment flow (POD at drop, or LR/order/pickup proof before transit).
 * Preview lives inside this Modal (sibling Modals sit under fullscreen → eye would do nothing).
 */
import { FinanceTxnTypography } from '@/constants/FinanceTxnTypography';
import Theme from '@/constants/Theme';
import Layout from '@/constants/Layout';
import { LoadingIndicator } from '@/components/LoadingIndicator';
import {
  FLOW_EMERALD,
  FLOW_EMERALD_DARK,
  FLOW_MINT,
  TRIP_SHEET_BODY_PAD,
  TRIP_SHEET_BTN_HEIGHT,
} from '@/components/driver/DriverTripSheetLayout';
import { DriverDocumentGalleryPreview } from '@/features/driver/components/DriverDocumentGalleryPreview';
import type * as tripDocumentsService from '@/features/trips/services/tripDocuments.service';
import { findOrgDuplicateLrNumberForTrip } from '@/features/trips/services/orgLrDuplicate.service';
import {
  normalizeOrgLrNumber,
  ORG_LR_DUPLICATE_MESSAGE,
} from '@/features/trips/services/orgLrNumber.util';
import { ThemedAlertModal } from '@/components/ThemedAlertModal';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Camera,
  Check,
  ChevronLeft,
  Hash,
  Images,
  MapPin,
  Route,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type DriverStageAttachmentVariant = 'pod' | 'lr';

export type DriverPodCompletionPageProps = {
  visible: boolean;
  variant?: DriverStageAttachmentVariant;
  onCloseToMap: () => void;
  /** Destination context — drop for POD, pickup for LR. */
  placeLabel: string;
  earnings: string;
  /** Defaults to EST. EARNINGS. */
  earningsLabel?: string;
  documents: tripDocumentsService.TripDocumentRow[];
  viewUrls: Record<string, string>;
  docsLoading: boolean;
  uploading: boolean;
  skipped: boolean;
  deletingId: string | null;
  actionBusy?: boolean;
  stepError: string | null;
  onUpload: (source: 'camera' | 'library') => void;
  onCancelUpload: () => void;
  onSkip: () => void;
  /** LR number, entered before upload. Only rendered/used when variant='lr'. */
  lrNumber?: string;
  onChangeLrNumber?: (value: string) => void;
  tripId?: string | null;
  /** Resolves a signed preview URL (and caches on parent). Pass force to bypass cache. */
  onResolvePreview: (
    doc: tripDocumentsService.TripDocumentRow,
    opts?: { force?: boolean },
  ) => Promise<string | null>;
  onDelete: (doc: tripDocumentsService.TripDocumentRow) => void;
  /** Runs after user confirms Complete in the dialog. */
  onConfirmAction: () => void;
  /**
   * Optional informational slot above the action button — used by the
   * Compliance module (variant='lr' only) to show a non-blocking "Compliance
   * pending" notice. Purely additive: passing null/undefined renders nothing,
   * and this component has no compliance logic of its own.
   */
  complianceNotice?: React.ReactNode;
};

const VARIANT_COPY = {
  pod: {
    eyebrow: 'FINISH DELIVERY',
    title: 'Almost done',
    subtitle: (place: string) =>
      `At ${place || 'drop-off'} · upload POD (preferred), then complete`,
    section: 'PROOF OF DELIVERY',
    uploadTitle: 'Upload POD',
    uploadHintEmpty: 'Receipt, stamp, or package',
    uploadHintReady: 'Add another photo if needed',
    skip: 'Skip for now',
    skipped: 'Skipped for now',
    action: 'Complete delivery',
    actionBusyLabel: 'Completing…',
    confirmTitle: 'Complete delivery?',
    confirmMessage: 'Finish this trip and mark delivery complete.',
    confirmAction: 'Complete',
    footerHint: 'Upload POD (preferred), or skip for now to complete',
    actionIcon: 'check-circle' as const,
    steps: [
      { id: 'pickup', label: 'Pickup' },
      { id: 'transit', label: 'Transit' },
      { id: 'pod', label: 'POD' },
      { id: 'done', label: 'Done' },
    ],
  },
  lr: {
    eyebrow: 'START TRANSIT',
    title: 'Attach pickup proof',
    subtitle: (place: string) =>
      `At ${place || 'pickup'} · LR, order copy, or pickup photo`,
    section: 'LR / ORDER COPY / PICKUP PROOF',
    uploadTitle: 'Upload attachment',
    uploadHintEmpty: 'LR, order copy, or pickup photo',
    uploadHintReady: 'Add another, or hold to start transit',
    skip: 'Skip attachment',
    skipped: 'Skipped',
    action: 'Start transit',
    actionBusyLabel: 'Starting…',
    confirmTitle: 'Start transit?',
    confirmMessage: 'Leave pickup and begin the trip to drop-off.',
    confirmAction: 'Start transit',
    footerHint: 'Upload or skip attachment to unlock transit',
    actionIcon: 'truck' as const,
    steps: [
      { id: 'arrive', label: 'Arrive' },
      { id: 'collect', label: 'Collect' },
      { id: 'attach', label: 'Attach' },
      { id: 'transit', label: 'Transit' },
    ],
  },
} as const;

export function DriverPodCompletionPage({
  visible,
  variant = 'pod',
  onCloseToMap,
  placeLabel,
  earnings,
  earningsLabel = 'EST. EARNINGS',
  documents,
  viewUrls,
  docsLoading,
  uploading,
  skipped,
  deletingId,
  actionBusy = false,
  stepError,
  onUpload,
  onCancelUpload,
  onSkip,
  lrNumber = '',
  onChangeLrNumber,
  tripId,
  onResolvePreview,
  onDelete,
  onConfirmAction,
  complianceNotice,
}: DriverPodCompletionPageProps) {
  const insets = useSafeAreaInsets();
  const copy = VARIANT_COPY[variant];
  const canComplete = documents.length >= 1 || skipped;
  const flowSteps = copy.steps;
  const pulse = useSharedValue(0);
  const enterProgress = useSharedValue(0);
  const stepPulse = useSharedValue(0);

  /** Index into `documents` while gallery is open; null = closed. */
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [lrIsDuplicate, setLrIsDuplicate] = useState(false);
  const [lrDuplicateAlertVisible, setLrDuplicateAlertVisible] = useState(false);

  const closePreview = useCallback(() => {
    setPreviewIndex(null);
  }, []);

  useEffect(() => {
    if (!visible) closePreview();
  }, [visible, closePreview]);

  useEffect(() => {
    if (variant !== 'lr' || !visible) {
      setLrIsDuplicate(false);
      return;
    }
    const id = (tripId ?? '').trim();
    if (!id || !normalizeOrgLrNumber(lrNumber)) {
      setLrIsDuplicate(false);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(() => {
      void findOrgDuplicateLrNumberForTrip({ tripId: id, lrNumber }).then((duplicate) => {
        if (cancelled) return;
        const isDuplicate = Boolean(duplicate);
        setLrIsDuplicate(isDuplicate);
        if (isDuplicate) setLrDuplicateAlertVisible(true);
      });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [variant, visible, tripId, lrNumber]);

  const requestUpload = (source: 'camera' | 'library') => {
    if (variant === 'lr' && lrIsDuplicate) {
      setLrDuplicateAlertVisible(true);
      return;
    }
    onUpload(source);
  };

  useEffect(() => {
    if (!visible) {
      enterProgress.value = 0;
      pulse.value = 0;
      stepPulse.value = 0;
      return;
    }
    // Entrance plays once per open — not again when canComplete flips mid-flow.
    enterProgress.value = 0;
    enterProgress.value = withTiming(1, {
      duration: 420,
      easing: Easing.out(Easing.cubic),
    });
  }, [visible, enterProgress, pulse, stepPulse]);

  useEffect(() => {
    if (!visible || canComplete) {
      pulse.value = 0;
      stepPulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
    stepPulse.value = withDelay(
      180,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );
  }, [visible, canComplete, pulse, stepPulse]);

  const uploadPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pulse.value * 0.01 }],
    opacity: interpolate(enterProgress.value, [0, 1], [0.88, 1]),
  }));

  const heroEnterStyle = useAnimatedStyle(() => ({
    opacity: interpolate(enterProgress.value, [0, 1], [0.72, 1]),
    transform: [{ translateY: interpolate(enterProgress.value, [0, 1], [6, 0]) }],
  }));

  const journeyEnterStyle = useAnimatedStyle(() => ({
    opacity: interpolate(enterProgress.value, [0, 1], [0.5, 1]),
    transform: [{ translateY: interpolate(enterProgress.value, [0, 1], [10, 0]) }],
  }));

  const currentDotPulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + stepPulse.value * 0.08 }],
    shadowOpacity: 0.12 + stepPulse.value * 0.1,
  }));

  const openPreview = useCallback(
    (doc: tripDocumentsService.TripDocumentRow) => {
      const idx = documents.findIndex((d) => d.id === doc.id);
      setPreviewIndex(idx >= 0 ? idx : 0);
    },
    [documents],
  );

  const requestConfirmAction = useCallback(() => {
    if (actionBusy) return;
    const title = copy.confirmTitle;
    const message = copy.confirmMessage;
    if (Platform.OS === 'web') {
      const w =
        typeof globalThis !== 'undefined'
          ? (globalThis as { confirm?: (msg: string) => boolean }).confirm
          : undefined;
      if (typeof w === 'function' && w(`${title}\n\n${message}`)) {
        onConfirmAction();
      }
      return;
    }
    Alert.alert(title, message, [
      { text: 'Back', style: 'cancel' },
      {
        text: copy.confirmAction,
        onPress: () => onConfirmAction(),
      },
    ]);
  }, [
    actionBusy,
    copy.confirmAction,
    copy.confirmMessage,
    copy.confirmTitle,
    onConfirmAction,
  ]);

  const previewOpen = previewIndex != null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={previewOpen ? closePreview : onCloseToMap}
    >
      <View style={styles.root}>
        <StatusBar style="light" />
        <LinearGradient
          colors={[FLOW_EMERALD_DARK, FLOW_EMERALD]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroChrome, { paddingTop: insets.top }]}
        >
          <View style={styles.header}>
            <TouchableOpacity
              onPress={onCloseToMap}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Back to map"
              hitSlop={8}
            >
              <ChevronLeft size={20} color={Theme.textOnPrimary} strokeWidth={2.4} />
              <Text style={styles.backText}>Map</Text>
            </TouchableOpacity>
            <View style={styles.headerCenter}>
              <Route size={11} color={FLOW_MINT} strokeWidth={2.5} />
              <Text style={styles.headerEyebrow}>{copy.eyebrow}</Text>
            </View>
            <View style={styles.headerSpacer} />
          </View>

          <Animated.View style={[styles.heroBody, heroEnterStyle]}>
            <Text style={styles.heroTitle}>{copy.title}</Text>
            <View style={styles.placeChip}>
              <MapPin size={12} color={FLOW_MINT} strokeWidth={2.4} />
              <Text style={styles.placeChipText} numberOfLines={1}>
                {placeLabel || (variant === 'lr' ? 'Pickup' : 'Drop-off')}
              </Text>
            </View>
            <Text style={styles.heroSubtitle} numberOfLines={2}>
              {copy.subtitle(placeLabel)}
            </Text>
          </Animated.View>
        </LinearGradient>

        <Animated.View style={[styles.journeyCard, journeyEnterStyle]}>
          <View style={styles.flowRow}>
            {flowSteps.map((s, index) => {
              const last = index === flowSteps.length - 1;
              const done = index < 2 || (index === 2 && canComplete);
              const current = index === 2 && !canComplete;
              const ready = index === 3 && canComplete;
              const segmentOn = index < 2 || (index === 2 && canComplete);
              return (
                <View key={s.id} style={styles.flowStep}>
                  <View style={styles.flowDotSlot}>
                    {last ? null : (
                      <View
                        style={styles.flowSegment}
                        pointerEvents="none"
                      >
                        <View
                          style={[
                            styles.flowSegmentFill,
                            segmentOn && styles.flowSegmentFillOn,
                          ]}
                        />
                      </View>
                    )}
                    <Animated.View
                      style={[
                        styles.flowDot,
                        done && styles.flowDotDone,
                        current && styles.flowDotCurrent,
                        ready && styles.flowDotReady,
                        current ? currentDotPulseStyle : undefined,
                      ]}
                    >
                      {done ? (
                        <Check size={11} color={Theme.textOnPrimary} strokeWidth={3} />
                      ) : (
                        <Text
                          style={[
                            styles.flowDotNum,
                            (current || ready) && styles.flowDotNumCurrent,
                          ]}
                        >
                          {index + 1}
                        </Text>
                      )}
                    </Animated.View>
                  </View>
                  <Text
                    style={[
                      styles.flowLabel,
                      (done || current || ready) && styles.flowLabelOn,
                      current && styles.flowLabelCurrent,
                    ]}
                    numberOfLines={1}
                  >
                    {s.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </Animated.View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 120,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {stepError ? (
            <Animated.View entering={FadeIn.duration(220)} style={styles.errorWrap}>
              <FontAwesome name="exclamation-circle" size={12} color={Theme.negative} />
              <Text style={styles.errorText} numberOfLines={3}>
                {stepError}
              </Text>
            </Animated.View>
          ) : null}

          <Animated.View
            entering={FadeInDown.duration(320).delay(60).springify().damping(18)}
            style={styles.studioCard}
          >
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleCol}>
                <Text style={styles.sectionLabel}>{copy.section}</Text>
                <Text style={styles.uploadLead} numberOfLines={2}>
                  {uploading
                    ? 'Uploading…'
                    : canComplete
                      ? copy.uploadHintReady
                      : copy.uploadHintEmpty}
                </Text>
              </View>
              {docsLoading ? (
                <LoadingIndicator size="small" color={FLOW_EMERALD} />
              ) : (
                <View style={styles.fileCountPill}>
                  <Text style={styles.fileCount}>
                    {documents.length} file{documents.length === 1 ? '' : 's'}
                  </Text>
                </View>
              )}
            </View>

            {variant === 'lr' ? (
              <View style={styles.lrNumberField}>
                <View
                  style={[
                    styles.lrNumberRow,
                    lrIsDuplicate ? styles.lrNumberInputError : null,
                  ]}
                >
                  <Hash
                    size={14}
                    color={lrIsDuplicate ? Theme.negative : FLOW_EMERALD}
                    strokeWidth={2.4}
                  />
                  <TextInput
                    value={lrNumber ?? ''}
                    onChangeText={(value) => {
                      setLrIsDuplicate(false);
                      onChangeLrNumber?.(value);
                    }}
                    placeholder="# LR number (optional)"
                    placeholderTextColor={Theme.textMuted}
                    style={styles.lrNumberInput}
                    autoCapitalize="characters"
                    editable={!uploading}
                    returnKeyType="done"
                    accessibilityLabel="LR number"
                  />
                </View>
                {lrIsDuplicate ? (
                  <Text style={styles.lrNumberDuplicateHint}>{ORG_LR_DUPLICATE_MESSAGE}</Text>
                ) : null}
              </View>
            ) : null}

            <Animated.View style={[styles.uploadTilesRow, uploadPulseStyle]}>
              <TouchableOpacity
                style={[styles.uploadTile, uploading && styles.uploadZoneBusy]}
                onPress={() => requestUpload('camera')}
                disabled={uploading}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Take photo with camera"
              >
                <View style={styles.uploadIconPlate}>
                  {uploading ? (
                    <LoadingIndicator size="small" color={FLOW_EMERALD} />
                  ) : (
                    <Camera size={18} color={FLOW_EMERALD} strokeWidth={2.3} />
                  )}
                </View>
                <View style={styles.uploadCopy}>
                  <Text style={styles.uploadTitle}>Camera</Text>
                  <Text style={styles.uploadHint} numberOfLines={1}>
                    Live photo
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.uploadSplit} />

              <TouchableOpacity
                style={[styles.uploadTile, uploading && styles.uploadZoneBusy]}
                onPress={() => requestUpload('library')}
                disabled={uploading}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Choose from photo library"
              >
                <View style={styles.uploadIconPlate}>
                  {uploading ? (
                    <LoadingIndicator size="small" color={FLOW_EMERALD} />
                  ) : (
                    <Images size={18} color={FLOW_EMERALD} strokeWidth={2.3} />
                  )}
                </View>
                <View style={styles.uploadCopy}>
                  <Text style={styles.uploadTitle}>Library</Text>
                  <Text style={styles.uploadHint} numberOfLines={1}>
                    Existing photo
                  </Text>
                </View>
              </TouchableOpacity>
            </Animated.View>

            <Animated.View
              entering={FadeIn.duration(280).delay(280)}
              style={styles.secondaryActions}
            >
              {uploading ? (
                <TouchableOpacity onPress={onCancelUpload} style={styles.skipChip} hitSlop={6}>
                  <Text style={styles.skipMuted}>Cancel</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  onPress={onSkip}
                  style={[styles.skipChip, skipped && styles.skipChipOn]}
                  disabled={skipped}
                  hitSlop={6}
                >
                  <Text style={[styles.skipEm, skipped && styles.skipEmOn]}>
                    {skipped ? copy.skipped : copy.skip}
                  </Text>
                </TouchableOpacity>
              )}
            </Animated.View>
          </Animated.View>

          {documents.length > 0 ? (
            <Animated.View entering={FadeInDown.duration(280).springify().damping(18)} style={styles.fileList}>
              {documents.map((doc) => {
                const thumb = viewUrls[doc.id];
                return (
                  <View key={doc.id} style={styles.fileRow}>
                    <Pressable
                      onPress={() => openPreview(doc)}
                      style={styles.fileThumbWrap}
                      accessibilityLabel={`View ${doc.file_name || 'POD'}`}
                    >
                      {thumb ? (
                        <Image
                          source={{ uri: thumb }}
                          style={styles.fileThumb}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.fileThumbFallback}>
                          <FontAwesome
                            name="file-image-o"
                            size={13}
                            color={Theme.textMuted}
                          />
                        </View>
                      )}
                    </Pressable>
                    <View style={styles.fileTextCol}>
                      <Text style={styles.fileName} numberOfLines={1}>
                        {doc.file_name || 'POD'}
                      </Text>
                      <Text style={styles.fileMeta}>
                        {doc.document_number ? `LR #${doc.document_number}` : 'Ready'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => openPreview(doc)}
                      style={styles.fileIconBtn}
                      accessibilityLabel="View POD"
                      hitSlop={4}
                    >
                      <FontAwesome name="eye" size={13} color={FLOW_EMERALD} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onDelete(doc)}
                      style={[styles.fileIconBtn, styles.fileDeleteBtn]}
                      disabled={deletingId === doc.id}
                      accessibilityLabel="Delete POD"
                      hitSlop={4}
                    >
                      {deletingId === doc.id ? (
                        <LoadingIndicator size="small" color={Theme.negative} />
                      ) : (
                        <FontAwesome name="trash-o" size={13} color={Theme.negative} />
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </Animated.View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              // Web keeps the floating driver tab dock above RN Modals; native
              // fullScreen covers it — only pad the dock height on web.
              paddingBottom:
                Math.max(insets.bottom, 10) +
                (Platform.OS === 'web' ? Layout.tabBarDockHeight + 8 : 12),
              backgroundColor: Theme.surface,
            },
          ]}
        >
          {complianceNotice}
          <View style={styles.footerDock}>
            <View style={styles.yieldChip}>
              <View style={styles.earnIcon}>
                <FontAwesome name="money" size={12} color={FLOW_EMERALD} />
              </View>
              <View style={styles.earnTextCol}>
                <Text style={styles.earnLabel}>{earningsLabel}</Text>
                <Text style={styles.earnValue} numberOfLines={1}>
                  {earnings}
                </Text>
              </View>
            </View>

            {canComplete ? (
              <Animated.View
                entering={FadeIn.duration(260)}
                style={[styles.primaryActionBtn, actionBusy && styles.btnDisabled]}
              >
                <TouchableOpacity
                  onPress={requestConfirmAction}
                  disabled={actionBusy}
                  activeOpacity={0.9}
                  accessibilityRole="button"
                  accessibilityLabel={copy.action}
                >
                  <LinearGradient
                    colors={[FLOW_EMERALD, FLOW_EMERALD_DARK]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.primaryActionGradient}
                  >
                    {actionBusy ? (
                      <LoadingIndicator size="small" color={Theme.textOnPrimary} />
                    ) : (
                      <FontAwesome name={copy.actionIcon} size={15} color={Theme.textOnPrimary} />
                    )}
                    <Text style={styles.primaryActionText} numberOfLines={1}>
                      {actionBusy ? copy.actionBusyLabel : copy.action}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            ) : (
              <View style={styles.footerHint}>
                <Text style={styles.footerHintText}>{copy.footerHint}</Text>
              </View>
            )}
          </View>
        </View>

        <DriverDocumentGalleryPreview
          visible={previewOpen}
          asOverlay
          documents={documents}
          viewUrls={viewUrls}
          initialIndex={previewIndex ?? 0}
          onClose={closePreview}
          onResolvePreview={onResolvePreview}
          fallbackLabel={variant === 'lr' ? 'Attachment' : 'POD'}
        />
      </View>
      <ThemedAlertModal
        visible={lrDuplicateAlertVisible}
        title="LR already exists"
        message={ORG_LR_DUPLICATE_MESSAGE}
        okText="OK"
        variant="warning"
        onOk={() => setLrDuplicateAlertVisible(false)}
        onRequestClose={() => setLrDuplicateAlertVisible(false)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: FLOW_EMERALD_DARK,
  },
  heroChrome: {
    paddingBottom: 28,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 6,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    minWidth: 56,
    minHeight: 40,
  },
  backText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  headerEyebrow: {
    ...FinanceTxnTypography.fieldLabel,
    color: FLOW_MINT,
  },
  headerSpacer: { minWidth: 56 },
  heroBody: {
    paddingHorizontal: TRIP_SHEET_BODY_PAD.horizontal,
    gap: 6,
    paddingBottom: 14,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '600',
    fontStyle: 'italic',
    color: '#fff',
    letterSpacing: -0.35,
  },
  placeChip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.driverHeroChipBg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverHeroMintBorder,
  },
  placeChipText: {
    flexShrink: 1,
    ...FinanceTxnTypography.dateLine,
    color: FLOW_MINT,
    textTransform: 'none',
    letterSpacing: 0.1,
  },
  heroSubtitle: {
    ...FinanceTxnTypography.dateLine,
    color: Theme.driverHeroMintText,
    textTransform: 'none',
    letterSpacing: 0.2,
  },
  journeyCard: {
    marginHorizontal: TRIP_SHEET_BODY_PAD.horizontal,
    marginTop: -16,
    marginBottom: 6,
    backgroundColor: Theme.surface,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    zIndex: 2,
    ...Platform.select({
      ios: {
        shadowColor: Theme.shadow,
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
  },
  flowStep: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  flowDotSlot: {
    width: '100%',
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  flowSegment: {
    position: 'absolute',
    left: '50%',
    width: '100%',
    top: 10,
    height: 2,
    borderRadius: 1,
    backgroundColor: Theme.borderLight,
    overflow: 'hidden',
    zIndex: 0,
  },
  flowSegmentFill: {
    height: '100%',
    width: '0%',
    backgroundColor: FLOW_EMERALD,
  },
  flowSegmentFillOn: {
    width: '100%',
  },
  flowDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Theme.surface,
    borderWidth: 1.5,
    borderColor: Theme.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
    ...Platform.select({
      ios: {
        shadowColor: FLOW_EMERALD,
        shadowOffset: { width: 0, height: 0 },
        shadowRadius: 6,
        shadowOpacity: 0,
      },
      default: {},
    }),
  },
  flowDotDone: {
    backgroundColor: FLOW_EMERALD,
    borderColor: FLOW_EMERALD,
  },
  flowDotCurrent: {
    backgroundColor: Theme.surface,
    borderWidth: 2,
    borderColor: FLOW_EMERALD,
  },
  flowDotReady: {
    borderWidth: 2,
    borderColor: FLOW_EMERALD,
    backgroundColor: Theme.driverEmeraldMuted,
  },
  flowDotNum: {
    ...FinanceTxnTypography.fieldLabel,
    fontSize: 10,
    fontWeight: '600',
    color: Theme.textMuted,
    letterSpacing: 0,
  },
  flowDotNumCurrent: {
    color: FLOW_EMERALD,
  },
  flowLabel: {
    ...FinanceTxnTypography.fieldLabel,
    color: Theme.textMuted,
    textAlign: 'center',
    width: '100%',
    paddingHorizontal: 2,
  },
  flowLabelOn: {
    color: Theme.textPrimaryDark,
  },
  flowLabelCurrent: {
    color: FLOW_EMERALD,
    fontWeight: '600',
  },
  footerDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  yieldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
    flexShrink: 0,
    maxWidth: 148,
  },
  earnIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Theme.driverEmeraldMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  earnTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  earnValue: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    color: Theme.textPrimaryDark,
    letterSpacing: -0.2,
  },
  earnLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  scroll: {
    flex: 1,
    backgroundColor: Theme.screenBackground,
  },
  scrollContent: {
    paddingHorizontal: TRIP_SHEET_BODY_PAD.horizontal,
    paddingTop: 8,
    gap: 12,
  },
  studioCard: {
    backgroundColor: Theme.surface,
    borderRadius: 16,
    padding: 12,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  sectionTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    paddingRight: 4,
  },
  fileCountPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Theme.driverEmeraldMuted,
  },
  errorWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: Theme.negativeMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.negative,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: Theme.negative,
    lineHeight: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  sectionLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  fileCount: {
    ...FinanceTxnTypography.tripId,
    color: FLOW_EMERALD,
  },
  uploadLead: {
    ...FinanceTxnTypography.dateLine,
    textTransform: 'none',
    letterSpacing: 0.2,
  },
  lrNumberField: {
    gap: 6,
  },
  lrNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: Theme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 2,
    backgroundColor: Theme.screenBackground,
    minHeight: 46,
  },
  lrNumberInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '700',
    color: Theme.textPrimaryDark,
    paddingVertical: 10,
  },
  lrNumberInputError: {
    borderColor: Theme.negative,
    backgroundColor: Theme.negativeMuted,
  },
  lrNumberDuplicateHint: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    color: Theme.negative,
  },
  uploadTilesRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
    backgroundColor: Theme.driverEmeraldMuted,
    overflow: 'hidden',
  },
  uploadTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 10,
    minHeight: 92,
  },
  uploadSplit: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: 12,
    backgroundColor: Theme.driverEmeraldBorderSoft,
  },
  uploadCopy: {
    alignItems: 'center',
    gap: 2,
    minWidth: 0,
  },
  uploadZoneBusy: {
    opacity: 0.72,
  },
  uploadIconPlate: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Theme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
  },
  uploadTitle: {
    ...FinanceTxnTypography.partyTitle,
    textTransform: 'none',
    textAlign: 'center',
  },
  uploadHint: {
    ...FinanceTxnTypography.dateLine,
    textAlign: 'center',
  },
  secondaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: 0,
    paddingTop: 2,
  },
  skipChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: Theme.driverEmeraldMuted,
  },
  skipChipOn: {
    backgroundColor: Theme.screenBackground,
  },
  skipEm: {
    ...FinanceTxnTypography.tripId,
    color: FLOW_EMERALD,
  },
  skipEmOn: {
    color: Theme.textMuted,
  },
  skipMuted: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.textMuted,
  },
  fileList: {
    gap: 6,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.surface,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.border,
  },
  fileThumbWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    overflow: 'hidden',
    flexShrink: 0,
  },
  fileThumb: {
    width: '100%',
    height: '100%',
  },
  fileThumbFallback: {
    flex: 1,
    backgroundColor: Theme.screenBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  fileName: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.textPrimaryDark,
  },
  fileMeta: {
    fontSize: 10,
    fontWeight: '600',
    color: FLOW_EMERALD,
  },
  fileIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.driverEmeraldMuted,
  },
  fileDeleteBtn: {
    backgroundColor: Theme.negativeMuted,
  },
  footer: {
    paddingHorizontal: TRIP_SHEET_BODY_PAD.horizontal,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.border,
  },
  primaryActionBtn: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    overflow: 'hidden',
  },
  primaryActionGradient: {
    minHeight: TRIP_SHEET_BTN_HEIGHT + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  primaryActionText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.15,
    color: '#fff',
  },
  footerHint: {
    flex: 1,
    minWidth: 0,
    minHeight: TRIP_SHEET_BTN_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: Theme.screenBackground,
    paddingHorizontal: 10,
  },
  footerHintText: {
    ...FinanceTxnTypography.dateLine,
    textAlign: 'center',
    textTransform: 'none',
  },
  btnDisabled: { opacity: 0.7 },
});
