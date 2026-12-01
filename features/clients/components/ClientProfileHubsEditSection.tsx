import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import type { ClientWarehouseExtended } from "@/features/clients/types/clientManagement.types";
import {
  createWarehouse,
  deleteWarehouse,
  updateWarehouse,
} from "@/features/clients/services/clientWarehouses.service";
import { LocationSearchField } from "@/features/trips/components/add-trip/LocationSearchField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { formatCityStateLabel } from "@/lib/placeCityState.util";
import { coordsOrUnset } from "@/lib/maps/placeSearch.util";
import { formatMobileNumber } from "@/lib/format";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { MapPin } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

type HubDraft = {
  name: string;
  mapPlaceLabel: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  local_gstin: string;
  contact_name: string;
  contact_phone: string;
};

const emptyDraft = (): HubDraft => ({
  name: "",
  mapPlaceLabel: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  latitude: null,
  longitude: null,
  local_gstin: "",
  contact_name: "",
  contact_phone: "",
});

function formatHubAddress(wh: ClientWarehouseExtended): string {
  return compactHubPlace(wh).listLine;
}

function compactHubPlace(wh: ClientWarehouseExtended) {
  const city = (wh.city ?? "").trim();
  const state = (wh.state ?? "").trim();
  const pin = (wh.pincode ?? "").trim();
  const address = (wh.address ?? "").trim();
  const cityState = [city, state].filter(Boolean).join(", ");
  const addrNorm = address.replace(/\s+/g, " ").toLowerCase();
  const repeatsPlace =
    !!address &&
    !!city &&
    addrNorm.includes(city.toLowerCase()) &&
    (!state || addrNorm.includes(state.toLowerCase()));
  const street = repeatsPlace ? null : address || null;
  const placeLine = cityState || street || "Location not set";
  const listLine =
    [street && !repeatsPlace ? street : null, cityState, pin].filter(Boolean).join(", ") ||
    "—";
  return {
    placeLine,
    street,
    pin,
    mapped: wh.latitude != null && wh.longitude != null,
    listLine,
  };
}

type Props = {
  warehouses: ClientWarehouseExtended[];
  organizationId: string;
  clientId: string;
  onChanged: () => void;
};

export function ClientProfileHubsEditSection({
  warehouses: initialWarehouses,
  organizationId,
  clientId,
  onChanged,
}: Props) {
  const [warehouses, setWarehouses] = useState(initialWarehouses);
  const [addingHub, setAddingHub] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<HubDraft>(emptyDraft());
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  const { width } = useWindowDimensions();
  const isPhone = width < 900;
  const cardColumns =
    width >= 1400 ? 4 : width >= 1024 ? 3 : width >= 720 ? 2 : 1;
  const hubsListScroll = width < 720;

  useEffect(() => {
    setWarehouses(initialWarehouses);
  }, [initialWarehouses]);

  const resetDraft = () => {
    setDraft(emptyDraft());
    setAddingHub(false);
    setEditingId(null);
  };

  const startAdd = () => {
    setDraft(emptyDraft());
    setAddingHub(true);
    setEditingId(null);
  };

  const startEdit = (wh: ClientWarehouseExtended) => {
    setEditingId(wh.id);
    const addressLine = wh.address ?? "";
    setDraft({
      name: wh.name,
      mapPlaceLabel: addressLine || [wh.city, wh.state].filter(Boolean).join(", "),
      address: addressLine,
      city: wh.city ?? "",
      state: wh.state ?? "",
      pincode: wh.pincode ?? "",
      latitude: wh.latitude ?? null,
      longitude: wh.longitude ?? null,
      local_gstin: wh.local_gstin ?? "",
      contact_name: wh.contact_name ?? "",
      contact_phone: wh.contact_phone ?? "",
    });
    setAddingHub(false);
  };

  const handleSave = async () => {
    if (!draft.name.trim()) {
      Alert.alert("Validation", "Hub name is required.");
      return;
    }
    if (draft.latitude == null || draft.longitude == null) {
      Alert.alert(
        "Validation",
        "Pick a place from map search so the hub gets map coordinates.",
      );
      return;
    }
    // City / state / pincode are editable, so name the field that's actually
    // blank instead of sending the user back to the map for all three.
    const missing = [
      !draft.city.trim() ? "city" : null,
      !draft.state.trim() ? "state" : null,
      !draft.pincode.trim() ? "pincode" : null,
    ].filter(Boolean);
    if (missing.length > 0) {
      Alert.alert("Validation", `Please fill ${missing.join(", ")}.`);
      return;
    }
    if (!/^\d{6}$/.test(draft.pincode.trim())) {
      Alert.alert("Validation", "Pincode must be 6 digits.");
      return;
    }
    setSaving(true);
    const payload = {
      name: draft.name.trim(),
      address: draft.address.trim() || draft.mapPlaceLabel.trim() || null,
      city: draft.city.trim() || null,
      state: draft.state.trim() || null,
      pincode: draft.pincode.trim() || null,
      latitude: draft.latitude,
      longitude: draft.longitude,
      local_gstin: draft.local_gstin.trim() || null,
      contact_name: draft.contact_name.trim() || null,
      contact_phone: draft.contact_phone.trim() || null,
    };

    if (editingId) {
      const { error } = await updateWarehouse(editingId, payload);
      if (error) {
        Alert.alert("Error", error.message);
      } else {
        resetDraft();
        onChanged();
      }
    } else {
      const { error } = await createWarehouse(organizationId, clientId, payload);
      if (error) {
        Alert.alert("Error", error.message);
      } else {
        resetDraft();
        onChanged();
      }
    }
    setSaving(false);
  };

  const handleDelete = async (id: string, name: string) => {
    Alert.alert("Delete hub", `Remove "${name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setDeletingId(id);
          const { error } = await deleteWarehouse(id);
          if (error) Alert.alert("Error", error.message);
          else onChanged();
          setDeletingId(null);
        },
      },
    ]);
  };

  const showForm = addingHub || editingId != null;

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.sectionTitle}>Operations Hubs</Text>
          <Text style={styles.sectionHint}>
            {warehouses.length} pickup & distribution node
            {warehouses.length === 1 ? "" : "s"}
          </Text>
        </View>
        {showForm ? (
          <TouchableOpacity
            style={styles.backCta}
            onPress={resetDraft}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Back to hubs list"
          >
            <FontAwesome name="chevron-left" size={12} color={Theme.textMutedDemo} />
            <Text style={styles.backCtaText}>Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerActions}>
            {!isPhone ? (
              <View style={styles.viewToggle}>
                <TouchableOpacity
                  style={[styles.viewToggleBtn, viewMode === "cards" && styles.viewToggleBtnOn]}
                  onPress={() => setViewMode("cards")}
                  accessibilityRole="button"
                  accessibilityLabel="Card view"
                >
                  <FontAwesome
                    name="th-large"
                    size={12}
                    color={viewMode === "cards" ? Theme.buttonPrimaryText : Theme.textRouteCard}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.viewToggleBtn, viewMode === "list" && styles.viewToggleBtnOn]}
                  onPress={() => setViewMode("list")}
                  accessibilityRole="button"
                  accessibilityLabel="List view"
                >
                  <FontAwesome
                    name="list"
                    size={12}
                    color={viewMode === "list" ? Theme.buttonPrimaryText : Theme.textRouteCard}
                  />
                </TouchableOpacity>
              </View>
            ) : null}
            <TouchableOpacity style={styles.registerCta} onPress={startAdd} activeOpacity={0.85}>
              <FontAwesome name="plus" size={10} color={Theme.textPrimaryDark} />
              <Text style={styles.registerCtaText}>Register hub</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {warehouses.length === 0 && !showForm ? (
        <Text style={styles.emptyMuted}>No hubs yet. Tap Register Hub to add one.</Text>
      ) : null}

      {!showForm && warehouses.length > 0 ? (
        isPhone || viewMode === "cards" ? (
          <View style={styles.cardGrid}>
            {(() => {
              const cols = isPhone ? 1 : cardColumns;
              const rows: ClientWarehouseExtended[][] = [];
              for (let i = 0; i < warehouses.length; i += cols) {
                rows.push(warehouses.slice(i, i + cols));
              }
              return rows.map((row) => (
                <View key={row[0]?.id} style={styles.cardRow}>
                  {row.map((wh) => (
                    <HubDossierCard
                      key={wh.id}
                      warehouse={wh}
                      busy={deletingId === wh.id}
                      onEdit={() => startEdit(wh)}
                      onDelete={() => void handleDelete(wh.id, wh.name)}
                    />
                  ))}
                </View>
              ));
            })()}
          </View>
        ) : (
          <View style={styles.listWrap}>
            {(() => {
              const listRows = warehouses.map((wh, index) => (
                <View
                  key={wh.id}
                  style={[styles.listRow, index === warehouses.length - 1 && styles.listRowLast]}
                >
                  <View style={styles.hubIcon}>
                    <FontAwesome name="archive" size={12} color={Theme.textMutedDemo} />
                  </View>
                  <View style={styles.listName}>
                    <Text style={styles.hubName} numberOfLines={1}>
                      {wh.name}
                    </Text>
                    <Text style={styles.gstLine} numberOfLines={1}>
                      GST {(wh.local_gstin ?? "").trim() || "—"}
                    </Text>
                  </View>
                  <Text style={[styles.hubAddr, styles.listAddr]} numberOfLines={1}>
                    {formatHubAddress(wh)}
                  </Text>
                  <Text style={[styles.hubContact, styles.listPerson]} numberOfLines={1}>
                    {(wh.contact_name ?? "").trim() || "—"}
                  </Text>
                  <Text style={[styles.hubPhone, styles.listPhone]} numberOfLines={1}>
                    {(wh.contact_phone ?? "").trim() || "—"}
                  </Text>
                  <HubActions
                    busy={deletingId === wh.id}
                    onEdit={() => startEdit(wh)}
                    onDelete={() => void handleDelete(wh.id, wh.name)}
                  />
                </View>
              ));
              if (!hubsListScroll) return listRows;
              return (
                <ScrollView
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator
                  style={styles.listScroll}
                  contentContainerStyle={styles.listScrollContent}
                >
                  <View style={styles.listInnerNarrow}>{listRows}</View>
                </ScrollView>
              );
            })()}
          </View>
        )
      ) : null}

      {showForm ? (
        <View style={styles.formCard}>
          <View style={styles.formTitleRow}>
            <TouchableOpacity
              style={styles.formBackBtn}
              onPress={resetDraft}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <FontAwesome name="chevron-left" size={14} color={Theme.textPrimaryDark} />
            </TouchableOpacity>
            <Text style={styles.formTitle}>{editingId ? "Edit Hub" : "New Hub"}</Text>
          </View>
          <Field
            label="Hub Name *"
            value={draft.name}
            onChangeText={(v) => setDraft((d) => ({ ...d, name: v }))}
            placeholder="e.g. Chennai Warehouse"
          />
          <View style={styles.mapFieldWrap}>
            <LocationSearchField
              label="Pick from map *"
              placeholder="Search area, landmark, or address"
              value={draft.mapPlaceLabel}
              onChangeText={(text) =>
                setDraft((d) => ({
                  ...d,
                  mapPlaceLabel: text,
                  ...(text.trim()
                    ? {}
                    : { latitude: null, longitude: null }),
                }))
              }
              onSelectPlace={(displayName, coords) => {
                const label = formatCityStateLabel({
                  city: coords.city,
                  state: coords.state,
                  displayName,
                });
                setDraft((d) => ({
                  ...d,
                  mapPlaceLabel: label,
                  address: label || d.address.trim(),
                  // Always take city / state / pincode from the place API (overwrite stale draft).
                  city: coords.city?.trim() || "",
                  state: coords.state?.trim() || "",
                  pincode: coords.pincode?.trim() || "",
                  latitude: coordsOrUnset(coords).lat,
                  longitude: coordsOrUnset(coords).lon,
                }));
              }}
              leadingIcon={<MapPin size={14} color={Theme.aggregatePillText} strokeWidth={2} />}
              compact
              labelStyle={styles.mapFieldLabel}
              inputStyle={styles.mapFieldInput}
            />
            {draft.latitude != null && draft.longitude != null ? (
              <Text style={styles.mapCoordsHint}>
                Location pinned · {draft.latitude.toFixed(4)}, {draft.longitude.toFixed(4)}
              </Text>
            ) : (
              <Text style={styles.mapCoordsHint}>
                Same place search used on trip route pickup / drop
              </Text>
            )}
          </View>
          <Field
            label="Address"
            value={draft.address}
            onChangeText={(v) => setDraft((d) => ({ ...d, address: v }))}
            placeholder="Street address"
          />
          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
              <Field
                label="City"
                value={draft.city}
                onChangeText={(v) => setDraft((d) => ({ ...d, city: v }))}
                placeholder="From map"
              />
            </View>
            <View style={styles.fieldHalf}>
              <Field
                label="State"
                value={draft.state}
                onChangeText={(v) => setDraft((d) => ({ ...d, state: v }))}
                placeholder="From map"
              />
            </View>
          </View>
          <Field
            label="Pincode"
            value={draft.pincode}
            onChangeText={(v) =>
              setDraft((d) => ({ ...d, pincode: v.replace(/\D/g, "").slice(0, 6) }))
            }
            placeholder="From map"
            keyboardType="number-pad"
          />
          <Text style={styles.mapCoordsHint}>
            City, state, and pincode fill automatically from the place you pick
          </Text>
          <Field
            label="Local GSTIN"
            value={draft.local_gstin}
            onChangeText={(v) =>
              setDraft((d) => ({
                ...d,
                local_gstin: v.replace(/\s/g, "").toUpperCase().slice(0, 15),
              }))
            }
            placeholder="GST number for this hub"
            autoCapitalize="characters"
          />
          <Field
            label="Contact Person"
            value={draft.contact_name}
            onChangeText={(v) => setDraft((d) => ({ ...d, contact_name: v }))}
            placeholder="Name"
          />
          <Field
            label="Contact Phone"
            value={draft.contact_phone}
            onChangeText={(v) =>
              setDraft((d) => ({ ...d, contact_phone: formatMobileNumber(v) }))
            }
            placeholder="+91 XXXXX XXXXX"
            keyboardType="phone-pad"
          />
          <View style={styles.formActions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={resetDraft} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={() => void handleSave()}
              disabled={saving}
              activeOpacity={0.85}
            >
              {saving ? (
                <LoadingIndicator color={Theme.textOnPrimary} size="small" />
              ) : (
                <Text style={styles.saveBtnText}>{editingId ? "Update Hub" : "Save Hub"}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function HubDossierCard({
  warehouse: wh,
  busy,
  onEdit,
  onDelete,
}: {
  warehouse: ClientWarehouseExtended;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const gst = (wh.local_gstin ?? "").trim();
  const contact = (wh.contact_name ?? "").trim();
  const phone = (wh.contact_phone ?? "").trim();
  const place = compactHubPlace(wh);
  return (
    <View style={styles.cardInner}>
      <View style={styles.dossierHero}>
        <View style={styles.dossierHeroIcon}>
          <FontAwesome name="archive" size={14} color={Theme.textPrimaryDark} />
        </View>
        <View style={styles.dossierHeroCopy}>
          <Text style={styles.dossierKicker}>
            {place.mapped ? "Pinned hub" : "Operations hub"}
          </Text>
          <Text style={styles.dossierName} numberOfLines={2}>
            {wh.name}
          </Text>
        </View>
        <HubActions busy={busy} onEdit={onEdit} onDelete={onDelete} />
      </View>
      <View style={styles.dossierGrid}>
        <View style={styles.dossierFact}>
          <Text style={styles.dossierLabel}>GSTIN</Text>
          <Text style={styles.dossierValue} numberOfLines={2}>
            {gst || "—"}
          </Text>
        </View>
        <View style={styles.dossierFact}>
          <Text style={styles.dossierLabel}>PIN</Text>
          <Text style={styles.dossierValue} numberOfLines={1}>
            {place.pin || "—"}
          </Text>
        </View>
        <View style={[styles.dossierFact, styles.dossierFactWide]}>
          <Text style={styles.dossierLabel}>Location</Text>
          <Text style={styles.dossierValue} numberOfLines={2}>
            {place.placeLine}
          </Text>
          {place.street ? (
            <Text style={styles.dossierHint} numberOfLines={2}>
              {place.street}
            </Text>
          ) : null}
        </View>
        <View style={styles.dossierFact}>
          <Text style={styles.dossierLabel}>Contact</Text>
          <Text style={styles.dossierValue} numberOfLines={1}>
            {contact || "—"}
          </Text>
        </View>
        <View style={[styles.dossierFact, styles.dossierFactLast]}>
          <Text style={styles.dossierLabel}>Phone</Text>
          <Text style={styles.dossierValue} numberOfLines={1}>
            {phone ? formatMobileNumber(phone) : "—"}
          </Text>
        </View>
      </View>
    </View>
  );
}

function HubActions({
  busy,
  onEdit,
  onDelete,
}: {
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.actionRow}>
      <TouchableOpacity onPress={onEdit} style={styles.iconBtnEdit} accessibilityLabel="Edit hub">
        <FontAwesome name="pencil" size={12} color={Theme.textMutedDemo} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onDelete}
        style={styles.iconBtnDelete}
        disabled={busy}
        accessibilityLabel="Delete hub"
      >
        {busy ? (
          <LoadingIndicator size="small" color={Theme.destructive} />
        ) : (
          <FontAwesome name="trash-o" size={13} color={Theme.destructive} />
        )}
      </TouchableOpacity>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "decimal-pad" | "phone-pad" | "number-pad";
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Theme.textSection}
        style={styles.fieldInput}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: "100%", alignSelf: "stretch" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
    flexWrap: "wrap",
  },
  sectionTitle: partyPageChrome.sectionTitle,
  sectionHint: { ...partyPageChrome.hint, marginTop: 3 },
  registerCta: partyPageChrome.ghostBtn,
  registerCtaText: partyPageChrome.ghostBtnText,
  backCta: partyPageChrome.ghostBtn,
  backCtaText: partyPageChrome.ghostBtnText,
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  viewToggle: {
    flexDirection: "row",
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surfaceForm,
    padding: 2,
    gap: 2,
  },
  viewToggleBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  viewToggleBtnOn: {
    backgroundColor: Theme.textPrimaryDark,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.textPrimaryDark,
  },
  emptyMuted: { ...partyPageChrome.empty, marginBottom: 8 },
  cardGrid: { width: "100%", gap: 10 },
  cardRow: { width: "100%", flexDirection: "row", alignItems: "stretch", gap: 10 },
  cardInner: {
    flex: 1,
    minWidth: 0,
    ...partyPageChrome.card,
    overflow: "hidden",
  },
  hubBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: Theme.surfaceForm,
  },
  hubTitleBlock: { flex: 1, minWidth: 0, gap: 6 },
  hubIcon: partyPageChrome.iconWrap,
  hubName: partyPageChrome.name,
  hubBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  gstChip: {
    alignSelf: "flex-start",
    ...partyPageChrome.pill,
  },
  gstChipText: partyPageChrome.pillText,
  mappedChip: {
    ...partyPageChrome.pill,
    backgroundColor: Theme.surfaceForm,
  },
  mappedChipText: partyPageChrome.pillText,
  gstLine: { marginTop: 1, fontSize: 10, fontWeight: "600", color: Theme.textRouteCard },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtnEdit: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  iconBtnDelete: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  dossierHero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  dossierHeroIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Theme.surfaceForm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  dossierHeroCopy: { flex: 1, minWidth: 0 },
  dossierKicker: partyPageChrome.label,
  dossierName: {
    fontSize: 16,
    fontWeight: "700",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
    letterSpacing: -0.3,
    lineHeight: 20,
    marginTop: 1,
  },
  dossierGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dossierFact: {
    width: "50%",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Theme.borderLight,
  },
  dossierFactWide: {
    width: "100%",
    borderRightWidth: 0,
  },
  dossierFactLast: {
    borderBottomWidth: 0,
  },
  dossierLabel: partyPageChrome.label,
  dossierValue: partyPageChrome.value,
  dossierHint: { ...partyPageChrome.hint, marginTop: 2 },
  hubAddr: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimary,
    lineHeight: 17,
  },
  placeStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  placePin: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  placeCopy: { flex: 1, minWidth: 0, gap: 2 },
  placeLine: partyPageChrome.value,
  streetLine: partyPageChrome.hint,
  pinChip: {
    alignItems: "flex-end",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 11,
    backgroundColor: Theme.screenBackground,
  },
  pinChipLabel: partyPageChrome.label,
  pinChipValue: partyPageChrome.value,
  contactChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
    margin: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: Theme.surfaceForm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  contactAvatar: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: Theme.brandBlueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  contactAvatarText: {
    fontSize: 10,
    fontWeight: "800",
    color: Theme.textPrimaryDark,
  },
  hubContact: { flex: 1, minWidth: 0, ...partyPageChrome.value },
  phoneChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "48%",
  },
  hubPhone: { flexShrink: 1, fontSize: 12, fontWeight: "700", color: Theme.textMuted, letterSpacing: 0.2 },
  listWrap: {
    width: "100%",
    borderWidth: 1,
    borderColor: Theme.borderLight,
    borderRadius: 12,
    backgroundColor: Theme.cardWhite,
    overflow: "hidden",
  },
  listScroll: { width: "100%" },
  listScrollContent: { flexGrow: 1 },
  listInnerNarrow: { minWidth: 640, width: "100%" },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  listRowLast: { borderBottomWidth: 0 },
  listName: { width: 148, flexShrink: 0 },
  listAddr: { flex: 1, minWidth: 160 },
  listPerson: { width: 110, flexShrink: 0, flexGrow: 0, flex: 0 },
  listPhone: { width: 108, flexShrink: 0 },
  formCard: {
    marginTop: 4,
    padding: 14,
    ...partyPageChrome.card,
    width: "100%",
  },
  formTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  formBackBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.borderInput,
  },
  formTitle: { ...partyPageChrome.sectionTitle, flex: 1 },
  mapFieldWrap: {
    marginBottom: 12,
    width: "100%",
  },
  mapFieldLabel: { ...partyPageChrome.label, marginLeft: 4, marginBottom: 6 },
  mapFieldInput: {
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.borderInput,
    fontSize: 14,
    fontWeight: "700",
    color: Theme.textPrimaryDark,
  },
  mapCoordsHint: {
    marginTop: 6,
    marginLeft: 4,
    fontSize: 10,
    fontWeight: "600",
    color: Theme.textMuted,
  },
  fieldGroup: { marginBottom: 10, width: "100%" },
  fieldLabel: { ...partyPageChrome.label, marginBottom: 4 },
  fieldInput: {
    backgroundColor: Theme.cardWhite,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    borderWidth: 1,
    borderColor: Theme.borderInput,
    borderRadius: 6,
    width: "100%",
  },
  fieldRow: { flexDirection: "row", gap: 10 },
  fieldHalf: { flex: 1, minWidth: 0 },
  formActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  cancelBtn: {
    ...partyPageChrome.ghostBtn,
    paddingHorizontal: 14,
    minHeight: 28,
  },
  cancelBtnText: partyPageChrome.ghostBtnText,
  saveBtn: {
    flex: 1,
    ...partyPageChrome.ghostBtn,
    minHeight: 28,
    backgroundColor: Theme.textPrimaryDark,
    borderColor: Theme.textPrimaryDark,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { ...partyPageChrome.ghostBtnText, color: Theme.textOnPrimary },
});
