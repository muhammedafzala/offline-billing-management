import type { Draft } from "./bills";
import { newId } from "./mobile/id";

type Checkpoint = {
  billId: string;
  draft: Draft;
  review: boolean;
  issues: string[];
};
const key = "billing:pdf-retry";

export function readPdfCheckpoint() {
  if (typeof window === "undefined") return null;
  try {
    const token = new URL(location.href).searchParams.get("pdfRetry");
    const raw = sessionStorage.getItem(key);
    if (!token || !raw) return null;
    const value = JSON.parse(raw) as { token: string; checkpoint: Checkpoint };
    return value.token === token ? value.checkpoint : null;
  } catch {
    return null;
  }
}

export function clearPdfCheckpoint() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Storage can be disabled. */
  }
}

export function reloadForPdf(checkpoint?: Checkpoint, issuedId?: string) {
  const token = newId();
  const url = new URL(location.href);
  if (checkpoint) {
    // Only navigate after the current draft is safely saved in this tab.
    sessionStorage.setItem(key, JSON.stringify({ token, checkpoint }));
  } else if (issuedId) {
    url.searchParams.set("mode", "Bill History");
    url.searchParams.set("bill", issuedId);
  }
  url.searchParams.set("pdfRetry", token);
  location.replace(url.href);
}
