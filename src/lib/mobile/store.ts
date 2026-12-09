import { Capacitor, registerPlugin } from "@capacitor/core";
export const prefix = "offline-billing:portfolio:v1:";
export const native = () => Capacitor.isNativePlatform();
export const device = registerPlugin<{
  load(): Promise<{ records: Record<string, string> }>;
  commit(opts: {
    records: Record<string, string>;
    replace: boolean;
  }): Promise<void>;
  printPdf(opts: { base64: string }): Promise<void>;
  saveFile(opts: { base64: string; name: string; mime: string }): Promise<void>;
}>("BillingDevice");
let records: Record<string, string> = {};
let startup: Promise<void> | undefined;
export function keys() {
  return native()
    ? Object.keys(records)
    : Object.keys(localStorage).filter((k) => k.startsWith(prefix));
}
export function read(key: string) {
  return native() ? (records[key] ?? null) : localStorage.getItem(key);
}
export function snapshot() {
  return Object.fromEntries(keys().map((k) => [k, read(k)!]));
}
export function initialize() {
  if (!native())
    return Promise.resolve().then(() => {
      localStorage.getItem(prefix + "company");
    });
  return (startup ??= (async () => {
    records = (await device.load()).records;
    if (!Object.keys(records).length) {
      const prior = Object.fromEntries(
        Object.keys(localStorage)
          .filter((k) => k.startsWith(prefix))
          .map((k) => [k, localStorage.getItem(k)!]),
      );
      if (Object.keys(prior).length) await commit(prior, true);
    }
  })().catch((err) => {
    startup = undefined;
    throw err;
  }));
}
export async function commit(values: Record<string, string>, replace = false) {
  if (native()) {
    await device.commit({ records: values, replace });
    records = replace ? { ...values } : { ...records, ...values };
  } else {
    const before = snapshot();
    try {
      if (replace) for (const key of keys()) localStorage.removeItem(key);
      for (const [key, value] of Object.entries(values))
        localStorage.setItem(key, value);
    } catch (err) {
      for (const key of keys()) localStorage.removeItem(key);
      for (const [key, value] of Object.entries(before))
        localStorage.setItem(key, value);
      throw err;
    }
  }
}
export function write(key: string, value: string) {
  return commit({ [key]: value });
}

let queued = Promise.resolve();
export async function exclusive<T>(
  name: string,
  task: () => T | Promise<T>,
  requireCrossTab = false,
): Promise<T> {
  if (!native() && navigator.locks)
    return await navigator.locks.request(prefix + name, task);
  if (requireCrossTab && !native())
    return Promise.reject(
      Error(
        "Use the installed app or a secure browser connection to finalise invoices.",
      ),
    );
  const result = queued.then(task);
  queued = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
