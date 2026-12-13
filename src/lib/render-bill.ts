import {
  PDFDocument,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  concatTransformationMatrix,
  beginText,
  endText,
  setFontAndSize,
  setCharacterSpacing,
  showText,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Company } from "./company";
import Decimal from "decimal.js";
import type { Draft } from "./bills";
import { calculateTotals } from "./invoice-totals";

import { words } from "./amount-words";
async function loadFont(subset: string) {
  const res = await fetch(
    (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/fonts/inconsolata-" + subset + "-700-normal.woff",
  );
  if (!res.ok) throw Error("Could not load the local invoice font.");
  return new Uint8Array(await res.arrayBuffer());
}
export async function renderBill(
  d: Draft,
  company: Company,
  fonts?: Promise<Uint8Array[]>,
  number?: string,
  draftPreview = false,
  testFinal = false,
) {
  if (!company.name.trim() || !/^\d{2}$/.test(company.stateCode))
    throw Error(
      "Set the issuer name and state code in Company settings before generating an invoice.",
    );
  const totals = calculateTotals(
    d.lines,
    d.customer.state !== company.stateCode,
  );
  if (
    !totals.valid ||
    !d.date ||
    !d.type ||
    !d.customer.name.trim() ||
    !/^\d{2}$/.test(d.customer.state) ||
    d.lines.some((l) => !l.name.trim())
  )
    throw Error(
      "Review the type, date, customer, state and product fields before previewing.",
    );
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [latin, extended] = await (fonts ??
    Promise.all([loadFont("latin"), loadFont("latin-ext")]));
  const font = await doc.embedFont(latin, { subset: true });
  const rupee = await doc.embedFont(extended, { subset: true });
  const supported = new Set(font.getCharacterSet());
  doc.catalog
    .getOrCreateViewerPreferences()
    .setPrintScaling("None" as import("pdf-lib").PrintScaling);
  const cols = [
    16.56, 34.56, 302.4, 341.28, 380.16, 430.56, 452.88, 508.32, 567.36,
  ];
  const tax = totals.cgst.plus(totals.sgst).plus(totals.igst);
  const singleLine = (text: string) => text.replace(/\s+/g, " ").trim();
  const issuerName = singleLine(company.name);
  const [issuerAddress, ...otherAddressLines] = company.address
    .split(/\r?\n/)
    .map(singleLine)
    .filter(Boolean);
  for (let offset = 0; offset < d.lines.length; offset += 22) {
    const p = doc.addPage([595.32, 841.92]);
    const fontKey = p.node.newFontDictionary(font.name, font.ref);
    function txt(
      s: string,
      x: number,
      y: number,
      size = 9,
      width = 545,
      align = "left",
    ) {
      if (!s) return;
      if ([...s].some((c) => !supported.has(c.codePointAt(0)!)))
        throw Error("Unsupported print character in: " + s);
      // The available reference uses a 0.5498047-em glyph advance and
      // 0.0161953-em tracking. Apply these independently to the licensed font.
      const stretch = 0.5498047 / 0.5;
      const tracking = 0.0161953;
      const measure = (targetSize: number) =>
        font.widthOfTextAtSize(s, targetSize) * stretch +
        [...s].length * tracking * targetSize;
      size *= Math.min(1, width / measure(size));
      if (size < 5) throw Error("Text exceeds the available print space: " + s);
      const actual = measure(size);
      const start =
        x - (align === "right" ? actual : align === "center" ? actual / 2 : 0);
      p.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(stretch, 0, 0, 1, start, y),
        beginText(),
        setFontAndSize(fontKey, size),
        setCharacterSpacing((tracking * size) / stretch),
        showText(font.encodeText(s)),
        endText(),
        popGraphicsState(),
      );
    }
    function rule(x: number, y: number, x2: number, y2: number, grey = 0) {
      p.drawLine({
        start: { x, y },
        end: { x: x2, y: y2 },
        thickness: 0.72,
        color: rgb(grey, grey, grey),
      });
    }
    p.drawRectangle({
      x: 16.56,
      y: 118.32,
      width: 550.8,
      height: 720,
      borderWidth: 0.72,
      borderColor: rgb(0, 0, 0),
      color: rgb(1, 1, 1),
    });
    for (const y of [
      715.92, 682.8, 626.64, 612.24, 283.92, 269.52, 183.12, 168.72,
    ])
      rule(y <= 283.92 ? 18 : cols[0], y, cols[8], y, y === 682.8 ? 0.502 : 0);
    for (const x of cols.slice(1, -1)) rule(x, 626.64, x, 269.52);
    for (const x of [211.68, 352.8]) rule(x, 269.52, x, 183.12);
    rule(470.16, 202.56, 567.36, 202.56);
    for (const [s, x, y, size] of [
      [issuerName, 293.8343, 816.24, 24],
      [singleLine(company.description), 293.7537, 798.12, 14.04],
      [issuerAddress || "", 293.7537, 782.28, 14.04],
      [
        company.phones
          .split(",")
          .map((p) => p.trim())
          .filter((p) => p && !/^0+$/.test(p))
          .join(","),
        295.1972,
        752.4,
        12,
      ],
      [
        company.gstin.trim() ? "Gstin:" + singleLine(company.gstin) : "",
        291.8172, 720.72, 12,
      ],
    ] as const)
      txt(s, x, y, size, 540, "center");
    txt(otherAddressLines.join(", "), 293.7537, 767.28, 14.04, 540, "center");
    if (company.email) txt(singleLine(company.email), 292, 736, 9, 540, "center");
    txt("Bill No.:", 19.32, 702.84, 8.04);
    txt(number || "DRAFT", 63.24, 701.28, 12, 124);
    txt("Date    :", 19.32, 689.16, 8.04);
    txt(d.date.split("-").reverse().join("-"), 63.24, 687.6, 12);
    txt("TAX INVOICE", 251.05, 699.84, 12);
    txt(d.type, 278.29, 686.88, 12);
    txt("Payment mode : " + d.payment, 451.32, 702.84, 8.04, 112);
    txt("To:", 19.32, 675.48, 8.04);
    txt(d.customer.name, 41.64, 671.76, 12, 515);
    const address = d.customer.address.split(/\n/);
    txt(address[0], 41.28, 662.76, 9.96, 515);
    txt(address.slice(1).join(" "), 41.28, 652.68, 9.96, 515);
    txt(d.vehicle, 41.28, 642.6, 9.96);
    txt(
      d.type === "B2B" ? "Gstin:" + d.customer.gstin : d.vehicle,
      20.04,
      630.72,
      12,
      165,
    );
    txt(
      "State Code : " + d.customer.state,
      d.type === "B2B" ? 189.97 : 427.8843,
      630.72,
      12,
      136,
    );
    const headings = [
      "Srl",
      "Item Description",
      "HSN",
      "Gst%",
      "Qty",
      "Uos",
      "Rate",
      "Amount",
    ];
    const rowAnchors = [
      19.44, 45, 304.93, 371.1558, 427.2858, 432.38, 508.7898, 564.9058,
    ];
    const headingAnchors = [
      19.44, 45, 304.93, 350.92, 411.95, 432.38, 483.32, 534.35,
    ];
    headings.forEach((heading, i) => txt(heading, headingAnchors[i], 614.76));
    function row(values: string[], y: number) {
      values.forEach((s, i) => {
        const right = [3, 4, 6, 7].includes(i);
        txt(
          s,
          rowAnchors[i],
          y,
          9,
          cols[i + 1] - cols[i] - (i === 1 ? 13 : 4),
          right ? "right" : "left",
        );
      });
    }
    d.lines.slice(offset, offset + 22).forEach((l, i) => {
      const gst = new Decimal(l.gst);
      row(
        [
          String(offset + i + 1),
          l.name,
          l.hsn,
          gst.toFixed(Math.max(2, gst.decimalPlaces())),
          l.quantity,
          l.unit,
          new Decimal(l.rate).toFixed(3),
          new Decimal(l.rate)
            .times(l.quantity)
            .minus(l.discount || 0)
            .toFixed(2),
        ],
        600.36 - i * 14.4,
      );
    });
    if (offset + 22 >= d.lines.length) {
      const quantity = d.lines.reduce(
        (a, l) => a.plus(l.quantity),
        new Decimal(0),
      );
      txt("Total", 37.41, 273, 8.04);
      txt(quantity.toString(), 427.12, 273, 8.04, 49, "right");
      txt(totals.taxable.toFixed(2), 563.01, 273, 8.04, 55, "right");
      [totals.taxable, totals.taxable, tax, totals.taxable.plus(tax)].forEach(
        (v, i) => {
          txt(
            ["Total", "Taxable Value", "Add Gst", "G Total:"][i],
            i === 3 ? 216.24 : 215.88,
            [258.6, 249.24, 239.88, 228.6][i],
            i === 3 ? 9.96 : 8.04,
          );
          if (i < 3) txt(":", 297.48, [258.6, 249.24, 239.88, 226.8][i], 8.04);
          txt(
            v.toFixed(2),
            i === 3 ? 348.54 : 347.12,
            [258.6, 249.24, 239.88, 226.8][i],
            i === 3 ? 12 : 8.04,
            70,
            "right",
          );
        },
      );
      txt(":", 473.07, 211.8, 8.04);
      txt("Round off", 377.88, 211.8, 8.04);
      txt(totals.roundOff.toFixed(2), 563.87, 211.8, 8.04, 75, "right");
      p.drawText("₹", { font: rupee, size: 14.04, x: 462.96, y: 189.72 });
      txt("Bill Amt :", 378.6, 191.52, 12);
      txt(totals.payable.toFixed(2), 563.97, 189.72, 14.04, 100, "right");
      txt(
        "(Rupees " + words(BigInt(totals.payable.toFixed(0))) + " Only)",
        19.32,
        172.2,
        8.04,
      );
    }
    txt("Thank you, visit again.", 19.32, 157.8, 8.04);
    txt(
      [
        singleLine(company.bank),
        singleLine(company.branch),
        company.ifsc.trim() ? "IFSC Code : " + singleLine(company.ifsc) : "",
      ]
        .filter(Boolean)
        .join(" , "),
      19.32,
      148.44,
      8.04,
      345,
    );
    if (company.account.trim())
      txt("A/C No : " + singleLine(company.account), 19.32, 139.08, 8.04, 345);
    txt("For " + issuerName, 565.63, 157.8, 8.04, 380, "right");
    if (company.signatory)
      txt(singleLine(company.signatory), 565.63, 137, 8.04, 180, "right");
    txt("(Authorised Signatory)", 565.63, 124.68, 8.04, 180, "right");
  }
  const bytes = new Uint8Array(await doc.save());
  const decoder = new TextDecoder();
  if (
    !doc.getPageCount() ||
    decoder.decode(bytes.subarray(0, 5)) !== "%PDF-" ||
    !decoder.decode(bytes.subarray(-32)).trimEnd().endsWith("%%EOF")
  ) {
    throw Error(
      "Could not generate a valid PDF. Try generating the invoice again.",
    );
  }
  const name = number
    ? (testFinal && !draftPreview ? "test-invoice-" : "") +
      number.replace(/\//g, "-")
    : "draft-" + d.type + "-" + d.date;
  return new File([bytes.buffer], name + ".pdf", { type: "application/pdf" });
}
