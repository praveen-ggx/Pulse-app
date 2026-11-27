import Theme from "@/constants/Theme";
import {
  formatSalesInr,
  formatSalesPct,
} from "@/features/chat/utils/dailySalesReport.util";
import type { DailySalesClientRow, DailySalesTotals } from "@/features/chat/utils/dailySalesReport.util";
import { tidyRouteLabel, type OpsBriefing } from "@/features/chat/utils/opsBriefing.util";

export type OpsBriefingImageFile = {
  dataUrl: string;
  fileName: string;
  width: number;
  height: number;
};

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n: number): string {
  return `₹${formatSalesInr(n)}`;
}

function salesCells(row: DailySalesTotals): string {
  return `
    <td class="num">${row.trips}</td>
    <td class="num sales">${money(row.revenue)}</td>
    <td class="num">${money(row.cost)}</td>
    <td class="num">${money(row.doc)}</td>
    <td class="num">${money(row.margin)}</td>
    <td class="num">${formatSalesPct(row.margin_pct)}</td>`;
}

function clientLine(row: DailySalesClientRow, strong = false): string {
  return `<tr class="${strong ? "strong" : ""}"><td>${esc(row.client_name)}</td>${salesCells(row)}</tr>`;
}

function salesTable(clients: DailySalesClientRow[], total: DailySalesTotals, totalLabel: string): string {
  const head = `<tr><th>Client</th><th class="num">Trips</th><th class="num">Sales</th><th class="num">Cost</th><th class="num">Doc</th><th class="num">Margin</th><th class="num">Margin %</th></tr>`;
  const body = clients.map((row) => clientLine(row)).join("");
  return `<table>${head}${body}<tr class="total"><td>${esc(totalLabel)}</td>${salesCells(total)}</tr></table>`;
}

function salesHtml(briefing: OpsBriefing): string {
  const report = briefing.sales;
  if (!report) return "";
  const through = report.through || report.report_date;
  const regions = (report.regions ?? [])
    .map(
      (region) => `
        <h2>${esc(region.name)}</h2>
        ${salesTable(region.rows ?? [], region.total, `${region.name} total`)}
      `,
    )
    .join("");
  return `
    <h2>Client sales through ${esc(through)}</h2>
    ${salesTable(report.clients ?? [], report.grand, "Total")}
    ${regions ? `<h2>By region</h2>${regions}` : ""}
    ${report.note ? `<p class="note">${esc(report.note)}</p>` : ""}
  `;
}

function watchHtml(briefing: OpsBriefing): string {
  if (briefing.watch.length === 0) {
    return briefing.allClear
      ? `<p class="note">No trip in loading or at pickup has sat 24 hours.</p>`
      : "";
  }
  const rows = briefing.watch
    .map((row) => {
      const crew = [row.vehicle, row.driver].filter(Boolean).join(" · ");
      const gaps =
        (row.gaps ?? []).length > 0
          ? `<div class="gaps">Missing ${esc(row.gaps.join(", "))}</div>`
          : "";
      return `<tr>
        <td class="trip">${esc(row.title)}</td>
        <td class="route">${esc(tidyRouteLabel(row.subtitle))}${
          crew ? `<div class="crew">${esc(crew)}</div>` : ""
        }</td>
        <td class="wait">${esc(row.badge)}</td>
        <td class="remark">${esc(row.remark ?? "No remark on file")}${gaps}</td>
      </tr>`;
    })
    .join("");
  return `
    <table class="yard">
      <colgroup>
        <col class="col-trip" />
        <col class="col-route" />
        <col class="col-wait" />
        <col class="col-remark" />
      </colgroup>
      <tr><th>Trip</th><th>Route</th><th>Wait</th><th>Remark</th></tr>
      ${rows}
    </table>
  `;
}

function briefingHtml(briefing: OpsBriefing): string {
  const kpis = briefing.kpis
    .map(
      (kpi) =>
        `<div class="kpi"><div class="kpi-label">${esc(kpi.label)}</div><div class="kpi-value">${esc(kpi.value)}</div></div>`,
    )
    .join("");
  return `<article class="sheet">
    <header>
      <div class="kicker">${esc(briefing.kicker)}</div>
      <div class="title">${esc(briefing.title)}</div>
      <div class="date">${esc(briefing.dateLabel)}</div>
    </header>
    <div class="kpis">${kpis}</div>
    ${briefing.sales ? salesHtml(briefing) : watchHtml(briefing)}
    ${briefing.note && !briefing.sales ? `<p class="note">${esc(briefing.note)}</p>` : ""}
  </article>`;
}

function headerColor(briefing: OpsBriefing): string {
  if (briefing.kind === "loading_watch" && !briefing.allClear) return Theme.negative;
  if (briefing.allClear) return Theme.positive;
  return Theme.analyticsHeroBg;
}

function sheetCss(briefing: OpsBriefing): string {
  return `
  .sheet { width: 1120px; background: #ffffff; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  header { background: ${headerColor(briefing)}; color: #ffffff; padding: 18px 20px; }
  .kicker { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.8; }
  .title { font-size: 22px; font-weight: 700; margin-top: 4px; }
  .date { font-size: 13px; margin-top: 4px; opacity: 0.9; }
  .kpis { display: flex; border-bottom: 1px solid #e2e8f0; }
  .kpi { flex: 1; padding: 12px 14px; }
  .kpi-label { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #64748b; }
  .kpi-value { font-size: 18px; font-weight: 700; margin-top: 2px; }
  h2 { font-size: 13px; margin: 16px 16px 8px; }
  table { width: calc(100% - 24px); margin: 8px 12px 12px; border-collapse: collapse; font-size: 13px; table-layout: fixed; }
  th { text-align: left; font-size: 10px; letter-spacing: 0.04em; text-transform: uppercase; color: #64748b; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
  td { padding: 10px; border-bottom: 1px solid #f1f5f9; vertical-align: top; white-space: normal; overflow-wrap: anywhere; line-height: 1.35; }
  th.num, td.num { text-align: right; white-space: nowrap; overflow-wrap: normal; }
  .yard .col-trip { width: 220px; }
  .yard .col-route { width: 400px; }
  .yard .col-wait { width: 96px; }
  .yard .col-remark { width: 376px; }
  .trip { font-weight: 700; white-space: nowrap; }
  .route { font-weight: 600; }
  .crew { margin-top: 3px; font-size: 12px; font-weight: 500; color: #64748b; }
  .wait { font-weight: 800; text-align: right; white-space: nowrap; }
  .remark { font-weight: 500; }
  .gaps { margin-top: 4px; font-size: 11px; font-weight: 600; color: #b45309; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sales { font-weight: 700; }
  .total td { font-weight: 700; background: #f8fafc; }
  .note { margin: 8px 16px 16px; font-size: 12px; color: #64748b; }
`;
}

/** Full report raster — every client and region row, not the cropped chat thumb. */
export async function renderOpsBriefingPng(
  briefing: OpsBriefing,
): Promise<OpsBriefingImageFile> {
  if (typeof document === "undefined") {
    throw new Error("Saving the report image needs a browser.");
  }
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:fixed;left:-16000px;top:0;width:1120px;background:#ffffff;";
  const style = document.createElement("style");
  style.textContent = sheetCss(briefing);
  const wrap = document.createElement("div");
  wrap.innerHTML = briefingHtml(briefing);
  const sheet = wrap.firstElementChild;
  if (!(sheet instanceof HTMLElement)) throw new Error("Report sheet missing.");
  host.append(style, sheet);
  document.body.appendChild(host);
  try {
    const { default: html2canvas } = await import("html2canvas");
    const canvas = await html2canvas(sheet, {
      scale: 2,
      backgroundColor: "#ffffff",
      width: sheet.scrollWidth,
      height: sheet.scrollHeight,
      windowWidth: sheet.scrollWidth,
      windowHeight: sheet.scrollHeight,
    });
    const fileName = briefing.fileName.endsWith(".png")
      ? briefing.fileName
      : `${briefing.fileName}.png`;
    return {
      dataUrl: canvas.toDataURL("image/png"),
      fileName,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    host.remove();
  }
}
