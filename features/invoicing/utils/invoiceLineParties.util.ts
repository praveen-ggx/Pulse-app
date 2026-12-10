/**
 * Resolve consignor / consignee labels for Tax Invoice line rows.
 * Prefer trip pickup/delivery; fall back to billed client as consignor.
 */

export type InvoicePartyLineInput = {
  line_type: string;
  trip_id?: string | null;
  trip_ref?: string | null;
  consignor?: string | null;
  consignee?: string | null;
};

export type InvoicePartyTrip = {
  trip_id: string;
  pickup?: string | null;
  delivery?: string | null;
  route?: string | null;
};

export type InvoicePartyClient = {
  legal_name?: string | null;
  display_name?: string | null;
};

function trim(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function splitRoute(route: string | null | undefined): { pickup: string; delivery: string } {
  const parts = (route ?? "")
    .split(/\s*(?:->|→|➔|⇒)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  return { pickup: parts[0] || "", delivery: parts[1] || "" };
}

export function resolveInvoiceLineParties(
  line: InvoicePartyLineInput,
  args: {
    client?: InvoicePartyClient | null;
    trips?: readonly InvoicePartyTrip[];
    shipmentPickup?: string | null;
    shipmentDelivery?: string | null;
  },
): { consignor: string; consignee: string } {
  const storedConsignor = trim(line.consignor);
  const storedConsignee = trim(line.consignee);
  if (storedConsignor || storedConsignee) {
    return { consignor: storedConsignor, consignee: storedConsignee };
  }

  if (line.line_type !== "freight") {
    return { consignor: "", consignee: "" };
  }

  const tripKey = trim(line.trip_id) || trim(line.trip_ref);
  const trip =
    tripKey.length > 0
      ? args.trips?.find((row) => trim(row.trip_id) === tripKey)
      : undefined;
  const fromRoute = splitRoute(trip?.route);
  const pickup =
    trim(trip?.pickup) ||
    fromRoute.pickup ||
    trim(args.shipmentPickup);
  const delivery =
    trim(trip?.delivery) ||
    fromRoute.delivery ||
    trim(args.shipmentDelivery);
  const clientName =
    trim(args.client?.legal_name) || trim(args.client?.display_name);

  // Consignor: billed client when present, else origin. Consignee: delivery point.
  return {
    consignor: clientName || pickup,
    consignee: delivery,
  };
}
