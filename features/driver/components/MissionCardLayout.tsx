/**
 * Presentation-only mission info block for DriverTripFlowCard's active-trip
 * view. Hero chrome matches JobRequestCard (flush edges, shared sheet pads)
 * so assign → active → complete stay visually aligned.
 */
import { FinanceTxnTypography } from '@/constants/FinanceTxnTypography';
import Theme from '@/constants/Theme';
import { PartyAvatar } from '@/components/PartyAvatar';
import {
  FLOW_EMERALD,
  HERO_SIDE_ICON_SIZE,
  HeroAssignerBlock,
  TRIP_SHEET_BODY_PAD,
  TRIP_SHEET_HERO_PAD,
} from '@/components/driver/DriverTripSheetLayout';
import type { JobCardAssignerPayload } from '@/features/trips/utils/driverAssignerDisplay.util';
import {
  missionPlanRows,
  summarizePlanRows,
  type MissionPlanStop,
} from '@/features/driver/components/missionPlanRows';
import { splitMissionPlaceHero } from '@/features/driver/utils/missionPlaceHero.util';
import {
  AlertTriangle,
  ChevronRight,
  Map,
  Navigation,
  Pencil,
  Route,
  Tag,
  Wallet,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

function isBlankFact(value?: string | null): boolean {
  const t = String(value ?? "").trim();
  return !t || t === "—" || t === "-";
}

function shortPlace(raw: string): string {
  const t = raw.trim();
  if (isBlankFact(t)) return "";
  const parts = t.split(/[·,]/).map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1) return t;
  return parts[parts.length - 1] ?? t;
}

function formatKmFact(km: number | null | undefined): string | null {
  if (km == null || !Number.isFinite(km) || km < 0) return null;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export interface MissionCardLayoutProps {
  title: string;
  earnings: string;
  /** Defaults to EST. EARNINGS; Yield for offline bill-to; PAY N/A when ₹ N/A. */
  earningsLabel?: string;
  /** When set, the earnings / Yield block is tappable (tag or edit billed). */
  onEarningsPress?: (() => void) | null;
  /** Offline Bill to party name when tagged. */
  billToParty?: string | null;
  /** Offline trip still needs a party tag. */
  billToNeedsTag?: boolean;
  /** Opens party → yield amount flow (Bill to / Tag party). */
  onBillToPress?: (() => void) | null;
  assignedBy?: JobCardAssignerPayload | null;
  /** Opens the party sheet from the assigner block when the trip still needs a party. */
  onAssignerPress?: () => void;
  showHeroAssigner: boolean;
  /** Which stop this stage is oriented toward — drives the destination heading. Null once completed. */
  target: 'pickup' | 'drop' | null;
  pickupLabel: string;
  dropLabel: string;
  /** Ordered stops. When set, each drop is its own row instead of one clipped line. */
  planStops?: readonly MissionPlanStop[] | null;
  /** Operational trip code — shown as the small second line under the route. */
  tripIdLabel?: string | null;
  /** Scheduled trip date — small, beside the route. */
  tripDateLabel?: string | null;
  /** Road distance remaining to `target`, in km — for the progress bar fill. Null when unknown. */
  remainingKm?: number | null;
  /** Total planned route distance, in km — for the progress bar fill. Null when unknown. */
  routeTotalKm?: number | null;
  /** Pre-formatted fallback/caption (e.g. "12 km to pickup") for when a numeric fraction isn't available. */
  distanceLabel: string;
  etaLabel: string;
  /** trip.vehicle_display_number — already on the trip row. */
  vehicleNumber?: string | null;
  /** e.g. "At pickup for 12 min" — from computeTripStageMetrics(), only while a dwell is running. */
  dwellLabel?: string | null;
  /** Action-oriented translation of Operational Alerts; null when nothing worth surfacing. */
  guidanceMessage?: string | null;
  /** Opens turn-by-turn navigation to the current target. */
  onNavigate?: (() => void) | null;
  /** Opens the in-app route map (full-page jobs — map on demand). */
  onViewMap?: (() => void) | null;
  /** Opens the order and product details sheet. */
  onViewDetails?: (() => void) | null;
}

export function MissionCardLayout({
  title,
  earnings,
  earningsLabel = "EST. EARNINGS",
  onEarningsPress = null,
  billToParty = null,
  billToNeedsTag = false,
  onBillToPress = null,
  assignedBy = null,
  onAssignerPress,
  showHeroAssigner,
  target,
  pickupLabel,
  dropLabel,
  planStops = null,
  tripIdLabel = null,
  tripDateLabel = null,
  remainingKm = null,
  routeTotalKm = null,
  distanceLabel,
  etaLabel,
  vehicleNumber = null,
  dwellLabel = null,
  guidanceMessage = null,
  onNavigate = null,
  onViewMap = null,
  onViewDetails = null,
}: MissionCardLayoutProps) {
  const showVehicleRow = !!vehicleNumber?.trim();
  const billToName = String(billToParty ?? "").trim();
  const showCommercialStack = !!(onEarningsPress || onBillToPress);
  const assignerPrimary = (
    assignedBy?.linePrimary ||
    assignedBy?.orgName ||
    ""
  ).trim();
  const assignerSecondary = (assignedBy?.lineSecondary || "").trim();
  const needsPartyTag = billToNeedsTag || !billToName;
  const sameShipperAndBillTo =
    !!billToName &&
    !!assignerPrimary &&
    billToName.localeCompare(assignerPrimary, undefined, {
      sensitivity: "accent",
    }) === 0;
  const showShipperCell = Boolean(assignerPrimary) && !sameShipperAndBillTo;
  const billToDisplay = billToName || "Tag party";
  const billToKicker = billToName ? "Bill to" : "Party";
  const billToMeta = needsPartyTag
    ? "Select party · set yield"
    : showShipperCell
      ? "Tap to change"
      : assignerSecondary || "Tap to change";
  const destinationHeading =
    target === "pickup" ? "Pickup" : target === "drop" ? "Deliver to" : null;
  const showPlan = (planStops?.length ?? 0) > 1;
  const planRows = showPlan
    ? summarizePlanRows(missionPlanRows(pickupLabel, dropLabel, planStops))
    : [];
  const focusPlace = target === 'pickup' ? pickupLabel : dropLabel;
  const focusHero = splitMissionPlaceHero(focusPlace);
  const fromHero = splitMissionPlaceHero(pickupLabel);
  const toHero = splitMissionPlaceHero(dropLabel);
  const fromShort = fromHero.city || shortPlace(pickupLabel);
  const toShort = toHero.city || shortPlace(dropLabel);
  const routeLabel = [fromShort || pickupLabel, toShort || dropLabel]
    .map((part) => part.trim())
    .filter((part) => !isBlankFact(part))
    .join(' → ');
  const destinationCity = focusHero.city || (focusHero.address && !/^\d{6}$/.test(focusHero.address) ? focusHero.address : '');
  const destinationAddress =
    focusHero.city && focusHero.address
      ? focusHero.address
      : !focusHero.city && focusHero.address
        ? focusHero.address
        : null;
  const destinationLabel = showPlan
    ? planRows.length > 0
    : destinationCity || destinationAddress || routeLabel || null;
  const tripRef = tripIdLabel?.trim() || null;
  const tripDate = tripDateLabel?.trim() || null;

  const remainingText = formatKmFact(remainingKm);
  const totalText = formatKmFact(routeTotalKm);
  const hasEta = !isBlankFact(etaLabel);
  const hasDistanceCaption = !isBlankFact(distanceLabel);
  const showEtaTag = hasEta;
  const showDistanceTag = Boolean(remainingText || (hasDistanceCaption && distanceLabel !== totalText));

  const progressFraction =
    remainingKm != null && routeTotalKm != null && routeTotalKm > 0
      ? Math.min(1, Math.max(0, 1 - remainingKm / routeTotalKm))
      : null;

  const caption =
    dwellLabel?.trim() ||
    [
      remainingText ? `${remainingText} remaining` : null,
      hasEta ? `ETA ${etaLabel}` : null,
      !remainingText && hasDistanceCaption ? distanceLabel : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <>
      <View style={styles.flowHero}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroEyebrowRow}>
            <Route size={12} color={FLOW_EMERALD} strokeWidth={2.5} />
            <Text style={styles.heroEyebrow} numberOfLines={1}>
              {title.toUpperCase()}
            </Text>
          </View>
          {assignedBy ? (
            <View style={styles.kindPill}>
              <Text style={styles.kindPillText} numberOfLines={1}>
                {assignedBy.kindLabel}
              </Text>
            </View>
          ) : null}
        </View>

        {showEtaTag || showDistanceTag || !showCommercialStack ? (
          <View style={styles.tagRow}>
            {showEtaTag ? (
              <View style={[styles.tag, styles.tagEta]}>
                <Text style={styles.tagEtaText} numberOfLines={1}>
                  ETA {etaLabel}
                </Text>
              </View>
            ) : null}
            {remainingText ? (
              <View style={[styles.tag, styles.tagMuted]}>
                <Text style={styles.tagMutedText} numberOfLines={1}>
                  {remainingText} left
                </Text>
              </View>
            ) : showDistanceTag ? (
              <View style={[styles.tag, styles.tagMuted]}>
                <Text style={styles.tagMutedText} numberOfLines={1}>
                  {distanceLabel}
                </Text>
              </View>
            ) : null}
            {!showCommercialStack ? (
              <View style={[styles.tag, styles.tagWarn]}>
                <Text style={styles.tagWarnText} numberOfLines={1}>
                  {earnings}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {showCommercialStack ? (
          <View style={styles.commercialCard}>
            {onBillToPress ? (
              <Pressable
                onPress={onBillToPress}
                accessibilityRole="button"
                accessibilityLabel={
                  billToName
                    ? `Bill to ${billToDisplay}. ${
                        showShipperCell
                          ? `Shipper ${assignerPrimary}. `
                          : ""
                      }Tap to change`
                    : assignerPrimary
                      ? `Assigned by ${assignerPrimary}. Tap to tag party and set yield`
                      : "Tag party and set yield"
                }
                style={styles.commercialPartyCell}
              >
                <View
                  style={[
                    styles.commercialGlyph,
                    needsPartyTag && styles.commercialGlyphWarn,
                  ]}
                >
                  <Tag
                    size={15}
                    color={needsPartyTag ? Theme.accentBrown : FLOW_EMERALD}
                    strokeWidth={2.4}
                  />
                </View>
                <View style={styles.commercialPartyCopy}>
                  <Text
                    style={[
                      styles.commercialKicker,
                      needsPartyTag && styles.commercialKickerWarn,
                    ]}
                    numberOfLines={1}
                  >
                    {billToKicker}
                  </Text>
                  <Text
                    style={[
                      styles.commercialParty,
                      needsPartyTag && styles.commercialPartyWarn,
                    ]}
                    numberOfLines={1}
                  >
                    {billToDisplay}
                  </Text>
                  <Text style={styles.commercialMeta} numberOfLines={1}>
                    {billToMeta}
                  </Text>
                </View>
                <ChevronRight
                  size={14}
                  color={needsPartyTag ? Theme.accentBrown : Theme.textMuted}
                  strokeWidth={2.4}
                />
              </Pressable>
            ) : null}

            {onBillToPress && showShipperCell ? (
              <View style={styles.commercialColDivider} />
            ) : null}

            {showShipperCell ? (
              <View
                style={styles.commercialPartyCell}
                accessibilityRole="text"
                accessibilityLabel={`Shipper ${assignerPrimary}`}
              >
                <PartyAvatar
                  name={assignerPrimary || assignedBy?.orgName || "Shipper"}
                  initialsColorSeed={
                    assignedBy?.orgId ||
                    assignedBy?.orgAvatarSeed ||
                    assignerPrimary
                  }
                  organizationImageUrl={assignedBy?.orgLogoUrl}
                  organizationAvatarSeed={assignedBy?.orgAvatarSeed}
                  avatarUrl={assignedBy?.orgAvatarUrl}
                  entityType="client"
                  size={32}
                  shape="rounded"
                />
                <View style={styles.commercialPartyCopy}>
                  <Text style={styles.commercialShipperKicker} numberOfLines={1}>
                    Shipper
                  </Text>
                  <Text style={styles.commercialParty} numberOfLines={1}>
                    {assignerPrimary}
                  </Text>
                  <Text style={styles.commercialMeta} numberOfLines={1}>
                    {assignedBy?.kindLabel || assignerSecondary || "Assigned by"}
                  </Text>
                </View>
              </View>
            ) : null}

            {onBillToPress || showShipperCell ? (
              onEarningsPress || earnings ? (
                <View style={styles.commercialColDivider} />
              ) : null
            ) : null}

            {onEarningsPress ? (
              <Pressable
                onPress={onEarningsPress}
                accessibilityRole="button"
                accessibilityLabel={`${earningsLabel} ${earnings}. Tap to update`}
                style={styles.commercialYield}
              >
                <View style={styles.commercialValueRow}>
                  <Text style={styles.commercialValue} numberOfLines={1}>
                    {earnings}
                  </Text>
                  <Pencil size={11} color={FLOW_EMERALD} strokeWidth={2.6} />
                </View>
                <Text style={styles.commercialLabel} numberOfLines={1}>
                  {earningsLabel}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.commercialYield}>
                <Text style={styles.commercialValue} numberOfLines={1}>
                  {earnings}
                </Text>
                <Text style={styles.commercialLabel} numberOfLines={1}>
                  {earningsLabel}
                </Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.heroMainRow}>
            <View
              style={[
                styles.heroEarningsBlock,
                !showHeroAssigner && styles.heroEarningsBlockFull,
              ]}
            >
              <View style={styles.heroIconWrap}>
                <Wallet size={16} color={FLOW_EMERALD} strokeWidth={2.2} />
              </View>
              <View style={styles.heroTextBlock}>
                <Text style={styles.heroAmount} numberOfLines={1}>
                  {earnings}
                </Text>
                <Text style={styles.heroAmountLabel}>{earningsLabel}</Text>
              </View>
            </View>
            {showHeroAssigner && assignedBy ? (
              <>
                <View style={styles.heroColDivider} />
                {onAssignerPress ? (
                  <Pressable
                    onPress={onAssignerPress}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Tag the party"
                    style={{ flex: 1 }}
                  >
                    <HeroAssignerBlock assigner={assignedBy} />
                  </Pressable>
                ) : (
                  <HeroAssignerBlock assigner={assignedBy} />
                )}
              </>
            ) : null}
          </View>
        )}
      </View>

      <View style={styles.contentWrap}>
        {destinationLabel ? (
          <View style={styles.destinationBlock}>
            <View style={styles.destinationTextCol}>
              {showPlan ? (
                <>
                  <View style={styles.planMetaRow}>
                    <Text
                      style={[
                        styles.destinationHeading,
                        styles.planMetaLabel,
                        { color: Theme.textMuted, marginTop: 0 },
                      ]}
                      numberOfLines={1}
                    >
                      {tripRef ?? destinationHeading ?? 'TRIP PLAN'}
                    </Text>
                    {tripDate ? (
                      <Text
                        style={[styles.routeDate, { color: Theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {tripDate}
                      </Text>
                    ) : null}
                    {onViewDetails ? (
                      <Pressable
                        onPress={onViewDetails}
                        accessibilityRole="button"
                        accessibilityLabel="View delivery details"
                        hitSlop={8}
                        style={styles.detailsChip}
                      >
                        <Text style={styles.detailsChipText}>View details</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.planList} accessibilityRole="summary">
                    {planRows.map((row, index) => {
                      const drop = row.kind === 'drop';
                      const last = index === planRows.length - 1;
                      return (
                        <View key={row.key} style={styles.planRow}>
                          <View style={styles.planRail}>
                            <View
                              style={[
                                styles.planDot,
                                {
                                  backgroundColor: drop ? Theme.driverGold : FLOW_EMERALD,
                                  borderColor: row.isCurrent
                                    ? drop
                                      ? Theme.driverGold
                                      : FLOW_EMERALD
                                    : 'transparent',
                                },
                              ]}
                            />
                            {last ? null : (
                              <View style={[styles.planLine, { backgroundColor: Theme.border }]} />
                            )}
                          </View>
                          <View style={styles.planCopy}>
                            <Text
                              style={[
                                styles.planCaption,
                                { color: drop ? Theme.driverGold : FLOW_EMERALD },
                              ]}
                              numberOfLines={1}
                            >
                              {row.caption}
                            </Text>
                            <Text
                              style={[styles.planPlace, { color: Theme.textPrimaryDark }]}
                              numberOfLines={2}
                            >
                              {row.place}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  {destinationHeading ? (
                    <Text style={styles.destinationHeading} numberOfLines={1}>
                      {destinationHeading}
                    </Text>
                  ) : null}
                  {destinationCity ? (
                    <Text
                      style={[styles.destinationLabel, { color: Theme.textPrimaryDark }]}
                      numberOfLines={2}
                    >
                      {destinationCity}
                    </Text>
                  ) : null}
                  {destinationAddress ? (
                    <Text
                      style={[styles.destinationAddress, { color: Theme.textMuted }]}
                      numberOfLines={2}
                    >
                      {destinationAddress}
                    </Text>
                  ) : null}
                  {!destinationCity && !destinationAddress && typeof destinationLabel === 'string' ? (
                    <Text
                      style={[styles.destinationLabel, { color: Theme.textPrimaryDark }]}
                      numberOfLines={2}
                    >
                      {destinationLabel}
                    </Text>
                  ) : null}
                  {!isBlankFact(routeLabel) && routeLabel !== destinationCity && routeLabel !== destinationLabel ? (
                    <Text style={styles.routeLine} numberOfLines={2}>
                      {routeLabel}
                    </Text>
                  ) : !isBlankFact(pickupLabel) && target === 'drop' ? (
                    <Text style={styles.routeLine} numberOfLines={2}>
                      From {fromShort || pickupLabel}
                    </Text>
                  ) : null}
                  <View style={styles.routeMetaRow}>
                    {tripRef ? (
                      <Text style={styles.tripRef} numberOfLines={1}>
                        {tripRef}
                      </Text>
                    ) : (
                      <View style={styles.routeMetaSpacer} />
                    )}
                    {tripDate ? (
                      <Text style={styles.routeDate} numberOfLines={1}>
                        {tripDate}
                      </Text>
                    ) : null}
                  </View>
                </>
              )}
            </View>

            {onNavigate || onViewMap ? (
              <View style={styles.routeActionRow}>
                {onViewMap ? (
                  <Pressable
                    onPress={onViewMap}
                    style={({ pressed }) => [
                      styles.navigateChip,
                      styles.mapChip,
                      pressed && { opacity: 0.88 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="View route on map"
                    hitSlop={8}
                  >
                    <Map size={12} color={FLOW_EMERALD} strokeWidth={2.4} />
                    <Text style={styles.navigateChipText}>Map</Text>
                  </Pressable>
                ) : null}
                {onNavigate ? (
                  <Pressable
                    onPress={onNavigate}
                    style={({ pressed }) => [
                      styles.navigateChip,
                      pressed && { opacity: 0.88 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Open navigation"
                    hitSlop={8}
                  >
                    <Navigation size={12} color={FLOW_EMERALD} strokeWidth={2.4} />
                    <Text style={styles.navigateChipText}>Navigate</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {progressFraction != null ? (
              <View style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${progressFraction * 100}%`,
                      backgroundColor: FLOW_EMERALD,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.progressBarDot,
                    {
                      left: `${progressFraction * 100}%`,
                      borderColor: FLOW_EMERALD,
                    },
                  ]}
                />
              </View>
            ) : null}

            {caption ? (
              <Text
                style={[styles.destinationCaption, { color: Theme.textMuted }]}
                numberOfLines={1}
              >
                {caption}
              </Text>
            ) : null}
          </View>
        ) : null}

        {(() => {
          const facts = [
            remainingText ? { key: "left", label: "Left", value: remainingText } : null,
            totalText ? { key: "trip", label: "Trip", value: totalText } : null,
            hasEta ? { key: "eta", label: "ETA", value: etaLabel } : null,
            showVehicleRow
              ? { key: "vehicle", label: "Vehicle", value: String(vehicleNumber).trim() }
              : null,
          ].filter(
            (row): row is { key: string; label: string; value: string } => row != null,
          );
          if (facts.length === 0) return null;
          return (
            <View style={styles.factsRow}>
              {facts.map((fact, idx) => (
                <View
                  key={fact.key}
                  style={[styles.factCell, idx > 0 && styles.factCellBorder]}
                >
                  <Text style={styles.factLabel} numberOfLines={1}>
                    {fact.label}
                  </Text>
                  <Text style={styles.factValue} numberOfLines={1}>
                    {fact.value}
                  </Text>
                </View>
              ))}
            </View>
          );
        })()}

        {guidanceMessage ? (
          <View
            style={[styles.guidanceBanner, { backgroundColor: Theme.accentBrown }]}
          >
            <AlertTriangle size={12} color={Theme.buttonDarkText} strokeWidth={2.2} />
            <Text
              style={[styles.guidanceText, { color: Theme.buttonDarkText }]}
              numberOfLines={2}
            >
              {guidanceMessage}
            </Text>
          </View>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  // Restored: 249ace5ea removed these while the JSX still uses them.
  heroEarningsBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  heroEarningsBlockFull: {
    flex: 1,
  },
  heroIconWrap: {
    width: HERO_SIDE_ICON_SIZE,
    height: HERO_SIDE_ICON_SIZE,
    borderRadius: 10,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mapChip: {
    backgroundColor: Theme.driverEmeraldMuted,
    borderColor: Theme.driverEmeraldBorderSoft,
  },
  navigateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
    flexShrink: 0,
    minHeight: 36,
  },
  /** Flush to sheet edges — Haulr white sheet aligned with JobRequestCard. */
  flowHero: {
    paddingTop: 12,
    paddingHorizontal: TRIP_SHEET_HERO_PAD.horizontal,
    paddingBottom: 10,
    gap: 8,
    backgroundColor: Theme.surface,
  },
  contentWrap: {
    paddingHorizontal: TRIP_SHEET_BODY_PAD.horizontal,
    paddingTop: 8,
    gap: 8,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.85,
    color: FLOW_EMERALD,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  kindPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Theme.driverEmeraldMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
    flexShrink: 0,
    maxWidth: 140,
  },
  kindPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: FLOW_EMERALD,
    textTransform: 'uppercase',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    maxWidth: '100%',
  },
  tagEta: {
    backgroundColor: FLOW_EMERALD,
  },
  tagEtaText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.1,
  },
  tagMuted: {
    backgroundColor: Theme.driverJobTagMuted,
  },
  tagMutedText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.driverJobTagMutedText,
  },
  tagWarn: {
    backgroundColor: Theme.driverJobTagWarn,
  },
  tagWarnText: {
    fontSize: 12,
    fontWeight: '800',
    color: Theme.driverJobTagWarnText,
  },
  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: Theme.driverJobNoteBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverJobCardBorder,
  },
  commercialCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minWidth: 0,
    minHeight: 56,
    borderRadius: 14,
    backgroundColor: Theme.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    overflow: 'hidden',
  },
  commercialYield: {
    minWidth: 96,
    maxWidth: 120,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: Theme.driverEmeraldMuted,
  },
  commercialColDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    backgroundColor: Theme.borderLight,
    flexShrink: 0,
  },
  commercialPartyCell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  commercialGlyph: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Theme.driverEmeraldMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.driverEmeraldBorderSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  commercialGlyphWarn: {
    backgroundColor: Theme.accentBrownMuted,
    borderColor: Theme.accentBrownBorder,
  },
  commercialPartyCopy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 1,
  },
  commercialKicker: {
    ...FinanceTxnTypography.fieldLabel,
    color: FLOW_EMERALD,
  },
  commercialShipperKicker: {
    ...FinanceTxnTypography.fieldLabel,
    color: Theme.textSecondary,
  },
  commercialKickerWarn: {
    color: Theme.accentBrown,
  },
  commercialMeta: {
    ...FinanceTxnTypography.dateLine,
    textTransform: 'none',
    letterSpacing: 0.2,
    marginTop: 1,
  },
  commercialValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 0,
  },
  commercialValue: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    fontStyle: 'italic',
    color: Theme.textPrimaryDark,
    letterSpacing: -0.2,
    lineHeight: 18,
    textAlign: 'center',
  },
  commercialParty: {
    ...FinanceTxnTypography.partyTitle,
    textTransform: 'none',
  },
  commercialPartyWarn: {
    color: Theme.accentBrown,
  },
  commercialLabel: {
    ...FinanceTxnTypography.fieldLabel,
    color: FLOW_EMERALD,
    textAlign: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  heroTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  heroAmount: {
    fontSize: 17,
    fontWeight: '900',
    color: Theme.textPrimaryDark,
    letterSpacing: -0.25,
    lineHeight: 20,
  },
  heroAmountLabel: {
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: FLOW_EMERALD,
    textTransform: 'uppercase',
  },
  heroColDivider: {
    width: StyleSheet.hairlineWidth,
    height: HERO_SIDE_ICON_SIZE,
    backgroundColor: Theme.driverJobCardBorder,
    alignSelf: 'center',
    flexShrink: 0,
  },
  destinationBlock: {
    gap: 8,
  },
  destinationTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  routeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minWidth: 0,
  },
  routeMetaSpacer: {
    flex: 1,
  },
  routeActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  planMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minWidth: 0,
    marginBottom: 8,
  },
  planMetaLabel: {
    flex: 1,
    minWidth: 0,
  },
  detailsChip: {
    flexShrink: 0,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FLOW_EMERALD,
  },
  detailsChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: Theme.textOnPrimary,
  },
  planList: {
    gap: 0,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    minWidth: 0,
  },
  planRail: {
    width: 14,
    alignItems: 'center',
  },
  planDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 3,
    borderWidth: 2,
    flexShrink: 0,
  },
  planLine: {
    width: 2,
    flex: 1,
    minHeight: 14,
    marginTop: 2,
    borderRadius: 1,
  },
  planCopy: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 6,
    justifyContent: 'center',
  },
  planCaption: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  planPlace: {
    marginTop: 1,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.15,
    lineHeight: 16,
  },
  destinationHeading: {
    marginTop: 5,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
    flexShrink: 1,
    minWidth: 0,
  },
  destinationLabel: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 18,
    fontWeight: '600',
    fontStyle: 'italic',
    letterSpacing: -0.3,
    lineHeight: 22,
  },
  destinationAddress: {
    ...FinanceTxnTypography.dateLine,
    textTransform: 'none',
    letterSpacing: 0.15,
    marginTop: 2,
    lineHeight: 16,
  },
  routeLine: {
    ...FinanceTxnTypography.dateLine,
    textTransform: 'none',
    letterSpacing: 0.15,
  },
  tripRef: {
    ...FinanceTxnTypography.tripId,
  },
  routeDate: {
    ...FinanceTxnTypography.dateLine,
    flexShrink: 0,
  },
  factsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surfaceLight,
    overflow: 'hidden',
  },
  factCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 2,
  },
  factCellBorder: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: Theme.borderLight,
  },
  factLabel: {
    ...FinanceTxnTypography.fieldLabel,
  },
  factValue: {
    fontSize: 13,
    fontWeight: '600',
    fontStyle: 'italic',
    color: Theme.textPrimaryDark,
    letterSpacing: -0.15,
  },
  navigateChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: FLOW_EMERALD,
    letterSpacing: 0.1,
  },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.border,
    marginTop: 2,
  },
  progressBarFill: {
    height: 4,
    borderRadius: 2,
  },
  progressBarDot: {
    position: 'absolute',
    top: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 3,
    marginLeft: -6,
  },
  destinationCaption: {
    marginTop: 0,
    fontSize: 12,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  metaSubValue: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 0,
  },
  guidanceBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    minWidth: 0,
  },
  guidanceText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
});
