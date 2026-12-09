import { read } from "./mobile/store";
export const companyDefaults = {
  name: "Example Supply Co. (Fictional)",
  description: "Demo materials supplier",
  address: "100 Example Road, Sample District",
  state: "Kerala",
  stateCode: "32",
  gstin: "",
  phones: "",
  email: "",
  bank: "Example Demo Bank",
  branch: "Sample Branch",
  account: "",
  ifsc: "",
  signatory: "",
  payment: "Cash",
  b2bSeries: "B",
  b2cSeries: "R",
};
export type Company = typeof companyDefaults;
export const settingsKey = "offline-billing:portfolio:v1:company";
export function companySettings(): Company {
  if (typeof window === "undefined") return { ...companyDefaults };
  const raw = read(settingsKey);
  return { ...companyDefaults, ...(raw ? JSON.parse(raw) : {}) };
}
