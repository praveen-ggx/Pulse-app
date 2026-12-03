import { resolve12HourPeriodSelection } from "@/features/trips/components/trip-detail/HardCopyPodTimeField";

const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);

function blockedOutside(min: string, max?: string) {
  const [minHour, minMinute] = min.split(":").map(Number);
  const maxParts = max?.split(":").map(Number);
  return (hour: number, minute: number) => {
    if (hour < minHour || (hour === minHour && minute < minMinute)) return true;
    if (!maxParts) return false;
    const [maxHour, maxMinute] = maxParts;
    return hour > maxHour || (hour === maxHour && minute > maxMinute);
  };
}

describe("12-hour period after an At drop morning floor", () => {
  it("lets a 3:20 PM clock move to AM when At drop was 6:00 AM, landing on 6:00 AM", () => {
    const choice = resolve12HourPeriodSelection({
      period: "AM",
      hour12: 3,
      minute: 20,
      isBlocked: blockedOutside("06:00", "15:30"),
      minutes: MINUTES,
    });
    expect(choice).toEqual({ hour12: 6, minute: 0 });
  });

  it("keeps 11:30 AM selectable after that 6:00 AM floor", () => {
    const isBlocked = blockedOutside("06:00");
    expect(isBlocked(11, 30)).toBe(false);
    expect(
      resolve12HourPeriodSelection({
        period: "AM",
        hour12: 11,
        minute: 30,
        isBlocked,
        minutes: MINUTES,
      }),
    ).toEqual({ hour12: 11, minute: 30 });
  });

  it("still blocks AM when the floor is noon", () => {
    expect(
      resolve12HourPeriodSelection({
        period: "AM",
        hour12: 3,
        minute: 0,
        isBlocked: blockedOutside("12:00"),
        minutes: MINUTES,
      }),
    ).toBeNull();
  });

  it("blocks PM when the latest allowed time is still in the morning", () => {
    expect(
      resolve12HourPeriodSelection({
        period: "PM",
        hour12: 11,
        minute: 30,
        isBlocked: blockedOutside("06:00", "11:30"),
        minutes: MINUTES,
      }),
    ).toBeNull();
  });

  it("keeps the same hour when that hour is legal in the other period", () => {
    expect(
      resolve12HourPeriodSelection({
        period: "PM",
        hour12: 11,
        minute: 30,
        isBlocked: blockedOutside("06:00"),
        minutes: MINUTES,
      }),
    ).toEqual({ hour12: 11, minute: 30 });
  });
});
