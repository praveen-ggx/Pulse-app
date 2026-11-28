/**
 * Mission hero: city name on the large line, remaining address smaller.
 * Bare 6-digit PINs are never the hero.
 */

const CITY_HINTS = [
  "new delhi",
  "delhi",
  "mumbai",
  "bengaluru",
  "bangalore",
  "chennai",
  "kolkata",
  "hyderabad",
  "ahmedabad",
  "pune",
  "jaipur",
  "lucknow",
  "kochi",
  "coimbatore",
  "indore",
  "nagpur",
  "surat",
  "visakhapatnam",
  "chandigarh",
  "gurugram",
  "gurgaon",
  "noida",
  "faridabad",
  "ghaziabad",
  "perungudi",
] as const;

const STATE_HINTS = [
  "andhra pradesh",
  "arunachal pradesh",
  "assam",
  "bihar",
  "chhattisgarh",
  "goa",
  "gujarat",
  "haryana",
  "himachal pradesh",
  "jharkhand",
  "karnataka",
  "kerala",
  "madhya pradesh",
  "maharashtra",
  "manipur",
  "meghalaya",
  "mizoram",
  "nagaland",
  "odisha",
  "punjab",
  "rajasthan",
  "sikkim",
  "tamil nadu",
  "telangana",
  "tripura",
  "uttar pradesh",
  "uttarakhand",
  "west bengal",
  "puducherry",
] as const;

export type MissionPlaceHero = {
  city: string;
  address: string | null;
};

function isBlank(value: string): boolean {
  const t = value.trim();
  return !t || t === "—" || t === "-";
}

function isPinToken(value: string): boolean {
  return /^\d{6}$/.test(value.trim()) || /^\d{3}\s\d{3}$/.test(value.trim());
}

function isStateToken(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return STATE_HINTS.some((state) => lower === state);
}

const FACILITY_RE =
  /\b(warehouse|godown|plant|depot|hub|factory|mill|port|terminal|yard|campus|office|park|estate|sipcot|sidco|shed)\b/i;

function isFacilityToken(value: string): boolean {
  return FACILITY_RE.test(value.trim());
}

/** First three PIN digits → metro when the string has no named city. */
const PIN_PREFIX_CITY: Record<string, string> = {
  "110": "Delhi",
  "121": "Faridabad",
  "122": "Gurugram",
  "201": "Noida",
  "380": "Ahmedabad",
  "400": "Mumbai",
  "411": "Pune",
  "500": "Hyderabad",
  "560": "Bengaluru",
  "600": "Chennai",
  "641": "Coimbatore",
  "682": "Kochi",
  "700": "Kolkata",
};

function cityFromPin(pin: string | null): string {
  if (!pin) return "";
  const digits = pin.replace(/\s/g, "");
  if (digits.length < 3) return "";
  return PIN_PREFIX_CITY[digits.slice(0, 3)] ?? "";
}

function titleCasePlace(value: string): string {
  return value
    .trim()
    .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function tokens(raw: string): string[] {
  return raw
    .split(/[·,|/]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function findHintCity(raw: string): string | null {
  const lower = raw.toLowerCase();
  for (const hint of CITY_HINTS) {
    const re = new RegExp(`\\b${hint.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (re.test(lower)) {
      if (hint === "bangalore") return "Bengaluru";
      if (hint === "gurgaon") return "Gurugram";
      if (hint === "new delhi") return "New Delhi";
      return titleCasePlace(hint);
    }
  }
  return null;
}

function leftoverAddress(raw: string, city: string): string | null {
  const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leftover = raw
    .replace(new RegExp(escaped, "ig"), " ")
    .replace(/[|/]+/g, ",")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(,\s*){2,}/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/^[,·\s]+|[,·\s]+$/g, "")
    .trim();
  if (!leftover) return null;
  if (leftover.toLowerCase() === city.toLowerCase()) return null;
  return leftover;
}

export function splitMissionPlaceHero(
  raw: string | null | undefined,
): MissionPlaceHero {
  const t = String(raw ?? "").trim();
  if (isBlank(t)) return { city: "", address: null };

  const parts = tokens(t);
  const pin = parts.find((part) => isPinToken(part)) ?? t.match(/\b(\d{6})\b/)?.[1] ?? null;
  const named = parts.filter(
    (part) => !isPinToken(part) && !isStateToken(part) && !isFacilityToken(part),
  );

  let city = findHintCity(t) ?? "";
  if (!city && named.length > 0) {
    city = named[named.length - 1] ?? "";
  }
  const hasPlaceContext = parts.some(
    (part) => !isPinToken(part),
  );
  if (!city && hasPlaceContext) {
    city = cityFromPin(pin);
  }
  if (city && isPinToken(city)) city = "";
  if (city && isFacilityToken(city)) city = "";
  if (city) city = titleCasePlace(city);

  let address = city ? leftoverAddress(t, city) : t;
  if (address && city && address.toLowerCase() === city.toLowerCase()) {
    address = pin && pin !== city ? pin : null;
  }
  if (!city && pin && t === pin) {
    return { city: "", address: pin };
  }

  return { city, address };
}

/** Large-line label: city, else readable locality — never a bare PIN. */
export function missionPlaceHeroLabel(raw: string | null | undefined): string {
  const { city, address } = splitMissionPlaceHero(raw);
  if (city) return city;
  if (address && !isPinToken(address)) return address;
  return "";
}
