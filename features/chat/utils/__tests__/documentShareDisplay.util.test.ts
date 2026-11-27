import {
  isChatDocumentShareMessage,
  resolveDocumentShareDisplay,
} from "@/features/chat/utils/documentShareDisplay.util";

describe("resolveDocumentShareDisplay", () => {
  it("reads storage_path aliases and Shared document content", () => {
    const display = resolveDocumentShareDisplay({
      content: "Shared document: scan.jpg · TRP1 (Acme)",
      metadata: {
        storagePath: "trip_chat/abc/scan.jpg",
        mimeType: "image/jpeg",
      },
    });
    expect(display?.storagePath).toBe("trip_chat/abc/scan.jpg");
    expect(display?.isImage).toBe(true);
    expect(display?.documentName).toContain("scan.jpg");
  });

  it("still resolves when metadata is missing but content is a share line", () => {
    const display = resolveDocumentShareDisplay({
      content: "Shared document: 17881828038328304804476959595138.jpg · SAT1",
      metadata: null,
    });
    expect(display?.documentName).toMatch(/17881828038328304804476959595138\.jpg/);
    expect(display?.isImage).toBe(true);
  });
});

describe("isChatDocumentShareMessage", () => {
  it("treats Shared document text as a document even if type is text", () => {
    expect(
      isChatDocumentShareMessage({
        message_type: "text",
        content: "Shared document: file.jpg · TRP1",
        metadata: { storage_path: "a/b.jpg" },
      }),
    ).toBe(true);
  });
});
