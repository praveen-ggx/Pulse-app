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

describe("E-LR draft storage — added documents", () => {
  it("restores added documents with their e-way bills and cleans bad values", () => {
    const parsed = parseElrDraft(
      JSON.stringify({
        extraSourceDocuments: [
          { type: "tax_invoice", number: "INV-2", date: "01/12/2026", ewayBillNumbers: ["222222222222", 5, "333"] },
          { type: "bogus", number: 7, date: null, ewayBillNumbers: "x" },
          "junk",
        ],
        extraEwayBillNumbers: ["111111111112", 9],
        freight: "15000",
      }),
    );
    expect(parsed?.extraSourceDocuments).toEqual([
      { type: "tax_invoice", number: "INV-2", date: "01/12/2026", ewayBillNumbers: ["222222222222", "333"] },
      { type: "", number: "", date: "", ewayBillNumbers: [] },
    ]);
    expect(parsed?.extraEwayBillNumbers).toEqual(["111111111112"]);
    expect(parsed).not.toHaveProperty("freight");
  });

  it("opens drafts saved before this change with an empty list", () => {
    const parsed = parseElrDraft(JSON.stringify({ ewayBillNumber: "111111111111" }));
    expect(parsed?.extraSourceDocuments).toEqual([]);
    expect(parsed?.extraEwayBillNumbers).toEqual([]);
    expect(parsed?.ewayBillNumber).toBe("111111111111");
  });

  it("caps added documents at the limit", () => {
    const parsed = parseElrDraft(
      JSON.stringify({
        extraSourceDocuments: Array.from({ length: 20 }, () => ({ type: "tax_invoice", number: "X", date: "" })),
      }),
    );
    expect(parsed?.extraSourceDocuments).toHaveLength(9);
  });
});
