/**
 * Full-screen detail page: back button, title, scrollable body. Safe area applied.
 * Aligns with pulse-unified-base detail panels (client, supplier, trip, driver, vehicle).
 */
import type { ReactNode } from 'react';
import { Platform, View, Text, TouchableOpacity, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import Layout from '@/constants/Layout';
import Theme from '@/constants/Theme';

interface DetailPageLayoutProps {
  title: string;
  onBack: () => void;
  children: ReactNode;
  /** Optional line below the title (e.g. driver rating). */
  titleSubline?: ReactNode;
  /** Optional floating action button (e.g. Add Transaction) shown bottom-right. */
  fab?: ReactNode;
  /** Optional right-side header action (e.g. profile icon). */
  rightAction?: ReactNode;
  /** Sits between back and title (e.g. party avatar). */
  titleLeading?: ReactNode;
  /** Default centered. Left matches client-style party headers. */
  titleAlign?: 'center' | 'left';
  /** Pull-to-refresh. */
  onRefresh?: () => void | Promise<void>;
  refreshing?: boolean;
  /** Fixed bottom dock (primary action). Stays above the home indicator. */
  footer?: ReactNode;
  /** Tighter page padding for compact phone forms. */
  compact?: boolean;
}

export function DetailPageLayout({ title, onBack, children, titleSubline, fab, rightAction, titleLeading, onRefresh, refreshing = false, titleAlign = 'center', footer, compact = false }: DetailPageLayoutProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, !footer && { paddingBottom: insets.bottom }]}>
      <View
        style={[
          styles.header,
          compact && styles.headerCompact,
          {
            paddingTop: insets.top + (compact ? Layout.driverHeaderTopOffset : Layout.headerPaddingBelowInset),
            backgroundColor: Theme.screenBackground,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.backBtn, compact && styles.backBtnCompact]}
          onPress={onBack}
          accessibilityLabel="Back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          activeOpacity={0.7}
        >
          <FontAwesome name="arrow-left" size={compact ? 16 : 18} color={Theme.textPrimaryDark} />
        </TouchableOpacity>
        <View
          style={[
            styles.identityCluster,
            titleAlign === 'left' && styles.identityClusterLeft,
          ]}
        >
          {titleLeading ? <View style={styles.titleLeading}>{titleLeading}</View> : null}
          <View style={[styles.titleWrap, titleAlign === 'left' && styles.titleWrapLeft]}>
            <Text style={[styles.title, titleAlign === 'left' && styles.titleLeft]} numberOfLines={1}>{title}</Text>
            {titleSubline != null ? (
              <View style={[styles.titleSubline, titleAlign === 'left' && styles.titleSublineLeft]}>
                {titleSubline}
              </View>
            ) : null}
          </View>
        </View>
        {rightAction != null ? (
          rightAction
        ) : titleAlign === 'center' ? (
          <View style={[styles.backBtn, compact && styles.backBtnCompact]} />
        ) : null}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          compact && styles.scrollContentCompact,
          {
            paddingBottom: footer ? 12 : (compact ? 16 : 32) + insets.bottom,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Theme.primary}
            />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={[
            styles.footerDock,
            compact && styles.footerDockCompact,
            { paddingBottom: Math.max(insets.bottom, 10) + 8 },
          ]}
        >
          {footer}
        </View>
      ) : null}
      {fab}
    </View>
  );
}

/** Section block for detail content (label + content). */
export function DetailSection({
  title: sectionTitle,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{sectionTitle}</Text>
      {children}
    </View>
  );
}

/** Row for key-value pair. */
export function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (value == null || value === '') return null;
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.screenBackground,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: Theme.borderLight,
    zIndex: 10,
    elevation: 2,
  },
  headerCompact: {
    paddingHorizontal: Layout.driverHeaderHorizontalPadding,
    paddingBottom: Layout.driverHeaderBottomPadding,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  backBtnCompact: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  identityCluster: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityClusterLeft: {
    justifyContent: 'flex-start',
    gap: 10,
  },
  titleLeading: {
    flexShrink: 0,
  },
  titleWrap: {
    flex: 1,
    marginHorizontal: 8,
    minWidth: 0,
    justifyContent: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.textPrimaryDark,
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0,
    ...Platform.select({
      web: { whiteSpace: 'pre-wrap' as const },
      default: {},
    }),
  },
  titleWrapLeft: {
    alignItems: 'flex-start',
    marginLeft: 0,
    marginRight: 0,
  },
  titleLeft: {
    textAlign: 'left',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  titleSubline: {
    marginTop: 2,
    alignItems: 'center',
  },
  titleSublineLeft: {
    alignItems: 'flex-start',
    alignSelf: 'stretch',
  },
  scroll: { flex: 1, minHeight: 0 },
  scrollContent: { padding: 16 },
  scrollContentCompact: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 24,
    maxWidth: 430,
    width: "100%",
    alignSelf: "center",
    gap: 0,
  },
  footerDock: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  footerDockCompact: {
    paddingHorizontal: 12,
    maxWidth: 430,
    width: "100%",
    alignSelf: "center",
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Theme.textMutedDemo,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  row: {
    marginBottom: 10,
  },
  rowLabel: {
    fontSize: 10,
    color: Theme.textMutedDemo,
    marginBottom: 2,
    textTransform: 'uppercase',
  },
  rowValue: {
    fontSize: 15,
    color: Theme.textPrimary,
  },
});
