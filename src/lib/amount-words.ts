export function words(n: bigint): string {
  const small =
    "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
      " ",
    );
  if (n < 20n) return small[Number(n)];
  for (const [scale, label] of [
    [10000000n, "Crore"],
    [100000n, "Lakh"],
    [1000n, "Thousand"],
    [100n, "Hundred"],
  ] as const)
    if (n >= scale)
      return (
        words(n / scale) +
        " " +
        label +
        (n % scale ? (scale === 100n ? " and " : " ") + words(n % scale) : "")
      );
  return (
    [
      "",
      "",
      "Twenty",
      "Thirty",
      "Forty",
      "Fifty",
      "Sixty",
      "Seventy",
      "Eighty",
      "Ninety",
    ][Number(n / 10n)] + (n % 10n ? " " + words(n % 10n) : "")
  );
}
