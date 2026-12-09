import { blank, line } from "./bills";
import { loadPdfReader } from "./pdf-assets";

export async function importBill(file: File) {
  if (file.size > 15 * 1024 * 1024)
    throw Error("Choose a PDF smaller than 15 MB.");
  const pdfjs = await loadPdfReader();
  const doc = await pdfjs.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
  }).promise;
  try {
    return await parsePages(doc);
  } finally {
    await doc.destroy();
  }
}
export async function parsePages(doc: import("pdfjs-dist").PDFDocumentProxy) {
  const draft = blank();
  draft.lines = [];
  const issues: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n),
      content = await page.getTextContent();
    const cells = content.items.flatMap((t) =>
      "str" in t && t.str.trim()
        ? [{ x: t.transform[4], y: t.transform[5], s: t.str.trim() }]
        : [],
    );
    const region = (x: number, right: number, y: number, top: number) =>
      cells
        .filter((c) => c.x >= x && c.x < right && c.y >= y && c.y < top)
        .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x))
        .map((c) => c.s)
        .join(" ");
    if (!/Item Description/i.test(region(16, 302, 612, 625)))
      throw Error(
        "Unsupported layout or scanned page. Choose a text-based offline billing PDF.",
      );
    if (n === 1) {
      draft.type =
        (region(220, 400, 682, 696).match(/B2[BC]/)?.[0] as "B2B" | "B2C") ||
        "";
      draft.previous = region(60, 210, 697, 707);
      draft.previousDate = region(60, 210, 684, 695);
      draft.payment = region(420, 568, 695, 712).replace(
        /^Payment mode\s*:\s*/i,
        "",
      );
      draft.customer.name = region(38, 567, 668, 676);
      const address = [
        region(38, 567, 658, 668),
        region(38, 567, 648, 658),
        region(38, 567, 638, 648),
      ]
        .filter(Boolean)
        .join("\n");
      const lower = region(16, 568, 626, 638);
      draft.vehicle =
        (address + " " + lower).match(
          /\b[A-Z]{2}\d{2}[A-Z]{1,3}\d{4}\b/i,
        )?.[0] || "";
      draft.customer.address = draft.vehicle
        ? address.replace(draft.vehicle, "").trim()
        : address;
      draft.customer.state =
        lower.match(/State Code\s*:\s*(\d{2})/i)?.[1] || "";
      draft.customer.gstin = lower.match(/Gstin\s*:\s*(\w+)/i)?.[1] || "";
    }
    const unmatched = cells.filter(
      (t) =>
        t.x >= 302 &&
        t.y > 284 &&
        t.y < 612 &&
        !cells.some(
          (c) => c.x < 35 && /^\d+$/.test(c.s) && Math.abs(c.y - t.y) <= 2,
        ),
    );
    if (unmatched.length)
      issues.push(
        "Page " +
          n +
          " contains unassigned product values. Review against the original: " +
          unmatched.map((t) => t.s).join(" "),
      );
    const headers = cells.filter((c) => c.y >= 612 && c.y < 625);
    const discount = headers.find((c) => /disc/i.test(c.s));
    const starts = cells
      .filter((c) => c.x < 35 && c.y > 284 && c.y < 612 && /^\d+$/.test(c.s))
      .sort((a, b) => b.y - a.y);
    for (const [i, c] of starts.entries()) {
      const read = (left: number, right: number) =>
        region(left, right, c.y - 2, c.y + 2);
      const item = line();
      item.name = region(35, 302, (starts[i + 1]?.y ?? 282) + 2, c.y + 2);
      [
        item.hsn,
        item.gst,
        item.quantity,
        item.unit,
        item.rate,
        item.originalAmount,
      ] = [
        [302, 341],
        [341, 380],
        [380, 431],
        [431, 453],
        [453, 508],
        [508, 568],
      ].map(([l, r]) => read(l, r));
      if (!item.gst && /^\d+\s+[\d.]+$/.test(item.hsn))
        [item.hsn, item.gst] = item.hsn.split(/\s+/);
      if (!item.unit && /^[\d.]+\s+\S+$/.test(item.quantity))
        [item.quantity, item.unit] = item.quantity.split(/\s+/);
      if (discount) {
        const tokens = cells
          .filter((t) => Math.abs(t.y - c.y) < 2)
          .sort((a, b) => a.x - b.x)
          .flatMap((t) => t.s.split(/\s+/));
        const labels = headers
          .sort((a, b) => a.x - b.x)
          .flatMap((t) =>
            t.s.replace(/Item Description/i, "Description").split(/\s+/),
          );
        const tail = labels.slice(labels.findIndex((h) => /^HSN$/i.test(h)));
        const values = tokens.slice(-tail.length);
        const value = (pattern: RegExp) =>
          values[tail.findIndex((h) => pattern.test(h))] || "";
        item.name = tokens.slice(1, -tail.length).join(" ");
        item.hsn = value(/^hsn$/i);
        item.gst = value(/^gst/i);
        item.quantity = value(/^qty$/i);
        item.unit = value(/^(uos|unit)$/i);
        item.rate = value(/^rate$/i);
        item.originalAmount = value(/^(amount|taxable)$/i);
        const raw = value(/^disc/i);
        if (/%/.test(discount.s)) {
          issues.push(
            "Item " +
              c.s +
              " has a source discount of " +
              raw +
              "%. Enter the verified line discount in rupees.",
          );
        } else {
          item.discount = raw;
          issues.push(
            "Confirm the line discount and extracted columns for item " +
              c.s +
              ".",
          );
        }
      }
      for (const key of [
        "quantity",
        "rate",
        "gst",
        "originalAmount",
      ] as const) {
        if (item[key] && !/^\d+(?:\.\d+)?$/.test(item[key]))
          issues.push(
            "Page " +
              n +
              ", item " +
              c.s +
              ": review " +
              key +
              " (“" +
              item[key] +
              "”).",
          );
      }
      draft.lines.push(item);
    }
    if (!starts.length)
      issues.push("No numbered product rows recognised on page " + n + ".");
  }
  if (!draft.lines.length) draft.lines = [line()];
  return { draft, issues };
}
