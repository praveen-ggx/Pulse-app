jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    setItem: jest.fn((key: string, value: string) => {
      store.set(key, value);
      return Promise.resolve();
    }),
    removeItem: jest.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
  };
});

import { emptyElrCompletionDraft } from "@/features/trips/services/elrCompletion.util";
import {
  clearElrDraft,
  parseElrDraft,
  readElrDraft,
  writeElrDraft,
} from "@/features/trips/services/elrDraft.storage";

describe("E-LR draft storage", () => {
  it("keeps valid choices and drops unknown ones", () => {
    const parsed = parseElrDraft(
      JSON.stringify({ weightUnit: "tons", consignorGst: "maybe", consigneeName: "Harbour Stores" }),
    );
    expect(parsed).toMatchObject({
      weightUnit: "tons",
      consignorGst: "",
      consigneeName: "Harbour Stores",
    });
  });

  it("round-trips an incomplete draft and can discard it", async () => {
    const draft = {
      ...emptyElrCompletionDraft(),
      consigneeName: "Harbour Stores",
      consigneeAddress: "Dock Road",
    };
    expect(parseElrDraft(null)).toBeNull();
    expect(parseElrDraft("{")).toBeNull();
    await writeElrDraft("trip-9", draft);
    await expect(readElrDraft("trip-9")).resolves.toMatchObject({
      consigneeName: "Harbour Stores",
      consigneeAddress: "Dock Road",
      consignorName: "",
    });
    await clearElrDraft("trip-9");
    await expect(readElrDraft("trip-9")).resolves.toBeNull();
  });
});

describe("E-LR draft storage — added invoices and e-way bills", () => {
  it("restores added rows and cleans bad values", () => {
    const parsed = parseElrDraft(
      JSON.stringify({
        extraSourceDocuments: [
          { type: "tax_invoice", number: "INV-2", date: "01/12/2026" },
          { type: "bogus", number: 7, date: null },
          "junk",
        ],
        extraEwayBillNumbers: ["222222222222", 5, "333"],
        freight: "15000",
      }),
    );
    expect(parsed?.extraSourceDocuments).toEqual([
      { type: "tax_invoice", number: "INV-2", date: "01/12/2026" },
      { type: "", number: "", date: "" },
    ]);
    expect(parsed?.extraEwayBillNumbers).toEqual(["222222222222", "333"]);
    expect(parsed).not.toHaveProperty("freight");
  });

  it("opens drafts saved before this change with empty lists", () => {
    const parsed = parseElrDraft(JSON.stringify({ ewayBillNumber: "111111111111" }));
    expect(parsed?.extraSourceDocuments).toEqual([]);
    expect(parsed?.extraEwayBillNumbers).toEqual([]);
    expect(parsed?.ewayBillNumber).toBe("111111111111");
  });

  it("caps added rows at the limit", () => {
    const parsed = parseElrDraft(
      JSON.stringify({ extraEwayBillNumbers: Array.from({ length: 20 }, () => "222222222222") }),
    );
    expect(parsed?.extraEwayBillNumbers).toHaveLength(9);
  });
});
