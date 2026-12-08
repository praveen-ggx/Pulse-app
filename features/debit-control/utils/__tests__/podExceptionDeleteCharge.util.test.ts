import { EMPTY_POD_EXCEPTION_LOG } from "@/features/debit-control/utils/debitControlPod.model";
import { deletePodExceptionCharge } from "@/features/debit-control/utils/podExceptionDebit.util";

describe("deletePodExceptionCharge (Log Debit → Delete)", () => {
  const twoLines = {
    ...EMPTY_POD_EXCEPTION_LOG,
    loading: "500",
    loadingVendor: "300",
    damage: "1200",
    damageVendor: "",
  };

  it("zeroes only the deleted line and keeps the others", () => {
    const next = deletePodExceptionCharge(twoLines, "loading");
    expect(next.loading).toBe("0");
    expect(next.loadingVendor).toBe("0");
    expect(next.damage).toBe("1200");
  });

  it("uses explicit 0, not empty, so the stored amount is cleared on save", () => {
    const next = deletePodExceptionCharge(twoLines, "damage");
    expect(next.damage).toBe("0");
    expect(next.damageVendor).toBe("0");
  });

  it("drops the actual delivery date with a late-delivery line", () => {
    const late = { ...twoLines, delay: "200", delayVendor: "100", actualDeliveryDate: "2026-12-01" };
    const next = deletePodExceptionCharge(late, "delay");
    expect(next.delay).toBe("0");
    expect(next.delayVendor).toBe("0");
    expect(next.actualDeliveryDate).toBe("");
    expect(next.loading).toBe("500");
  });

  it("deleting the last line clears every amount to 0 (saves as No debit)", () => {
    const one = { ...EMPTY_POD_EXCEPTION_LOG, halting: "", haltingVendor: "900" };
    const next = deletePodExceptionCharge(one, "halting");
    for (const [key, value] of Object.entries(next)) {
      expect(value).toBe(key === "actualDeliveryDate" ? "" : "0");
    }
  });

  it("is idempotent: deleting an already-deleted line changes nothing", () => {
    const once = deletePodExceptionCharge(twoLines, "loading");
    expect(deletePodExceptionCharge(once, "loading")).toEqual(once);
  });

  it("does not mutate the input", () => {
    const copy = { ...twoLines };
    deletePodExceptionCharge(twoLines, "loading");
    expect(twoLines).toEqual(copy);
  });
});
