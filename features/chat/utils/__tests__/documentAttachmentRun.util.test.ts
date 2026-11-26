import { buildDocumentRuns } from "@/features/chat/utils/documentAttachmentRun.util";

type Row = {
  id: string;
  doc?: boolean;
  sender: string;
  caption?: string;
  at: string;
  reacted?: boolean;
};

const opts = {
  isDocument: (m: Row) => Boolean(m.doc),
  senderKey: (m: Row) => m.sender,
  caption: (m: Row) => m.caption ?? "",
  createdAt: (m: Row) => m.at,
  canFold: (m: Row) => !m.reacted,
};

const t = (min: number) => new Date(Date.UTC(2026, 10, 26, 10, min)).toISOString();

describe("buildDocumentRuns", () => {
  it("folds back-to-back docs from one sender with the same caption", () => {
    const rows: Row[] = [
      { id: "a", doc: true, sender: "u1", caption: "#T1", at: t(0) },
      { id: "b", doc: true, sender: "u1", caption: "#T1", at: t(1) },
      { id: "c", doc: true, sender: "u1", caption: "#T1", at: t(2) },
    ];
    const { runs, leadOf } = buildDocumentRuns(rows, opts);
    expect(runs.get("a")?.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(leadOf.get("b")).toBe("a");
    expect(leadOf.get("c")).toBe("a");
  });

  it("breaks on text, sender, caption, gap, or follower state", () => {
    const rows: Row[] = [
      { id: "a", doc: true, sender: "u1", caption: "#T1", at: t(0) },
      { id: "txt", sender: "u1", at: t(0) },
      { id: "b", doc: true, sender: "u1", caption: "#T1", at: t(1) },
      { id: "c", doc: true, sender: "u2", caption: "#T1", at: t(1) },
      { id: "d", doc: true, sender: "u2", caption: "#T2", at: t(2) },
      { id: "e", doc: true, sender: "u2", caption: "#T2", at: t(30) },
      { id: "f", doc: true, sender: "u2", caption: "#T2", at: t(31), reacted: true },
    ];
    const { runs, leadOf } = buildDocumentRuns(rows, opts);
    expect(runs.size).toBe(0);
    expect(leadOf.size).toBe(0);
  });

  it("lets a reacted lead start a run", () => {
    const rows: Row[] = [
      { id: "a", doc: true, sender: "u1", at: t(0), reacted: true },
      { id: "b", doc: true, sender: "u1", at: t(0) },
    ];
    expect(buildDocumentRuns(rows, opts).runs.get("a")?.length).toBe(2);
  });
});
