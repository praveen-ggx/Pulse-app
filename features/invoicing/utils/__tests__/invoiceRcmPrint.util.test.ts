import {
  RCM_INVOICE_MARK,
  RCM_REVERSE_CHARGE_NOTE,
  composeRcmNotes,
  composeRcmTerms,
  stripRcmNotes,
  stripRcmTerms,
} from "../invoiceRcmPrint.util";

describe("invoiceRcmPrint.util", () => {
  it("leaves notes/terms unchanged when RCM is off", () => {
    expect(composeRcmNotes("Pay on time", false)).toBe("Pay on time");
    expect(composeRcmTerms("Detention extra", false)).toBe("Detention extra");
    expect(composeRcmNotes("", false)).toBe("");
    expect(composeRcmTerms("", false)).toBe("");
  });

  it("adds reverse-charge note and RCM INVOICE mark when RCM is on", () => {
    expect(composeRcmNotes("", true)).toBe(RCM_REVERSE_CHARGE_NOTE);
    expect(composeRcmTerms("", true)).toBe(RCM_INVOICE_MARK);
    expect(composeRcmNotes("Thanks", true)).toBe(`Thanks\n${RCM_REVERSE_CHARGE_NOTE}`);
    expect(composeRcmTerms("Net 30", true)).toBe(`Net 30\n${RCM_INVOICE_MARK}`);
  });

  it("does not duplicate existing reverse-charge / RCM wording", () => {
    expect(composeRcmNotes(RCM_REVERSE_CHARGE_NOTE, true)).toBe(RCM_REVERSE_CHARGE_NOTE);
    expect(composeRcmTerms(`Foo\n${RCM_INVOICE_MARK}`, true)).toBe(`Foo\n${RCM_INVOICE_MARK}`);
  });

  it("strips only auto RCM lines so remaining text stays editable", () => {
    expect(stripRcmNotes(`Thanks\n${RCM_REVERSE_CHARGE_NOTE}`)).toBe("Thanks");
    expect(stripRcmNotes(RCM_REVERSE_CHARGE_NOTE)).toBe("");
    expect(stripRcmTerms(`Detention\n${RCM_INVOICE_MARK}`)).toBe("Detention");
    expect(stripRcmTerms(RCM_INVOICE_MARK)).toBe("");
  });
});
