export type ChatTripTagParsed = {
  label: string;
  party: string | null;
  origin: string | null;
  destination: string | null;
  rest: string;
};

const TRIP_LABEL_RE = /[0-9]|trip/i;

function splitRoute(raw: string): { origin: string | null; destination: string | null } | null {
  const bits = raw.split(/\s*(?:→|->)\s*/).map((s) => s.trim()).filter(Boolean);
  if (bits.length < 2) return null;
  return {
    origin: bits[0] ?? null,
    destination: bits.slice(1).join(" → ") || null,
  };
}

/** Parse `#TRIP · party · origin → dest — optional note` composer trip tags. */
export function parseChatTripTagLine(content: string | null | undefined): ChatTripTagParsed | null {
  const raw = String(content ?? "").trim();
  if (!raw.startsWith("#")) return null;

  const dashSplit = raw.split(/\s+[—–]\s+/);
  const head = (dashSplit[0] ?? raw).replace(/[—–]\s*$/, "").trim();
  const rest = dashSplit.slice(1).join(" — ").trim();

  const parts = head.split(/\s*·\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  const labelRaw = parts[0] ?? "";
  if (!labelRaw.startsWith("#")) return null;
  const label = labelRaw.replace(/^#/, "").trim();
  if (!label || !TRIP_LABEL_RE.test(label)) return null;

  let party: string | null = null;
  let origin: string | null = null;
  let destination: string | null = null;

  if (parts.length === 2) {
    const route = splitRoute(parts[1]!);
    if (route) {
      origin = route.origin;
      destination = route.destination;
    } else {
      party = parts[1] ?? null;
    }
  } else if (parts.length >= 3) {
    const route = splitRoute(parts[parts.length - 1]!);
    if (route) {
      origin = route.origin;
      destination = route.destination;
      party = parts.slice(1, -1).join(" · ") || null;
    } else {
      party = parts.slice(1).join(" · ") || null;
    }
  }

  return { label, party, origin, destination, rest };
}

export function isChatTripTagLine(content: string | null | undefined): boolean {
  return parseChatTripTagLine(content) != null;
}
