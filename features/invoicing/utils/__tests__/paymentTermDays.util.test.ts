import {
  CUSTOM_PAYMENT_TERM_LABEL,
  PAYMENT_TERM_PRESETS,
  formatNetPaymentTerm,
  isCustomPaymentTerm,
  isPresetPaymentTerm,
  parsePaymentTermDays,
} from "../paymentTermDays.util";

describe("paymentTermDays.util", () => {
  it("parses preset and custom day phrases", () => {
    expect(parsePaymentTermDays("Due on Receipt")).toBe(0);
    expect(parsePaymentTermDays("Net 30")).toBe(30);
    expect(parsePaymentTermDays("Net 21")).toBe(21);
    expect(parsePaymentTermDays("37 days")).toBe(37);
    expect(parsePaymentTermDays("")).toBeNull();
  });

  it("formats Net N / Due on Receipt", () => {
    expect(formatNetPaymentTerm(0)).toBe("Due on Receipt");
    expect(formatNetPaymentTerm(21)).toBe("Net 21");
    expect(formatNetPaymentTerm(37.9)).toBe("Net 37");
  });

  it("detects presets vs custom terms", () => {
    expect(PAYMENT_TERM_PRESETS).toContain("Net 30");
    expect(CUSTOM_PAYMENT_TERM_LABEL).toBe("Custom");
    expect(isPresetPaymentTerm("Net 30")).toBe(true);
    expect(isPresetPaymentTerm("Net 21")).toBe(false);
    expect(isCustomPaymentTerm("Net 21")).toBe(true);
    expect(isCustomPaymentTerm("Net 30")).toBe(false);
    expect(isCustomPaymentTerm("Due on Receipt")).toBe(false);
  });
});
