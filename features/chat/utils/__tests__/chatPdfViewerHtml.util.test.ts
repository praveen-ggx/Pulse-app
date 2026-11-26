import {
  buildChatPdfViewerHtml,
  parseChatPdfViewerEvent,
  PDFJS_VERSION,
} from "../chatPdfViewerHtml.util";

describe("buildChatPdfViewerHtml", () => {
  it("embeds pdf.js, the url and the channel", () => {
    const html = buildChatPdfViewerHtml({
      url: "https://x.supabase.co/storage/v1/object/sign/a.pdf?token=1",
      mode: "full",
      channel: "c1",
    });
    expect(html).toContain(`pdf.js/${PDFJS_VERSION}/pdf.min.js`);
    expect(html).toContain('"channel":"c1"');
    expect(html).toContain("a.pdf?token=1");
  });

  it("escapes </script> injection in the url", () => {
    const html = buildChatPdfViewerHtml({
      url: "https://x/</script><script>alert(1)</script>.pdf",
      mode: "thumb",
      channel: "c2",
    });
    expect(html).not.toContain("</script><script>alert(1)");
  });

  it("thumb mode disables page scrolling", () => {
    expect(buildChatPdfViewerHtml({ url: "u", mode: "thumb", channel: "c" })).toContain(
      "overflow:hidden",
    );
  });
});

describe("parseChatPdfViewerEvent", () => {
  it("parses own-channel events from objects and JSON strings", () => {
    expect(parseChatPdfViewerEvent({ channel: "c", type: "loaded", pages: 3 }, "c")).toEqual({
      type: "loaded",
      pages: 3,
    });
    expect(
      parseChatPdfViewerEvent(JSON.stringify({ channel: "c", type: "page", page: 2 }), "c"),
    ).toEqual({ type: "page", page: 2 });
  });

  it("ignores other channels and junk", () => {
    expect(parseChatPdfViewerEvent({ channel: "x", type: "loaded", pages: 1 }, "c")).toBeNull();
    expect(parseChatPdfViewerEvent("not json", "c")).toBeNull();
    expect(parseChatPdfViewerEvent({ channel: "c", type: "nope" }, "c")).toBeNull();
  });
});
