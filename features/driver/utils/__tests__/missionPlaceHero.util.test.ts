import {
  missionPlaceHeroLabel,
  splitMissionPlaceHero,
} from "@/features/driver/utils/missionPlaceHero.util";

describe("splitMissionPlaceHero", () => {
  it("heroes the city and keeps the rest as address", () => {
    expect(splitMissionPlaceHero("Perungudi, Chennai, Tamil Nadu 600096")).toEqual({
      city: "Chennai",
      address: "Perungudi, Tamil Nadu 600096",
    });
  });

  it("does not hero a bare pincode", () => {
    expect(splitMissionPlaceHero("600096")).toEqual({
      city: "",
      address: "600096",
    });
    expect(missionPlaceHeroLabel("600096")).toBe("");
  });

  it("heroes Delhi from a short drop label", () => {
    expect(splitMissionPlaceHero("Delhi Cantonment")).toMatchObject({
      city: "Delhi",
    });
  });

  it("heroes the PIN metro instead of a warehouse token", () => {
    expect(
      splitMissionPlaceHero("Primary Warehouse, Tamil Nadu, 600096"),
    ).toEqual({
      city: "Chennai",
      address: "Primary Warehouse, Tamil Nadu, 600096",
    });
  });
});
