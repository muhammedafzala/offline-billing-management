export const sampleCompany = {
  name: "Fictional Test Supply Company",
  description: "DEMO TRADE SUPPLIES",
  address: "100 EXAMPLE ROAD, DEMO DISTRICT",
  state: "Kerala",
  stateCode: "32",
  gstin: "",
  phones: "",
  email: "",
  bank: "EXAMPLE DEMO BANK",
  branch: "",
  account: "",
  ifsc: "",
  signatory: "",
  payment: "Cash",
  b2bSeries: "B",
  b2cSeries: "R",
};

// A deliberately synthetic checksum-valid identifier used only in tests.
export function testTaxIdentifier() {
  const stem = "27ZZZZZ0000Z1Z";
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const sum = [...stem].reduce((total, char, i) => {
    const n = alphabet.indexOf(char) * (i % 2 === 0 ? 1 : 2);
    return total + Math.floor(n / 36) + n % 36;
  }, 0);
  return stem + alphabet[(36 - sum % 36) % 36];
}
