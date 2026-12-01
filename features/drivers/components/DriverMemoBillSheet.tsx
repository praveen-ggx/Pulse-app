/**
 * Create / view / edit Self tip transport memo — professional bill + WhatsApp share.
 * To = tagged party only; Value = tagged yield only.
 */
import { DocumentDateCalendar } from '@/components/DocumentDateCalendar';
import Layout from '@/constants/Layout';
import Theme from '@/constants/Theme';
import {
  driverBodySecondary,
  driverUIBold,
  driverUISemiBold,
} from '@/constants/DriverTypography';
import {
  buildMemoBillHtml,
  buildMemoBillModel,
  buildMemoBillWhatsAppMessage,
  formatMemoAmountInr,
  formatMemoDate,
  normalizeTripDateYmd,
  todayTripDateYmd,
  tripDateYmdToIso,
  type DriverMemoBillExtras,
  type DriverMemoBillModel,
} from '@/features/drivers/utils/driverMemoBill.util';
import type { TripRow } from '@/features/trips/services/trips.service';
import { injectPulseWatermarkIntoHtml } from '@/lib/reportWatermark.util';
import { printHtmlOnWeb } from '@/lib/webPrint.util';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  CalendarDays,
  FileText,
  Link2,
  MessageCircle,
  Pencil,
  Share2,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = {
  visible: boolean;
  trip: TripRow | null;
  tripDisplay?: string | null;
  driverNameFallback?: string | null;
  businessNameFallback?: string | null;
  vehicleTypeFallback?: string | null;
  /** DCO onboarded fleet labels (type · number) — Self tip presets only. */
  vehiclePresets?: readonly string[];
  /**
   * Self tips: editable (and may pick from presets).
   * Other / non-self: locked to the preset / saved value.
   */
  vehicleEditable?: boolean;
  colors: {
    text: string;
    textMuted: string;
    surface: string;
    border: string;
    emerald: string;
    emeraldMuted: string;
  };
  isDark: boolean;
  onClose: () => void;
  onSave: (extras: DriverMemoBillExtras) => Promise<{ error: Error | null }>;
  onShareWhatsApp: (message: string) => Promise<void>;
  /** Open Self tip wizard so party / yield / route / date stay omnichannel. */
  onEditLinkedTip?: () => void;
};

export function DriverMemoBillSheet({
  visible,
  trip,
  tripDisplay,
  driverNameFallback,
  businessNameFallback,
  vehicleTypeFallback,
  vehiclePresets = [],
  vehicleEditable = true,
  colors,
  isDark,
  onClose,
  onSave,
  onShareWhatsApp,
  onEditLinkedTip,
}: Props) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const [businessName, setBusinessName] = useState('');
  const [driverName, setDriverName] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [remarks, setRemarks] = useState('');
  const [tripDateYmd, setTripDateYmd] = useState(todayTripDateYmd());
  const [iosDateOpen, setIosDateOpen] = useState(false);

  const baseModel = useMemo((): DriverMemoBillModel | null => {
    if (!trip) return null;
    return buildMemoBillModel({
      trip,
      tripDisplay,
      driverNameFallback,
      businessNameFallback,
      vehicleTypeFallback,
    });
  }, [
    trip,
    tripDisplay,
    driverNameFallback,
    businessNameFallback,
    vehicleTypeFallback,
  ]);

  useEffect(() => {
    if (!visible || !baseModel) return;
    setBusinessName(baseModel.businessName);
    setDriverName(baseModel.driverName);
    const savedVehicle =
      baseModel.vehicleType === '—' ? '' : baseModel.vehicleType;
    const presetMatch =
      savedVehicle &&
      vehiclePresets.some(
        (p) => p.trim().toLowerCase() === savedVehicle.trim().toLowerCase(),
      )
        ? savedVehicle
        : '';
    const nextVehicle =
      presetMatch ||
      savedVehicle ||
      String(vehicleTypeFallback ?? '').trim() ||
      (vehiclePresets[0] ? String(vehiclePresets[0]) : '');
    setVehicleType(nextVehicle);
    setRemarks(baseModel.remarks);
    setTripDateYmd(
      normalizeTripDateYmd(baseModel.issuedAt) || todayTripDateYmd(),
    );
    setIosDateOpen(false);
    setEditing(!baseModel.hasSavedMemo);
    setError(null);
    setSyncNote(null);
    setSaving(false);
    setSharing(false);
  }, [visible, baseModel, vehiclePresets, vehicleTypeFallback]);

  const previewModel = useMemo((): DriverMemoBillModel | null => {
    if (!baseModel) return null;
    return {
      ...baseModel,
      businessName: businessName.trim() || baseModel.businessName,
      driverName: driverName.trim() || baseModel.driverName,
      vehicleType: vehicleType.trim() || baseModel.vehicleType,
      remarks: remarks.trim(),
      issuedAt: tripDateYmdToIso(tripDateYmd),
    };
  }, [
    baseModel,
    businessName,
    driverName,
    vehicleType,
    remarks,
    tripDateYmd,
  ]);

  const openTripDatePicker = useCallback(() => {
    const current = new Date(tripDateYmdToIso(tripDateYmd));
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode: 'date',
        maximumDate: new Date(),
        onChange: (_event, date) => {
          if (!date) return;
          const ymd = normalizeTripDateYmd(date.toISOString());
          if (ymd) {
            setTripDateYmd(ymd);
            setSyncNote('Trip date will sync to the Self tip when you save.');
          }
        },
      });
      return;
    }
    setIosDateOpen((open) => !open);
  }, [tripDateYmd]);

  const handleSave = useCallback(async () => {
    if (!previewModel || !trip) return;
    setSaving(true);
    setError(null);
    const extras: DriverMemoBillExtras = {
      businessName: previewModel.businessName,
      driverName: previewModel.driverName,
      vehicleType:
        previewModel.vehicleType === '—'
          ? null
          : previewModel.vehicleType,
      remarks: previewModel.remarks || null,
      memoNo: previewModel.memoNo,
      issuedAt: tripDateYmdToIso(tripDateYmd),
    };
    const res = await onSave(extras);
    setSaving(false);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setSyncNote(
      'Saved · party, yield, route & trip date stay linked on the Self tip.',
    );
    setEditing(false);
  }, [previewModel, trip, onSave, tripDateYmd]);

  const ensureSaved = useCallback(async (): Promise<boolean> => {
    if (!editing && baseModel?.hasSavedMemo) return true;
    if (!previewModel || !trip) return false;
    setSaving(true);
    setError(null);
    const extras: DriverMemoBillExtras = {
      businessName: previewModel.businessName,
      driverName: previewModel.driverName,
      vehicleType:
        previewModel.vehicleType === '—'
          ? null
          : previewModel.vehicleType,
      remarks: previewModel.remarks || null,
      memoNo: previewModel.memoNo,
      issuedAt: tripDateYmdToIso(tripDateYmd),
    };
    const res = await onSave(extras);
    setSaving(false);
    if (res.error) {
      setError(res.error.message);
      return false;
    }
    setSyncNote(
      'Saved · party, yield, route & trip date stay linked on the Self tip.',
    );
    setEditing(false);
    return true;
  }, [
    editing,
    baseModel?.hasSavedMemo,
    previewModel,
    trip,
    onSave,
    tripDateYmd,
  ]);

  const handleWhatsApp = useCallback(async () => {
    if (!previewModel) return;
    setSharing(true);
    setError(null);
    try {
      const ok = await ensureSaved();
      if (!ok) return;
      await onShareWhatsApp(buildMemoBillWhatsAppMessage(previewModel));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open WhatsApp');
    } finally {
      setSharing(false);
    }
  }, [previewModel, ensureSaved, onShareWhatsApp]);

  const handleSharePdf = useCallback(async () => {
    if (!previewModel) return;
    setSharing(true);
    setError(null);
    try {
      const ok = await ensureSaved();
      if (!ok) return;
      const html = injectPulseWatermarkIntoHtml(buildMemoBillHtml(previewModel));
      // expo-print does not return a file URI on web — use the iframe print path.
      if (Platform.OS === 'web') {
        const printed = await printHtmlOnWeb(html, {
          title: `Memo ${previewModel.memoNo}`,
        });
        if (!printed) {
          setError('Could not open print preview. Try again or use WhatsApp.');
        }
        return;
      }
      const file = await Print.printToFileAsync({ html });
      const uri = String(file?.uri ?? '').trim();
      if (!uri) {
        setError('Could not create memo PDF on this device.');
        return;
      }
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setError('Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Memo ${previewModel.memoNo}`,
        UTI: 'com.adobe.pdf',
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share memo PDF');
    } finally {
      setSharing(false);
    }
  }, [previewModel, ensureSaved]);

  if (!trip || !previewModel) return null;

  const cardBg = isDark ? Theme.driverSurfaceElevated : Theme.cardWhite;
  const muted = colors.textMuted;
  const ink = colors.text;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: Theme.screenBackground }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top + 12,
              borderBottomColor: colors.border,
              backgroundColor: isDark
                ? Theme.driverEmeraldDark
                : Theme.driverEmerald,
            },
          ]}
        >
          <View style={styles.headerCopy}>
            <Text style={styles.headerKicker}>
              {previewModel.hasSavedMemo && !editing
                ? 'MEMO BILL'
                : editing
                  ? 'EDIT MEMO'
                  : 'CREATE MEMO'}
            </Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {previewModel.memoNo}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Close memo"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <X size={20} color={Theme.buttonDarkText} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 120 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.linkBanner,
              {
                backgroundColor: colors.emeraldMuted,
                borderColor: Theme.driverEmeraldBorderSoft,
              },
            ]}
          >
            <Link2 size={14} color={colors.emerald} strokeWidth={2.4} />
            <Text style={[styles.linkBannerText, { color: colors.text }]}>
              Linked to Self tip — party, yield, route & trip date stay in sync
              across memo and tip.
            </Text>
          </View>
          {onEditLinkedTip ? (
            <TouchableOpacity
              onPress={onEditLinkedTip}
              style={[
                styles.editTipBtn,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Edit linked tip details"
            >
              <Pencil size={14} color={colors.emerald} strokeWidth={2.4} />
              <Text style={[styles.editTipBtnText, { color: colors.emerald }]}>
                Edit tip · party / yield / route / date
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Uber-style invoice preview — locked To / Value / Route */}
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: isDark ? Theme.driverSurfaceElevated : Theme.cardWhite,
                borderColor: isDark ? colors.border : Theme.borderLight,
              },
            ]}
          >
            <View style={styles.invoiceTop}>
              <Text
                style={[styles.toName, { color: ink }]}
                numberOfLines={3}
              >
                {previewModel.toParty}
              </Text>
              <View style={styles.brandBlock}>
                <Text
                  style={[styles.brandWordmark, { color: ink }]}
                  numberOfLines={2}
                >
                  {previewModel.businessName}
                </Text>
                <Text style={[styles.issuedBy, { color: muted }]}>
                  Memo issued by {previewModel.businessName} on behalf of:{'\n'}
                  {previewModel.driverName}.
                </Text>
              </View>
            </View>

            <View style={styles.metaBlock}>
              <Text style={[styles.metaLine, { color: ink }]}>
                <Text style={styles.metaStrong}>Memo Number: </Text>
                {previewModel.memoNo}
              </Text>
              <Text style={[styles.metaLine, { color: ink }]}>
                <Text style={styles.metaStrong}>Trip Date: </Text>
                {formatMemoDate(previewModel.issuedAt)}
              </Text>
              <Text style={[styles.metaLine, { color: ink }]}>
                <Text style={styles.metaStrong}>Vehicle Type: </Text>
                {previewModel.vehicleType}
              </Text>
              <Text style={[styles.metaLine, { color: ink }]}>
                <Text style={styles.metaStrong}>Trip: </Text>
                {previewModel.tripDisplay}
              </Text>
            </View>

            <View style={[styles.tableHead, { borderColor: ink }]}>
              <Text style={[styles.thDate, { color: ink }]}>Date</Text>
              <Text style={[styles.thDesc, { color: ink }]}>Description</Text>
              <Text style={[styles.thAmt, { color: ink }]}>Net Amount</Text>
            </View>
            <View style={[styles.tableBody, { borderColor: ink }]}>
              <Text style={[styles.tdDate, { color: ink }]}>
                {formatMemoDate(previewModel.issuedAt)}
              </Text>
              <View style={styles.tdDesc}>
                <Text style={[styles.svcLine, { color: ink }]}>
                  Transportation Service ({previewModel.pickup} to{' '}
                  {previewModel.drop}).
                </Text>
                <Text style={[styles.fareTitle, { color: ink }]}>Fare</Text>
                <View style={styles.fareRow}>
                  <Text style={[styles.fareLabel, { color: ink }]}>
                    Net Amount
                  </Text>
                  <Text style={[styles.fareValue, { color: ink }]}>
                    {formatMemoAmountInr(previewModel.valueInr)}
                  </Text>
                </View>
                {previewModel.remarks ? (
                  <Text style={[styles.remarksInline, { color: muted }]}>
                    Remarks: {previewModel.remarks}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.tdAmt, { color: ink }]}>
                {formatMemoAmountInr(previewModel.valueInr)}
              </Text>
            </View>

            <View style={styles.totalsBlock}>
              <View style={styles.totalsRow}>
                <Text style={[styles.totalsLabel, { color: ink }]}>
                  Total net
                </Text>
                <Text style={[styles.totalsValue, { color: ink }]}>
                  {formatMemoAmountInr(previewModel.valueInr)}
                </Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={[styles.totalsGross, { color: ink }]}>
                  Gross Amount
                </Text>
                <Text style={[styles.totalsGross, { color: ink }]}>
                  {formatMemoAmountInr(previewModel.valueInr)}
                </Text>
              </View>
            </View>

            <View style={styles.invoiceFoot}>
              <Text style={[styles.footCat, { color: muted }]}>
                Category of services: Goods Transport Services
              </Text>
              <Text style={[styles.footEntity, { color: muted }]}>
                Name: {previewModel.businessName}
              </Text>
              <Text style={[styles.footEntity, { color: muted }]}>
                Issued by: {previewModel.driverName}
              </Text>
            </View>
          </View>

          {editing ? (
            <View
              style={[
                styles.formCard,
                {
                  backgroundColor: cardBg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.formTitle, { color: ink }]}>
                Memo details
              </Text>
              <Text style={[styles.formHint, { color: muted }]}>
                Party, yield, route & trip date stay linked to the tip. Business
                name, driver, vehicle, and remarks are memo-only. Changing trip
                date updates the Self tip too.
              </Text>
              <TouchableOpacity
                onPress={openTripDatePicker}
                style={[
                  styles.dateField,
                  {
                    borderColor: colors.border,
                    backgroundColor: Theme.screenBackground,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Edit trip date on memo"
              >
                <CalendarDays size={15} color={colors.emerald} strokeWidth={2.4} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.inputLabel, { color: muted }]}>
                    Trip date (linked)
                  </Text>
                  <Text style={[styles.dateFieldValue, { color: ink }]}>
                    {formatMemoDate(tripDateYmdToIso(tripDateYmd))}
                  </Text>
                </View>
              </TouchableOpacity>
              {Platform.OS === 'web' && iosDateOpen ? (
                <View
                  style={[
                    styles.iosDateWrap,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                  ]}
                >
                  <DocumentDateCalendar
                    selectedIso={tripDateYmd}
                    maxDate={todayTripDateYmd()}
                    onSelect={(iso) => {
                      const ymd = normalizeTripDateYmd(iso);
                      if (ymd) {
                        setTripDateYmd(ymd);
                        setSyncNote(
                          'Trip date will sync to the Self tip when you save.',
                        );
                      }
                      setIosDateOpen(false);
                    }}
                  />
                </View>
              ) : null}
              {Platform.OS === 'ios' && iosDateOpen ? (
                <View
                  style={[
                    styles.iosDateWrap,
                    { borderColor: colors.border, backgroundColor: colors.surface },
                  ]}
                >
                  <DateTimePicker
                    value={new Date(tripDateYmdToIso(tripDateYmd))}
                    mode="date"
                    display="inline"
                    maximumDate={new Date()}
                    onChange={(_event, date) => {
                      if (!date) return;
                      const ymd = normalizeTripDateYmd(date.toISOString());
                      if (ymd) {
                        setTripDateYmd(ymd);
                        setSyncNote(
                          'Trip date will sync to the Self tip when you save.',
                        );
                      }
                    }}
                  />
                  <TouchableOpacity
                    onPress={() => setIosDateOpen(false)}
                    style={styles.iosDateDone}
                  >
                    <Text style={[styles.iosDateDoneText, { color: colors.emerald }]}>
                      Done
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <Field
                label="Business name"
                value={businessName}
                onChangeText={setBusinessName}
                placeholder="Your transport / business name"
                colors={colors}
                ink={ink}
              />
              <Field
                label="Driver name"
                value={driverName}
                onChangeText={setDriverName}
                placeholder="Driver name on memo"
                colors={colors}
                ink={ink}
              />
              <View style={styles.fieldWrap}>
                <Text style={[styles.inputLabel, { color: muted }]}>
                  Vehicle type
                </Text>
                {vehiclePresets.length > 0 ? (
                  <View style={styles.presetWrap}>
                    {vehiclePresets.map((preset) => {
                      const on =
                        vehicleType.trim().toLowerCase() ===
                        preset.trim().toLowerCase();
                      const canSelect = vehicleEditable || on;
                      return (
                        <TouchableOpacity
                          key={preset}
                          disabled={!vehicleEditable}
                          onPress={() => {
                            if (!vehicleEditable) return;
                            setVehicleType(preset);
                          }}
                          style={[
                            styles.presetChip,
                            {
                              borderColor: on
                                ? colors.emerald
                                : colors.border,
                              backgroundColor: on
                                ? colors.emeraldMuted
                                : Theme.screenBackground,
                              opacity: canSelect ? 1 : 0.45,
                            },
                          ]}
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: on,
                            disabled: !vehicleEditable,
                          }}
                          accessibilityLabel={`Vehicle ${preset}`}
                        >
                          <Text
                            style={[
                              styles.presetChipText,
                              {
                                color: on ? colors.emerald : ink,
                              },
                            ]}
                            numberOfLines={2}
                          >
                            {preset}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}
                {vehicleEditable ? (
                  <TextInput
                    value={vehicleType}
                    onChangeText={setVehicleType}
                    placeholder={
                      vehiclePresets.length > 0
                        ? 'Or type type · number'
                        : 'e.g. Open 20 Feet · MH12AB1234'
                    }
                    placeholderTextColor={Theme.textMuted}
                    style={[
                      styles.input,
                      {
                        color: ink,
                        borderColor: colors.border,
                        backgroundColor: Theme.screenBackground,
                      },
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.input,
                      styles.lockedVehicle,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.emeraldMuted,
                      },
                    ]}
                  >
                    <Text style={[styles.lockedVehicleText, { color: ink }]}>
                      {vehicleType.trim() || '—'}
                    </Text>
                    <Text style={[styles.lockedVehicleHint, { color: muted }]}>
                      Locked · not a Self tip
                    </Text>
                  </View>
                )}
                {vehicleEditable && vehiclePresets.length > 0 ? (
                  <Text style={[styles.presetHint, { color: muted }]}>
                    Preset from your onboarded fleet · editable for Self tips
                  </Text>
                ) : null}
              </View>
              <Field
                label="Remarks (optional)"
                value={remarks}
                onChangeText={setRemarks}
                placeholder="Payment terms, LR ref, etc."
                colors={colors}
                ink={ink}
                multiline
              />
            </View>
          ) : null}

          {syncNote ? (
            <Text style={[styles.syncNote, { color: colors.emerald }]}>
              {syncNote}
            </Text>
          ) : null}
          {error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              borderTopColor: colors.border,
              backgroundColor: cardBg,
            },
          ]}
        >
          {editing ? (
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.emerald }]}
              onPress={() => void handleSave()}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Save memo"
            >
              {saving ? (
                <ActivityIndicator color={Theme.buttonDarkText} />
              ) : (
                <>
                  <FileText size={16} color={Theme.buttonDarkText} strokeWidth={2.4} />
                  <Text style={styles.primaryBtnText}>Save memo</Text>
                </>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.emeraldMuted,
                },
              ]}
              onPress={() => setEditing(true)}
              accessibilityRole="button"
              accessibilityLabel="Edit memo"
            >
              <Pencil size={15} color={colors.emerald} strokeWidth={2.4} />
              <Text style={[styles.secondaryBtnText, { color: colors.emerald }]}>
                Edit
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.waBtn]}
            onPress={() => void handleWhatsApp()}
            disabled={sharing || saving}
            accessibilityRole="button"
            accessibilityLabel="Share memo on WhatsApp"
          >
            {sharing ? (
              <ActivityIndicator color={Theme.buttonDarkText} />
            ) : (
              <>
                <MessageCircle size={16} color={Theme.buttonDarkText} strokeWidth={2.4} />
                <Text style={styles.primaryBtnText}>WhatsApp</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.secondaryBtn,
              { borderColor: colors.border, backgroundColor: colors.surface },
            ]}
            onPress={() => void handleSharePdf()}
            disabled={sharing || saving}
            accessibilityRole="button"
            accessibilityLabel="Share memo PDF"
          >
            <Share2 size={15} color={ink} strokeWidth={2.4} />
            <Text style={[styles.secondaryBtnText, { color: ink }]}>PDF</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  colors,
  ink,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  colors: Props['colors'];
  ink: string;
  multiline?: boolean;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.inputLabel, { color: colors.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Theme.textMuted}
        style={[
          styles.input,
          multiline && styles.inputMulti,
          {
            color: ink,
            borderColor: colors.border,
            backgroundColor: Theme.screenBackground,
          },
        ]}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingBottom: 14,
    gap: 12,
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  headerKicker: {
    ...driverUIBold,
    fontSize: 10,
    letterSpacing: 0.28,
    color: 'rgba(255,255,255,0.72)',
  },
  headerTitle: {
    ...driverUIBold,
    fontSize: 18,
    color: Theme.buttonDarkText,
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingTop: 16,
    gap: 14,
  },
  linkBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  linkBannerText: {
    ...driverBodySecondary,
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 16,
  },
  editTipBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editTipBtnText: {
    ...driverUIBold,
    fontSize: 13,
  },
  dateField: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dateFieldValue: {
    ...driverUIBold,
    fontSize: 15,
    marginTop: 2,
  },
  iosDateWrap: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  iosDateDone: {
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  iosDateDoneText: {
    ...driverUIBold,
    fontSize: 14,
  },
  syncNote: {
    ...driverUISemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
  previewCard: {
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
  },
  invoiceTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 18,
  },
  toName: {
    ...driverUIBold,
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    letterSpacing: -0.2,
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  brandWordmark: {
    ...driverUIBold,
    fontSize: 26,
    letterSpacing: -0.8,
    textAlign: 'right',
    marginBottom: 6,
  },
  issuedBy: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'right',
  },
  metaBlock: {
    marginBottom: 16,
    gap: 3,
  },
  metaLine: {
    ...driverBodySecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  metaStrong: {
    ...driverUIBold,
    fontSize: 12,
  },
  tableHead: {
    flexDirection: 'row',
    borderTopWidth: 2,
    borderBottomWidth: 2,
    paddingVertical: 8,
    gap: 6,
  },
  thDate: {
    ...driverUIBold,
    width: 72,
    fontSize: 11,
  },
  thDesc: {
    ...driverUIBold,
    flex: 1,
    minWidth: 0,
    fontSize: 11,
  },
  thAmt: {
    ...driverUIBold,
    width: 88,
    fontSize: 11,
    textAlign: 'right',
  },
  tableBody: {
    flexDirection: 'row',
    borderBottomWidth: 2,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 6,
  },
  tdDate: {
    ...driverBodySecondary,
    width: 72,
    fontSize: 11,
    lineHeight: 15,
  },
  tdDesc: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  svcLine: {
    ...driverBodySecondary,
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 4,
  },
  fareTitle: {
    ...driverUIBold,
    fontSize: 12,
  },
  fareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    maxWidth: 200,
  },
  fareLabel: {
    ...driverBodySecondary,
    fontSize: 12,
  },
  fareValue: {
    ...driverBodySecondary,
    fontSize: 12,
  },
  remarksInline: {
    ...driverBodySecondary,
    fontSize: 11,
    marginTop: 4,
    lineHeight: 15,
  },
  tdAmt: {
    ...driverBodySecondary,
    width: 88,
    fontSize: 11,
    textAlign: 'right',
  },
  totalsBlock: {
    alignSelf: 'flex-end',
    width: '72%',
    maxWidth: 240,
    marginTop: 14,
    gap: 4,
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  totalsLabel: {
    ...driverBodySecondary,
    fontSize: 12,
  },
  totalsValue: {
    ...driverBodySecondary,
    fontSize: 12,
  },
  totalsGross: {
    ...driverUIBold,
    fontSize: 13,
  },
  invoiceFoot: {
    marginTop: 22,
    alignItems: 'center',
    gap: 3,
  },
  footCat: {
    ...driverUISemiBold,
    fontSize: 11,
    textAlign: 'center',
  },
  footEntity: {
    ...driverBodySecondary,
    fontSize: 11,
    textAlign: 'center',
  },
  formCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  formTitle: {
    ...driverUIBold,
    fontSize: 15,
  },
  formHint: {
    ...driverBodySecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: -4,
  },
  fieldWrap: { gap: 6 },
  inputLabel: {
    ...driverUISemiBold,
    fontSize: 11,
    letterSpacing: 0.1,
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: '100%',
    minHeight: 40,
    justifyContent: 'center',
  },
  presetChipText: {
    ...driverUISemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
  presetHint: {
    ...driverBodySecondary,
    fontSize: 11,
    lineHeight: 14,
  },
  lockedVehicle: {
    justifyContent: 'center',
    gap: 2,
  },
  lockedVehicleText: {
    ...driverUIBold,
    fontSize: 15,
  },
  lockedVehicleHint: {
    ...driverBodySecondary,
    fontSize: 11,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
    minHeight: 44,
  },
  inputMulti: {
    minHeight: 72,
    paddingTop: 12,
  },
  errorText: {
    ...driverBodySecondary,
    fontSize: 13,
    color: Theme.negative,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: Layout.screenPaddingHorizontal,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryBtn: {
    flex: 1.2,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    ...driverUIBold,
    fontSize: 13,
    color: Theme.buttonDarkText,
  },
  waBtn: {
    flex: 1.1,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    backgroundColor: Theme.driverEmerald,
  },
  secondaryBtn: {
    minHeight: 48,
    minWidth: 56,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  secondaryBtnText: {
    ...driverUIBold,
    fontSize: 12,
  },
});
