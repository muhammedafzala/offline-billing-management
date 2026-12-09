import Decimal from "decimal.js";

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type InvoiceType = "B2B" | "B2C";

export function parseAmount(value: string, fractionDigits: number) {
  const pattern = new RegExp(
    `^(?:\\d{1,9}(?:\\.\\d{0,${fractionDigits}})?|\\.\\d{1,${fractionDigits}})$`,
  );
  return pattern.test(value) ? new Money(value) : null;
}

export function calculateTotals(
  lines: { quantity: string; rate: string; gst: string; discount?: string }[],
  interstate: boolean,
) {
  let taxable = new Money(0);
  let cgst = new Money(0);
  let sgst = new Money(0);
  let igst = new Money(0);

  const valid = lines.map((line) => {
    const quantity = parseAmount(line.quantity, 6);
    const rate = parseAmount(line.rate, 3);
    if (!quantity?.gt(0) || rate === null) return false;

    const discount = parseAmount(line.discount || "0", 2);
    const percent = parseAmount(line.gst, 3);
    if (!discount || !percent || percent.gt(100)) return false;
    const base = quantity.times(rate).minus(discount).toDecimalPlaces(2);
    if (base.lt(0)) return false;
    const tax = base.times(line.gst).div(100);
    taxable = taxable.plus(base);
    if (interstate) {
      igst = igst.plus(tax.toDecimalPlaces(2));
    } else {
      const component = tax.div(2).toDecimalPlaces(2);
      cgst = cgst.plus(component);
      sgst = sgst.plus(component);
    }
    return true;
  });

  const gross = taxable.plus(cgst).plus(sgst).plus(igst);
  const payable = gross.toDecimalPlaces(0);
  return {
    taxable,
    cgst,
    sgst,
    igst,
    payable,
    roundOff: payable.minus(gross),
    valid: lines.length > 0 && valid.every(Boolean),
  };
}
