/**
 * Centralized query key factory for TanStack Query.
 * Single source of truth for cache keys; supports invalidation by scope.
 * See docs/PAGINATION_AND_CACHE_ANALYSIS.md.
 */
export const queryKeys = {
  all: ["q"] as const,

  trips: {
    all: (orgId: string) => ["q", "trips", orgId] as const,
    finite: (orgId: string) => ["q", "trips", orgId, "finite"] as const,
    /** All visible trips for totals. The finite list stays the newest 400. */
    complete: (orgId: string) => ["q", "trips", orgId, "complete"] as const,
    /**
     * Compliance queue catalog: newest 400 plus older unsettled Compliance trips.
     * Kept off the `trips.all` prefix. Invalidating the hub list must not rerun
     * this full-organisation read.
     */
    compliance: (orgId: string) => ["q", "tripCompliance", "catalog", "v1", orgId] as const,
    partyCounts: (orgId: string) =>
      ["q", "trips", orgId, "party-counts"] as const,
    /** Exact owned-trip totals — not the newest-400 catalog length. */
    orgCounts: (orgId: string) => ["q", "trips", orgId, "org-counts"] as const,
    hubCounts: (orgId: string) => ["q", "trips", orgId, "hub-counts"] as const,
    indentIdsWithTrip: (orgId: string) =>
      ["q", "trips", orgId, "indent-ids-with-trip"] as const,
    partyCount: (orgId: string, kind: "client" | "supplier", partyId: string) =>
      ["q", "trips", orgId, "party-count", kind, partyId] as const,
    infinite: (orgId: string, pageSize: number) =>
      ["q", "trips", orgId, "infinite", pageSize] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "trips", orgId, opts] as const)
        : (["q", "trips", orgId] as const),
    detail: (tripId: string) => ["q", "trips", "detail", tripId] as const,
    verification: (tripId: string) =>
      ["q", "trips", "verification", tripId] as const,
    verificationPhotos: (tripId: string) =>
      ["q", "trips", "verification", tripId, "photos"] as const,
    fuelEntries: (tripId: string) =>
      ["q", "trips", "operations", tripId, "fuel"] as const,
    tollEntries: (tripId: string) =>
      ["q", "trips", "operations", tripId, "toll"] as const,
    otherEntries: (tripId: string) =>
      ["q", "trips", "operations", tripId, "other"] as const,
    operationsSummary: (tripId: string) =>
      ["q", "trips", "operations", tripId, "summary"] as const,
    operationsTimeline: (tripId: string) =>
      ["q", "trips", "operations", tripId, "timeline"] as const,
    vehicleOperationsLedger: (orgId: string, vehicleId: string) =>
      ["q", "trips", "operations", "vehicle", orgId, vehicleId, "ledger"] as const,
    vehicleOperationsLedgerEntries: (orgId: string, vehicleId: string, stateKey: string) =>
      ["q", "trips", "operations", "vehicle", orgId, vehicleId, "ledger-entries", stateKey] as const,
    workflow: (tripId: string) => ["q", "trips", "workflow", tripId] as const,
    timeline: (tripId: string) => ["q", "trips", "timeline", tripId] as const,
    stopExecution: (tripId: string) =>
      ["q", "trips", "stop-execution", tripId] as const,
    routeExtraStops: (parent: "indent" | "trip", idsKey: string) =>
      ["q", "trips", "route-extra-stops", parent, idsKey] as const,
    driverPresence: (tripId: string) => ["q", "trips", "driver-presence", tripId] as const,
    checkpointDistance: (tripId: string) => ["q", "trips", "checkpoint-distance", tripId] as const,
    byDriver: (driverId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "trips", "driver", driverId, opts] as const)
        : (["q", "trips", "driver", driverId] as const),
    byDriverIds: (
      driverIds: string[],
      opts?: { limit?: number; offset?: number },
    ) => ["q", "trips", "driverIds", driverIds.join(","), opts ?? {}] as const,
    whereOrgIsClient: (orgId: string) =>
      ["q", "trips", "orgIsClient", orgId] as const,
    whereOrgIsSupplier: (orgId: string) =>
      ["q", "trips", "orgIsSupplier", orgId] as const,
    shipperNamesForSupplier: (orgId: string) =>
      ["q", "trips", "shipperNames", orgId] as const,
    /** Prefix: `invalidateQueries` with this refetches every assignment-audit batch. */
    assignmentAuditRoot: ["q", "trips", "assignment-audit"] as const,
    assignmentAudit: (tripIdsKey: string) =>
      ["q", "trips", "assignment-audit", tripIdsKey] as const,
    /** Phase 3a: single-RPC bundle for trip detail hydration. */
    bundle: (tripId: string) => ["q", "trips", "bundle", tripId] as const,
    assignmentPaint: (tripId: string) =>
      ["q", "trips", "assignment-paint", tripId] as const,
    /** Hard-copy POD receipt for one trip (trips.pod_* + workflow event). */
    hardCopyPod: (tripId: string) => ["q", "trips", "hard-copy-pod", tripId] as const,
    /** Server Ground Ops document lock for the signed-in user (ground_ops_trip_document_lock_reason). */
    groundOpsDocumentLock: (tripId: string) =>
      ["q", "trips", "ground-ops-document-lock", tripId] as const,
    /** Hub list: last ping time / offline for in-transit trips. */
    hubInTransitPings: (orgId: string, tripIdsKey: string) =>
      ["q", "trips", "hub", orgId, "in-transit-pings", tripIdsKey] as const,
    /** Hub list: vault LR numbers, keyed by lowercased trip id. */
    hubLrLabels: (orgId: string, tripIdsKey: string) =>
      ["q", "trips", "hub", orgId, "lr-labels", tripIdsKey] as const,
    /** Hub server search: older trips beyond the newest 400. Not persisted. */
    hubSearch: (orgId: string, needle: string) =>
      ["q", "trips", orgId, "hub-search", needle.toLowerCase()] as const,
    /** Hub date pill: trips in that calendar range, not only the newest 400. */
    hubDateRange: (orgId: string, from: string, to: string) =>
      ["q", "trips", orgId, "hub-date", from, to] as const,
    /** LR / e-way numbers for a trip set (`tripIdsHashKey`). Not persisted. */
    hubDocNumbers: (orgId: string, tripIdsKey: string) =>
      ["q", "trips", "search-doc-numbers", orgId, tripIdsKey] as const,
    /** Driver phone per trip for a trip set (`tripIdsHashKey`). Not persisted. */
    hubDriverPhones: (orgId: string, tripIdsKey: string) =>
      ["q", "trips", "search-driver-phones", orgId, tripIdsKey] as const,
    /** Trip Ops export: stage times for a trip set (`tripIdsHashKey`). Not persisted. */
    opsExportStatusTimes: (orgId: string, tripIdsKey: string) =>
      ["q", "trips", "ops-export-status-times", orgId, tripIdsKey] as const,
  },

  transactions: {
    all: (orgId: string) => ["q", "transactions", orgId] as const,
    finite: (orgId: string) => ["q", "transactions", orgId, "finite"] as const,
    totals: (orgId: string) => ["q", "transactions", orgId, "totals"] as const,
    infinite: (orgId: string, pageSize: number) =>
      ["q", "transactions", orgId, "infinite", pageSize] as const,
    list: (
      orgId: string,
      opts?: { limit?: number; offset?: number; partyName?: string },
    ) =>
      opts
        ? (["q", "transactions", orgId, opts] as const)
        : (["q", "transactions", orgId] as const),
    byContact: (orgId: string, contactId: string) =>
      ["q", "transactions", orgId, "contact", contactId] as const,
    byDriver: (orgId: string, driverId: string) =>
      ["q", "transactions", orgId, "driver", driverId] as const,
    byId: (orgId: string, transactionId: string) =>
      ["q", "transactions", orgId, "row", transactionId] as const,
  },

  clients: {
    all: (orgId: string) => ["q", "clients", orgId] as const,
    finite: (orgId: string) => ["q", "clients", orgId, "finite"] as const,
    infinite: (orgId: string, pageSize: number) =>
      ["q", "clients", orgId, "infinite", pageSize] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "clients", orgId, opts] as const)
        : (["q", "clients", orgId] as const),
    detail: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId] as const,
    invoicePodPolicy: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId, "invoice-pod-policy"] as const,
    managementBundle: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId, "management-bundle"] as const,
    pageBootstrap: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId, "page-bootstrap"] as const,
    warehouses: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId, "warehouses"] as const,
    laneRates: (orgId: string, clientId: string, search = "") =>
      ["q", "clients", orgId, clientId, "lane-rates", search] as const,
    linkedOrgLocations: (orgId: string, clientId: string) =>
      ["q", "clients", orgId, clientId, "linked-org-locations"] as const,
  },

  suppliers: {
    all: (orgId: string) => ["q", "suppliers", orgId] as const,
    finite: (orgId: string) => ["q", "suppliers", orgId, "finite"] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "suppliers", orgId, opts] as const)
        : (["q", "suppliers", orgId] as const),
    detail: (orgId: string, supplierId: string) =>
      ["q", "suppliers", orgId, supplierId] as const,
    managementBundle: (orgId: string, supplierId: string) =>
      ["q", "suppliers", orgId, supplierId, "management-bundle"] as const,
    pageBootstrap: (orgId: string, supplierId: string) =>
      ["q", "suppliers", orgId, supplierId, "page-bootstrap"] as const,
    /** Live organization_relations + suppliers.linked_organization_id — not the CRM cache. */
    connectedOrgIds: (orgId: string) =>
      ["q", "suppliers", orgId, "connected-org-ids"] as const,
  },

  drivers: {
    all: (orgId: string) => ["q", "drivers", orgId] as const,
    finite: (orgId: string) => ["q", "drivers", orgId, "finite"] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "drivers", orgId, opts] as const)
        : (["q", "drivers", orgId] as const),
    detail: (orgId: string, driverId: string) =>
      ["q", "drivers", orgId, driverId] as const,
  },

  financeAggregation: {
    driver: (orgId: string) => ["q", "finance-aggregation", "driver", orgId] as const,
    supplier: (orgId: string, applyAdjustments: boolean) =>
      ["q", "finance-aggregation", "supplier", orgId, applyAdjustments] as const,
    customer: (orgId: string, applyAdjustments: boolean) =>
      ["q", "finance-aggregation", "customer", orgId, applyAdjustments] as const,
    dco: (orgId: string) => ["q", "finance-aggregation", "dco", orgId] as const,
  },

  vehicles: {
    all: (orgId: string) => ["q", "vehicles", orgId] as const,
    finite: (orgId: string) => ["q", "vehicles", orgId, "finite"] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "vehicles", orgId, opts] as const)
        : (["q", "vehicles", orgId] as const),
    detail: (orgId: string, vehicleId: string) =>
      ["q", "vehicles", orgId, vehicleId] as const,
  },

  indents: {
    all: (orgId: string) => ["q", "indents", orgId] as const,
    finite: (orgId: string) => ["q", "indents", orgId, "finite"] as const,
    /** Cancelled/expired indents with no trip — not the capped finite list. */
    failed: (orgId: string) => ["q", "indents", orgId, "failed"] as const,
    /** Trips hub live / needs-trip indent workload (IST day + hub date range in the key). */
    workloadCounts: (orgId: string, today: string, range = "now") =>
      ["q", "indents", orgId, "workload", "counts", today, range] as const,
    workloadList: (orgId: string, today: string, range = "now") =>
      ["q", "indents", orgId, "workload", "list", today, range] as const,
    infinite: (orgId: string, pageSize: number) =>
      ["q", "indents", orgId, "infinite", pageSize] as const,
    list: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "indents", orgId, opts] as const)
        : (["q", "indents", orgId] as const),
    market: (orgId: string) => ["q", "indents", orgId, "market"] as const,
    visible: (orgId: string, indentId: string) =>
      ["q", "indents", orgId, "visible", indentId] as const,
    /** Shared indent_code for shipper + awarded supplier (allocation header). */
    viewerReference: (orgId: string, indentId: string) =>
      ["q", "indents", orgId, "viewer-reference", indentId] as const,
    /** Orgs already upstream in a load's custody chain (loop guard). */
    chainAncestors: (indentId: string) =>
      ["q", "indents", "chain-ancestors", indentId] as const,
    /** Finance aggregation: pending/quoted/awarded indents (pre-trip amount visibility). */
    forFinance: (orgId: string) => ["q", "indents", orgId, "finance"] as const,
    /** Finance aggregation: accepted direct quotes for indents owned by this org. */
    acceptedQuotes: (orgId: string) =>
      ["q", "indents", orgId, "acceptedQuotes"] as const,
    /** Commerce execution-plan stop cities for Give Load cards. */
    planRoutes: (orgId: string, planIdsKey: string) =>
      ["q", "indents", orgId, "plan-routes", planIdsKey] as const,
    planClients: (orgId: string, planIdsKey: string) =>
      ["q", "indents", orgId, "plan-clients-v2", planIdsKey] as const,
  },

  connectionRequests: {
    received: (orgId: string) =>
      ["q", "connection-requests", "received", orgId] as const,
    sent: (orgId: string) =>
      ["q", "connection-requests", "sent", orgId] as const,
  },

  driverInvites: {
    sent: (orgId: string) => ["q", "driver-invites", "sent", orgId] as const,
    /** Driver app: invites received by authenticated user (RPC get_driver_invites_received). */
    received: (userId: string) =>
      ["q", "driver-invites", "received", userId] as const,
  },

  tracking: {
    /** Dispatcher trip detail: presence seed + checkpoint trail for one trip/driver pair. */
    tripLiveSeed: (tripId: string, driverId: string) =>
      ["q", "tracking", "trip-live-seed", tripId, driverId] as const,
    /** Completed trip map: driven path (GPS history + checkpoints), read once. */
    completedTripPath: (tripId: string) =>
      ["q", "tracking", "completed-trip-path", tripId] as const,
  },

  /** Driver app home dashboard (linked drivers + pending OTP trips). */
  driverApp: {
    root: (userId: string) => ["q", "driver-app", userId] as const,
    /** A7.3 — DCO availability truth (is_driver_available RPC), the sole
     * gate for whether the DCO Available surface renders instead of the
     * legacy dispatcher Home. */
    availability: (userId: string) =>
      ["q", "driver-app", userId, "availability"] as const,
    linkedDrivers: (userId: string) =>
      ["q", "driver-app", userId, "linked-drivers"] as const,
    pendingOtpTrips: (userId: string) =>
      ["q", "driver-app", userId, "pending-otp-trips"] as const,
    /** Home dashboard "at a glance" summary — today's earnings, pending
     * rewards, trips, recommendations. Keyed by the driver row ids it
     * aggregates over (stable, sorted, joined) so it re-fetches when the
     * linked-driver set changes. */
    dailySummary: (driverIdsKey: string) =>
      ["q", "driver-app", "daily-summary", driverIdsKey] as const,
    /** DCO (driver-cum-owner / independent owner-operator) admin-approval
     * status — unrelated to the "DCO Available" A7.3 surface above; named
     * dcoOwnerOperator here specifically to avoid confusion with that. */
    dcoOwnerOperator: (userId: string) =>
      ["q", "driver-app", userId, "dco-owner-operator"] as const,
    /** Driver-level KYC submission (driver_kyc_submissions) — gates DCO request/approval. */
    driverKycSubmission: (userId: string) =>
      ["q", "driver-app", userId, "driver-kyc-submission"] as const,
    /** Signed-in driver's own KYC documents + requirement list (DCO screen). */
    driverKycDocuments: (userId: string) =>
      ["q", "driver-app", userId, "driver-kyc-documents"] as const,
    /** Server-resolved Driver vs DCO operating mode (get_my_driver_operating_mode). */
    driverOperatingMode: (userId: string) =>
      ["q", "driver-app", userId, "driver-operating-mode"] as const,
    dcoSelfReceivables: (userId: string) =>
      ["q", "driver-app", userId, "dco-self-receivables"] as const,
    /** Personal owner vehicles (Phase 1b). */
    ownerVehicles: (userId: string) =>
      ["q", "driver-app", userId, "owner-vehicles"] as const,
    ownerVehicle: (userId: string, vehicleId: string) =>
      ["q", "driver-app", userId, "owner-vehicles", vehicleId] as const,
    /** Open marketplace loads for a DCO (owner-operator). */
    fleetOwnerOpenLoads: (userId: string) =>
      ["q", "driver-app", userId, "fleet-owner-open-loads"] as const,
    /** Server manifest of one DCO Marketplace pool (get_dco_marketplace_pool). */
    dcoMarketPool: (userId: string, poolId: string) =>
      ["q", "driver-app", userId, "dco-market-pool", poolId] as const,
    /** Phase 3B.1: FO capacity Stories authored by this driver. */
    capacityStories: (userId: string) =>
      ["q", "driver-app", userId, "capacity-stories"] as const,
    /** Phase A/B: this bidder's own market_bids rows (My Bids). */
    myMarketBids: (userId: string) =>
      ["q", "driver-app", userId, "my-market-bids"] as const,
    /** Phase A/B: this bidder's own bid on one indent (Load detail Bid state). */
    myMarketBidForIndent: (userId: string, indentId: string) =>
      ["q", "driver-app", userId, "my-market-bid", indentId] as const,
    /** Phase A/B: awarded Market trips (trips.source = 'market_bid'), keyed by driver-ids set. */
    myMarketAwards: (driverIdsKey: string) =>
      ["q", "driver-app", "my-market-awards", driverIdsKey] as const,
    /** Phase A5: active/upcoming trip counts for the Pilot relationship summary. */
    pilotWorkSummary: (driverIdsKey: string) =>
      ["q", "driver-app", "pilot-work-summary", driverIdsKey] as const,
    /** Driver Home + TripOps shared list (getDriverUiTripsByDriverIds). */
    uiTrips: (userId: string, driverIdsKey = "") =>
      ["q", "driver-app", userId, "ui-trips", driverIdsKey] as const,
    /** Primitive A — get_driver_trip_stop_orders, keyed by trip. */
    commerceMission: (tripId: string) =>
      ["q", "driver-app", "commerce-mission", tripId] as const,
  },

  salaryRequests: (orgId: string, status?: string) =>
    status
      ? (["q", "salary-requests", orgId, status] as const)
      : (["q", "salary-requests", orgId] as const),

  /** Trip finance adjustments (revenue/cost registry) — invalidate org-wide after add/remove on a trip. */
  tripFinanceAdjustmentsRoot: ["q", "trip-finance-adjustments"] as const,

  driverOffers: (orgId: string) => ["q", "driver-offers", orgId] as const,

  logPods: {
    trips: (orgId: string) => ["q", "log-pods", "trips", orgId] as const,
    tripsIncludingReceived: (orgId: string) =>
      ["q", "log-pods", "trips", orgId, "including-received"] as const,
    suppliers: (orgId: string) => ["q", "log-pods", "suppliers", orgId] as const,
    drivers: (orgId: string) => ["q", "log-pods", "drivers", orgId] as const,
    courierPartners: () => ["q", "log-pods", "courier-partners"] as const,
  },

  debitControl: {
    board: (orgId: string) => ["q", "debit-control", "board", orgId] as const,
    clientValidation: (orgId: string, tripId: string) =>
      ["q", "debit-control", "client-validation", orgId, tripId] as const,
  },

  invoicing: {
    trips: (orgId: string) => ["q", "invoicing", "trips", orgId] as const,
    summary: (orgId: string) => ["q", "invoicing", "summary", orgId] as const,
    draftClientsRoot: ["q", "invoicing", "draft-clients"] as const,
    /** Existing public.invoices rows for the Invoice product history surface. */
    issued: (orgId: string) => ["q", "invoicing", "issued", orgId] as const,
    drafts: (orgId: string) => ["q", "invoicing", "drafts", orgId] as const,
    clientPodPolicies: (orgId: string, idsKey: string) =>
      ["q", "invoicing", "client-pod-policies", orgId, idsKey] as const,
    digitalPods: (orgId: string, idsKey: string) =>
      ["q", "invoicing", "digital-pods", orgId, idsKey] as const,
    commerceOrder: (orgId: string, orderId: string) =>
      ["q", "invoicing", "commerce-order", orgId, orderId] as const,
    manualPlans: (orgId: string, clientId: string) =>
      ["q", "invoicing", "manual-plans", orgId, clientId] as const,
  },

  posts: {
    all: (orgId: string) => ["q", "posts", orgId] as const,
    feed: (orgId: string, opts?: { limit?: number; offset?: number }) =>
      opts
        ? (["q", "posts", orgId, "feed", opts] as const)
        : (["q", "posts", orgId, "feed"] as const),
    detail: (postId: string) => ["q", "posts", "detail", postId] as const,
    indentStories: (orgId: string, indentIdsKey: string) =>
      ["q", "posts", orgId, "indent-stories", indentIdsKey] as const,
    /** Live indent-linked LOAD stories for Mine / own story preview queue. */
    liveOwnLoadStories: (orgId: string) =>
      ["q", "posts", orgId, "live-own-load-stories"] as const,
    /** WhatsApp story row: connected pool posts + Pulse Boost ads. */
    storyStrip: (orgId: string, connectedIdsKey: string) =>
      ["q", "posts", orgId, "story-strip", connectedIdsKey] as const,
    orgStoryBrand: (orgId: string) => ["q", "posts", "org-story-brand", orgId] as const,
  },

  bids: {
    forPost: (postId: string) => ["q", "bids", "post", postId] as const,
    directForPost: (postId: string) => ["q", "bids", "direct-post", postId] as const,
    myBid: (postId: string, orgId: string) =>
      ["q", "bids", "mine", postId, orgId] as const,
    /** Business Review Hub: market_bids on one indent (list_market_bids_for_indent). */
    marketForIndent: (indentId: string) =>
      ["q", "bids", "market-indent", indentId] as const,
  },

  /** Offers on an indent's lane (list_lane_offers_for_indent) and carrier rate requests. */
  laneOffers: {
    all: () => ["q", "lane-offers"] as const,
    forIndent: (indentId: string, pageSize: number) =>
      ["q", "lane-offers", "indent", indentId, pageSize] as const,
    forIndentAll: (indentId: string) => ["q", "lane-offers", "indent", indentId] as const,
    /**
     * Carrier rate-request inbox. User and workspace are part of the key so a
     * persisted result cannot be shown to the next login or another org.
     */
    myInvites: (userId: string, orgId: string, pageSize: number) =>
      ["q", "lane-offers", "my-invites", userId, orgId, pageSize] as const,
    /** This carrier's network quotes (direct_quotes), scoped like the invite inbox. */
    myNetworkQuotes: (userId: string, orgId: string) =>
      ["q", "lane-offers", "my-network-quotes", userId, orgId] as const,
  },

  storyViews: {
    forPost: (postId: string) => ["q", "story-views", postId] as const,
  },

  /** Pulse Exchange: two-gate Marketplace payments on one trip (get_exchange_trip_summary). */
  exchange: {
    tripSummary: (tripId: string) => ["q", "exchange", "trip", tripId] as const,
    /** Finance Marketplace trips lane (list_exchange_trips). */
    lanesAll: () => ["q", "exchange", "lane"] as const,
    lane: (orgId: string) => ["q", "exchange", "lane", orgId] as const,
  },

  /** A4 — Business Find Loads: open Marketplace/both discovery for an org. */
  findLoadsForOrg: {
    list: (orgId: string) => ["q", "find-loads", orgId] as const,
    infinite: (orgId: string, pageSize: number, searchKey = "") =>
      ["q", "find-loads", orgId, "infinite", pageSize, searchKey] as const,
    postIds: (orgId: string, indentIdsKey: string) =>
      ["q", "find-loads", orgId, "post-ids", indentIdsKey] as const,
    myBids: (orgId: string) => ["q", "find-loads", orgId, "my-bids"] as const,
    bidCounts: (orgId: string) => ["q", "find-loads", orgId, "bid-counts"] as const,
    searchLanes: (orgId: string) => ["q", "find-loads", orgId, "search-lanes"] as const,
    /** Server manifest of one Marketplace pool (get_org_marketplace_pool). */
    pool: (orgId: string, poolId: string) =>
      ["q", "find-loads", orgId, "pool", poolId] as const,
  },

  networkPools: {
    lanes: (orgId: string) => ["q", "network-pools", orgId, "lanes"] as const,
    manifest: (orgId: string, poolId: string) =>
      ["q", "network-pools", orgId, "manifest", poolId] as const,
  },

  reach: {
    plans: () => ["q", "reach", "plans"] as const,
    campaignsForOrg: (orgId: string) => ["q", "reach", "campaigns", orgId] as const,
    campaignPurchasesForOrg: (orgId: string) => ["q", "reach", "campaign-purchases", orgId] as const,
    campaignMetrics: (campaignId: string) => ["q", "reach", "metrics", campaignId] as const,
    wallet: (orgId: string) => ["q", "reach", "wallet", orgId] as const,
    orgSummary: (orgId: string) => ["q", "reach", "org-summary", orgId] as const,
    myReferralCode: (orgId: string) => ["q", "reach", "referral-code", orgId] as const,
    referralsForOrg: (orgId: string) => ["q", "reach", "referrals", orgId] as const,
    referrerName: (code: string) => ["q", "reach", "referrer-name", code] as const,
    driverReferralsForCampaign: (campaignId: string) =>
      ["q", "reach", "driver-referrals", "campaign", campaignId] as const,
    driverReferralsForFleetOrg: (orgId: string) =>
      ["q", "reach", "driver-referrals", "fleet", orgId] as const,
    campaignDelivery: (campaignId: string) =>
      ["q", "reach", "delivery", campaignId] as const,
    driverStories: (userId: string) => ["q", "reach", "driver-stories", userId] as const,
    driverRewardEarnings: (userId: string) =>
      ["q", "reach", "driver-reward-earnings", userId] as const,
    driverReferralForTrip: (tripId: string) =>
      ["q", "reach", "driver-referral-for-trip", tripId] as const,
  },

  discover: {
    /** Prefix — invalidate all Discover searches for an org. */
    all: (orgId: string) => ["q", "discover", orgId] as const,
    search: (orgId: string, search: string) =>
      ["q", "discover", orgId, search] as const,
  },

  support: {
    myTickets: (uid: string) => ["q", "support", "my-tickets", uid] as const,
    ticketDetail: (ticketId: string) =>
      ["q", "support", "ticket-detail", ticketId] as const,
  },

  mutualConnections: (viewerOrgId: string, targetOrgId: string) =>
    ["q", "network", "mutual-connections", viewerOrgId, targetOrgId] as const,

  networkProfileSnapshot: (viewerOrgId: string, targetOrgId: string) =>
    ["q", "network", "profile-snapshot", viewerOrgId, targetOrgId] as const,

  unlinkedCounterparties: (orgId: string) =>
    ["q", "network", "unlinked-counterparties", orgId] as const,

  /** Network Goals: client hubs + indent→hub map. */
  networkGoalsHubIndex: (orgId: string) =>
    ["q", "network", "goals-hub-index", orgId] as const,

  networkNotifications: {
    all: (orgId: string) => ["q", "network", "notifications", orgId] as const,
    list: (orgId: string, statusFilter: string) =>
      ["q", "network", "notifications", orgId, statusFilter] as const,
    count: (orgId: string) =>
      ["q", "network", "notifications", orgId, "count"] as const,
  },

  orgMembers: {
    all: (orgId: string) => ["q", "org-members", orgId] as const,
    list: (orgId: string) => ["q", "org-members", orgId, "list"] as const,
  },

  orgDomainJoinRequests: {
    all: (orgId: string) => ["q", "org-domain-join-requests", orgId] as const,
  },

  organizationLocations: {
    list: (orgId: string) => ["q", "organization-locations", orgId] as const,
  },

  organizationWorkspaceProfile: {
    detail: (orgId: string) => ["q", "organization-workspace-profile", orgId] as const,
  },

  teamInvites: {
    mine: () => ["q", "team-invites", "mine"] as const,
  },

  /**
   * Pulse Chat Platform (unified chat_* schema). Inbox is patched in-place by
   * the chat_conversations row subscription in `useChatInboxQuery` — no
   * per-message org-wide fan-out.
   */
  chatPlatform: {
    inbox: (orgId: string) => ["q", "chat-platform", "inbox", orgId] as const,
    tripRoom: (tripId: string) => ["q", "chat-platform", "trip-room", tripId] as const,
    messages: (conversationId: string) =>
      ["q", "chat-platform", "messages", conversationId] as const,
    participants: (conversationId: string) =>
      ["q", "chat-platform", "participants", conversationId] as const,
    search: (orgId: string, query: string) =>
      ["q", "chat-platform", "search", orgId, query] as const,
  },

  tripConversations: {
    all: (orgId: string) => ["q", "trip-conversations", orgId] as const,
    detail: (conversationId: string) =>
      ["q", "trip-conversations", "detail", conversationId] as const,
    messages: (conversationId: string) =>
      ["q", "trip-conversations", "messages", conversationId] as const,
    /** Driver app: infinite message pages for one thread. */
    driverMessages: (conversationId: string) =>
      ["q", "trip-conversations", "driver-messages", conversationId] as const,
  },

  identity: {
    one: (userId: string) => ["q", "identity", userId] as const,
    many: (userIdsKey: string) => ["q", "identities", userIdsKey] as const,
  },

  driverChat: {
    conversations: (driverIdsKey: string) =>
      ["q", "driver-chat", "conversations", driverIdsKey] as const,
  },

  /**
   * Compliance & Document Intelligence — keys for the polymorphic
   * `entity_documents` table, audit log, and the per-org / per-entity
   * dashboard slices. Use these instead of ad-hoc strings so realtime
   * invalidation (`useRealtimeInvalidation`) can target precise scopes.
   */
  compliance: {
    /** Root — invalidate to bust every compliance slice for an org. */
    all: (orgId: string) => ["q", "compliance", orgId] as const,
    /** Aggregated `get_compliance_summary` RPC payload. */
    summary: (orgId: string) => ["q", "compliance", orgId, "summary"] as const,
    /** `get_expiring_documents` RPC (paramed by lookahead window). */
    expiring: (orgId: string, daysAhead: number) =>
      ["q", "compliance", orgId, "expiring", daysAhead] as const,
    /** Per-org list (Documents Center sections — optional filter bag). */
    orgList: (
      orgId: string,
      filters: Record<string, unknown> = {},
    ) => ["q", "compliance", orgId, "org-list", filters] as const,
    /** Documents owned by a single entity (vehicle / driver / etc.). */
    byEntity: (
      orgId: string,
      entityType: string,
      entityId: string,
    ) =>
      [
        "q",
        "compliance",
        orgId,
        "by-entity",
        entityType,
        entityId,
      ] as const,
    /** Server-computed compliance score for a single entity. */
    score: (entityType: string, entityId: string) =>
      ["q", "compliance", "score", entityType, entityId] as const,
    /** Document-level audit trail. */
    audit: (documentId: string) =>
      ["q", "compliance", "audit", documentId] as const,
    /** Trip-allocation blocking probe (used by reassign sheets). */
    blocking: (vehicleId: string | null, driverId: string | null) =>
      [
        "q",
        "compliance",
        "blocking",
        vehicleId ?? "_",
        driverId ?? "_",
      ] as const,
  },

  /**
   * Analytics — keys for the Driver / Client / Supplier intelligence
   * modules. All entries derived from RPCs in
   * `supabase/migrations/20260828020000_analytics_rpcs.sql`. Cache
   * lifetime for analytics is generous (default `staleTime` 5 min) since
   * the underlying tables don't change frequently and the RPCs aggregate
   * up to 12 months of data per call.
   */
  analytics: {
    /** Root — invalidate to bust every analytics slice for an org. */
    all: (orgId: string) => ["q", "analytics", orgId] as const,
    /** Monthly aggregation per client. */
    clientMonthly: (orgId: string, clientId: string, monthsBack: number) =>
      [
        "q",
        "analytics",
        orgId,
        "client",
        clientId,
        "monthly",
        monthsBack,
      ] as const,
    /** Customer Health Score for a single client. */
    clientHealth: (orgId: string, clientId: string) =>
      ["q", "analytics", orgId, "client", clientId, "health"] as const,
    /** Monthly aggregation per supplier. */
    supplierMonthly: (orgId: string, supplierId: string, monthsBack: number) =>
      [
        "q",
        "analytics",
        orgId,
        "supplier",
        supplierId,
        "monthly",
        monthsBack,
      ] as const,
    /** Supplier Reliability Score for a single supplier. */
    supplierReliability: (orgId: string, supplierId: string) =>
      ["q", "analytics", orgId, "supplier", supplierId, "reliability"] as const,
    /** Monthly aggregation per driver. */
    driverMonthly: (orgId: string, driverId: string, monthsBack: number) =>
      [
        "q",
        "analytics",
        orgId,
        "driver",
        driverId,
        "monthly",
        monthsBack,
      ] as const,
    /** Driver Performance Score for a single driver. */
    driverPerformance: (orgId: string, driverId: string) =>
      ["q", "analytics", orgId, "driver", driverId, "performance"] as const,
    /** Monthly aggregation per vehicle. */
    vehicleMonthly: (orgId: string, vehicleId: string, monthsBack: number) =>
      [
        "q",
        "analytics",
        orgId,
        "vehicle",
        vehicleId,
        "monthly",
        monthsBack,
      ] as const,
    /** Vehicle Performance Score for a single vehicle. */
    vehiclePerformance: (orgId: string, vehicleId: string) =>
      ["q", "analytics", orgId, "vehicle", vehicleId, "performance"] as const,
  },

  operations: {
    controlCenter: (orgId: string) =>
      ["q", "operations", "control-center", orgId] as const,
    reimbursementQueue: (orgId: string) =>
      ["q", "operations", "reimbursement-queue", orgId] as const,
    vehicleEconomics: (orgId: string) =>
      ["q", "operations", "vehicle-economics", orgId] as const,
    healthSnapshot: (orgId: string) =>
      ["q", "operations", "health", orgId] as const,
    observabilityByTrip: (tripId: string) =>
      ["q", "operations", "observability", tripId] as const,
    postingReconciliationByTrip: (tripId: string) =>
      ["q", "trips", "operations", "reconciliation", tripId] as const,
    ledgerReconciliationByOrg: (orgId: string) =>
      ["q", "operations", "ledger-reconciliation", "org", orgId] as const,
    ledgerReconciliationByTrip: (tripId: string) =>
      ["q", "operations", "ledger-reconciliation", "trip", tripId] as const,
  },

  ocr: {
    metrics: (orgId: string, days = 30) =>
      ["q", "ocr", "metrics", orgId, days] as const,
  },

  /**
   * Canonical linked-org display map (avatars, KYC, names), scoped to viewer org.
   * `ensure(orgId, ids)` fetches only IDs missing from that org's map.
   */
  linkedOrgDisplayCanonical: (orgId: string) =>
    ["q", "linked-org-display", orgId, "map"] as const,
  linkedOrgDisplay: (orgId: string, ids: string[]) =>
    ["q", "linked-org-display", orgId, "ensure", ids.join("|")] as const,

  /** Driver linked-user profile images (signed URLs) fetched via batch RPC. */
  driverProfileImages: (ids: string[]) =>
    ["q", "driver-profile-images", ids.join(",")] as const,

  workspace: {
    products: (orgId: string) => ["q", "workspace", "products", orgId] as const,
    waitlist: (orgId: string) => ["q", "workspace", "waitlist", orgId] as const,
    verificationBanner: (orgId: string) =>
      ["q", "workspace", "verificationBanner", orgId] as const,
  },

  tripCompliance: {
    /**
     * Loading→Completed pipeline INPUTS for an org (summaries derive via select).
     * Stable per org: trips-catalog updates reconcile into it, they never re-key it.
     */
    pipeline: (orgId: string) => ["q", "tripCompliance", "pipeline", "v2", orgId] as const,
    list: (orgId: string, page: number) =>
      ["q", "tripCompliance", "list", "vault-v2", orgId, page] as const,
    detail: (orgId: string, tripId: string) =>
      ["q", "tripCompliance", "detail", "v1", orgId, tripId] as const,
    /** Finance Hub Summary: TDS / doc charges / advance % for one trip. */
    advanceFinance: (orgId: string, tripId: string) =>
      ["q", "tripCompliance", "advanceFinance", "v1", orgId, tripId] as const,
    /** Advance Processed table enrichment (bank, approver, payment ref) per trip set. */
    advanceProcessed: (orgId: string, signature: string) =>
      ["q", "tripCompliance", "advanceProcessed", "v1", orgId, signature] as const,
    /** List-card truck type + supplier label (one batch RPC) per trip set. */
    listFacts: (orgId: string, signature: string) =>
      ["q", "tripCompliance", "listFacts", "v1", orgId, signature] as const,
  },
} as const;

/**
 * Short stable key for a set of trip ids (order and duplicates ignored), so
 * query keys don't carry hundreds of uuids. Count + two 32-bit FNV-1a hashes.
 */
export function tripIdsHashKey(ids: readonly string[]): string {
  const sorted = Array.from(
    new Set(ids.map((id) => id.trim().toLowerCase()).filter(Boolean)),
  ).sort();
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (const id of sorted) {
    for (let i = 0; i <= id.length; i += 1) {
      // Hash a separator after each id so ["ab","c"] and ["a","bc"] differ.
      const c = i < id.length ? id.charCodeAt(i) : 44;
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    }
  }
  return `${sorted.length}-${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** Segment at index 2 of `["q", "trips", <segment>, orgId, idsKey]`. */
const NON_PERSISTED_TRIPS_SEGMENTS = new Set([
  "search-doc-numbers",
  "search-driver-phones",
  "ops-export-status-times",
]);

/**
 * Hub search results, driver phone numbers and export lookups: large or
 * personal, and only useful for the current screen. Kept out of the persisted cache.
 */
/**
 * Lane-offer inbox and the carrier's own network quotes name a person and a
 * workspace. They must not be written to the persisted query cache, and a
 * login that does not yet have a previous org still has to drop them.
 */
export function isSessionScopedLaneOfferQueryKey(queryKey: readonly unknown[]): boolean {
  if (queryKey[0] !== "q" || queryKey[1] !== "lane-offers") return false;
  return queryKey[2] === "my-invites" || queryKey[2] === "my-network-quotes";
}

export function purgeSessionScopedLaneOfferQueries(
  qc: {
    removeQueries: (filters: {
      predicate: (query: { queryKey: readonly unknown[] }) => boolean;
    }) => void;
  },
  keepOrgId?: string | null,
): void {
  qc.removeQueries({
    predicate: (query) => {
      const key = query.queryKey;
      if (!isSessionScopedLaneOfferQueryKey(key)) return false;
      // Logout drops every inbox. Login drops only another workspace, or a
      // legacy key that has no user and org, so a fetch for the current
      // workspace is not cancelled as it completes.
      if (!keepOrgId) return true;
      const legacyInvite = key[2] === "my-invites" && key.length < 6;
      const legacyQuotes = key[2] === "my-network-quotes" && key.length < 5;
      if (legacyInvite || legacyQuotes) return true;
      return !key.includes(keepOrgId);
    },
  });
}

export function isNonPersistedTripsQueryKey(queryKey: readonly unknown[]): boolean {
  if (queryKey[0] !== "q" || queryKey[1] !== "trips") return false;
  // hubSearch is `["q", "trips", orgId, "hub-search", needle]`.
  return (
    NON_PERSISTED_TRIPS_SEGMENTS.has(String(queryKey[2])) ||
    (queryKey.length === 5 && queryKey[3] === "hub-search") ||
    (queryKey.length === 6 && queryKey[3] === "hub-date")
  );
}
