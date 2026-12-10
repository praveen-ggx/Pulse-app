/**
 * Shared compact layout tokens for client / supplier / vehicle / org profile hubs on mobile.
 */
import Layout from '@/constants/Layout';
import Theme from '@/constants/Theme';
import { METRONIC } from '@/features/network/components/desktop/networkDesktopHub.styles';
import { partyPageChrome } from '@/features/party/components/partyProfilePageChrome';
import { StyleSheet } from 'react-native';

const GUTTER = Layout.screenPaddingHorizontal;

export const profileHubLayoutStyles = StyleSheet.create({
  hubRootCompact: {
    backgroundColor: METRONIC.bodyBg,
  },

  pageChrome: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: METRONIC.border,
    backgroundColor: Theme.cardWhite,
  },
  chromeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  chromeBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingRight: 2,
    minHeight: Layout.minTouchTargetSize,
    justifyContent: 'center',
  },
  chromeBackText: {
    fontSize: 13,
    fontWeight: '600',
    color: METRONIC.text,
  },
  chromeTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  chromeTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: METRONIC.text,
    letterSpacing: -0.2,
    lineHeight: 18,
  },
  chromeSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: METRONIC.muted,
    lineHeight: 14,
  },
  chromePillsScroll: {
    marginHorizontal: -GUTTER,
  },
  chromePillsContent: {
    paddingHorizontal: GUTTER,
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  /** Meta chips + Invites CTA share one row. */
  chromeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chromePillsScrollInline: {
    flex: 1,
    marginLeft: -GUTTER,
  },
  chromePillsContentInline: {
    paddingLeft: GUTTER,
    paddingRight: 4,
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chromeInviteBtn: {
    ...partyPageChrome.ghostBtn,
    height: Theme.actionBtnHeightRow,
    minHeight: Theme.actionBtnHeightRow,
    paddingHorizontal: 10,
    backgroundColor: Theme.buttonDark,
    borderColor: Theme.buttonDark,
    flexShrink: 0,
  },
  chromeInviteBtnActive: {
    backgroundColor: Theme.primary,
  },
  chromeInviteBtnText: {
    ...partyPageChrome.ghostBtnText,
    color: Theme.buttonDarkText,
    includeFontPadding: false,
  },
  /** Badges + trailing chrome actions on one row */
  chromeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  chromeBadgeGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  /** Trailing icon in chrome badge row (chat, etc.) */
  chromeInlineAction: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: METRONIC.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.cardWhite,
    flexShrink: 0,
  },
  chromeInlineActionActive: {
    borderColor: Theme.primary,
    backgroundColor: '#F5F3FF',
  },
  /** @deprecated use chromeBadgeRow + chromeInlineAction */
  chromeActionsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    width: '100%',
  },
  chromePill: {
    ...partyPageChrome.pill,
  },
  chromePillWarn: {
    backgroundColor: '#FFF8DD',
    borderColor: '#F6C000',
  },
  chromePillText: {
    ...partyPageChrome.pillText,
    color: Theme.textMutedDemo,
  },
  chromePillTextWarn: {
    color: '#B8860B',
  },

  tabBarCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: 0,
    paddingTop: 0,
    minHeight: undefined,
    gap: 0,
    backgroundColor: Theme.cardWhite,
  },
  tabScrollCompact: {
    flexGrow: 0,
    flexShrink: 0,
    borderBottomWidth: 1,
    borderBottomColor: METRONIC.border,
  },
  tabScrollContentCompact: {
    paddingHorizontal: GUTTER,
    gap: 2,
    paddingVertical: 0,
    alignItems: 'flex-end',
  },
  tabBtnCompact: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: 'center',
    marginBottom: 0,
    borderBottomWidth: 2,
  },
  tabTextCompact: {
    fontSize: 12,
    fontWeight: '600',
  },
  tabActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: GUTTER,
    paddingVertical: 8,
    backgroundColor: Theme.cardWhite,
    borderBottomWidth: 1,
    borderBottomColor: METRONIC.border,
  },
  tabActionPrimary: {
    flex: 1,
    ...partyPageChrome.ghostBtn,
    height: Theme.actionBtnHeightRow,
    minHeight: Theme.actionBtnHeightRow,
    backgroundColor: Theme.buttonDark,
    borderColor: Theme.buttonDark,
  },
  tabActionPrimaryText: {
    ...partyPageChrome.ghostBtnText,
    color: Theme.buttonDarkText,
    includeFontPadding: false,
  },
  tabActionIcon: {
    width: Theme.actionBtnHeightRow,
    height: Theme.actionBtnHeightRow,
    borderRadius: Theme.actionBtnRadius,
    borderWidth: 1,
    borderColor: METRONIC.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.cardWhite,
  },
  tabActionIconActive: {
    borderColor: Theme.primary,
    backgroundColor: '#F5F3FF',
  },

  metricsWrapCompact: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: METRONIC.bodyBg,
  },
  statsBarCompact: {
    width: '100%',
    alignSelf: 'stretch',
    borderRadius: 10,
  },
  statsBarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
  },
  statCellGrid: {
    width: '50%',
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: '50%',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderRightColor: METRONIC.border,
    borderBottomColor: METRONIC.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statCellGridTopRight: {
    borderRightWidth: 0,
  },
  statCellGridBottomLeft: {
    borderBottomWidth: 0,
  },
  statCellGridBottomRight: {
    borderRightWidth: 0,
    borderBottomWidth: 0,
  },
  statValueCompact: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 17,
    color: METRONIC.text,
  },
  statLabelCompact: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.4,
    lineHeight: 11,
    textAlign: 'center',
    color: METRONIC.muted,
    textTransform: 'uppercase',
  },

  panelCompact: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    backgroundColor: METRONIC.bodyBg,
    borderBottomWidth: 0,
  },
  detailsBodyCompact: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    backgroundColor: METRONIC.bodyBg,
    borderBottomWidth: 0,
  },
  salesBodyCompact: {
    paddingHorizontal: GUTTER,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    backgroundColor: METRONIC.bodyBg,
    borderBottomWidth: 0,
  },
  salesScopeBarCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: GUTTER,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 0,
    borderBottomWidth: 1,
    borderBottomColor: METRONIC.border,
    backgroundColor: Theme.cardWhite,
  },
  salesSplitColumn: {
    flexDirection: 'column-reverse',
    gap: 8,
    width: '100%',
    alignSelf: 'stretch',
    flexWrap: 'nowrap',
  },
  salesKpiRowCompact: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
  },
  salesKpiCardCompact: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 136,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  salesWidgetStackCompact: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    width: '100%',
  },
  salesPerfViewBarCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
    marginBottom: 4,
  },
  salesPerfViewToggleCompact: {
    width: '100%',
    flexShrink: 1,
    gap: 8,
  },
  salesPerfViewTabCompact: {
    flex: 1,
    minHeight: Layout.minTouchTargetSize,
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  salesTableToolbarCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
  },
  salesTableSearchCompact: {
    maxWidth: '100%',
    minWidth: 0,
    width: '100%',
    minHeight: Layout.minTouchTargetSize,
    paddingVertical: 10,
  },
  salesTableTitleRowCompact: {
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  salesPaginationCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  splitColumn: {
    flexDirection: 'column',
    gap: 8,
    width: '100%',
    alignSelf: 'stretch',
    flexWrap: 'nowrap',
  },
  sidebarFull: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    flexShrink: 1,
    gap: 8,
  },
  mainColFull: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    flex: 1,
    gap: 8,
  },
  headquarterStack: {
    flexDirection: 'column',
    width: '100%',
    gap: 8,
    marginTop: 4,
  },
  contactListFull: {
    minWidth: 0,
    width: '100%',
    flex: undefined,
    paddingTop: 0,
    gap: 7,
  },
  mapFrameFull: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    height: 128,
    minHeight: 128,
    flex: undefined,
  },

  kvRowStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    paddingVertical: 8,
    width: '100%',
  },
  kvLabelStacked: {
    ...partyPageChrome.label,
    lineHeight: 10,
  },
  kvValueStacked: {
    ...partyPageChrome.value,
    textAlign: 'left',
    width: '100%',
    lineHeight: 16,
  },

  snapshotGridCompact: {
    flexDirection: 'column',
    gap: 8,
  },
  snapshotCellFull: {
    minWidth: 0,
    width: '100%',
  },

  formGridCompact: {
    flexDirection: 'column',
    gap: 8,
  },
  fieldGroupFull: {
    minWidth: 0,
    width: '100%',
    flexGrow: 1,
  },

  tableScroll: {
    marginHorizontal: -GUTTER,
  },
  tableScrollInner: {
    paddingHorizontal: GUTTER,
    minWidth: '100%',
  },
  tableMinWidth: {
    minWidth: 640,
  },

  scrollContentCompact: {
    paddingBottom: 24,
    backgroundColor: METRONIC.bodyBg,
  },

  cardCompact: {
    ...partyPageChrome.card,
    padding: 10,
    gap: 6,
    width: '100%',
    alignSelf: 'stretch',
  },
  cardTitleCompact: {
    ...partyPageChrome.sectionTitle,
    marginBottom: 0,
    lineHeight: 12,
  },
  aboutBodyCompact: {
    ...partyPageChrome.hint,
    lineHeight: 13,
  },
  sectionHeadingCompact: {
    fontSize: 11,
    marginTop: 0,
    lineHeight: 15,
  },
  sectionHeadingSpacedCompact: {
    marginTop: 6,
  },
  networkLinkTextCompact: {
    fontSize: 11,
    lineHeight: 15,
  },
  tagPillTextCompact: {
    fontSize: 9,
    lineHeight: 12,
  },
  locationCardCompact: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    flexBasis: 'auto',
    flexGrow: 0,
    flexShrink: 0,
  },
  locationsGridCompact: {
    flexDirection: 'column',
    gap: 8,
    width: '100%',
  },
  activityCardCompact: {
    padding: 10,
    gap: 8,
    borderRadius: 10,
    width: '100%',
    alignSelf: 'stretch',
  },
  salesCardPadCompact: {
    padding: 10,
  },
  sectionToolbarCompact: {
    gap: 8,
    marginBottom: 2,
    flexWrap: 'wrap',
  },
  sectionTitleCompact: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontStyle: "normal",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  sectionSubCompact: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
    fontStyle: "normal",
  },
  profileSplitColumn: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    width: '100%',
    gap: 10,
  },
  profileColFull: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
  },
  profileOfficeContactFull: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    paddingLeft: 0,
    paddingTop: 4,
    justifyContent: 'flex-start',
  },
  profileLogoNameStack: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
    width: '100%',
  },
  profileAboutProductsStack: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
    width: '100%',
    gap: 12,
  },
});
