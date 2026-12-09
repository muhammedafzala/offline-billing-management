"use client";
import { useState } from "react";
import { commit, exclusive, snapshot } from "@/lib/mobile/store";
import { saveFile } from "@/lib/mobile/files";
import { issuedKey, historicalKey, numberingKey } from "@/lib/numbering";
import { decodeBackup } from "@/lib/mobile/backup";
export default function Backup() {
  const [pending, set] = useState<Record<string, string> | null>(null),
    [message, msg] = useState("");
  return (
    <section className="panel grid gap-4">
      <h1 className="text-xl font-semibold">Backup and restore</h1>
      <p>
        The backup includes local directories, company settings, stock, invoice
        history and numbering. Store this private file securely.
      </p>
      <button
        className="button secondary"
        onClick={async () => {
          try {
            await saveFile(
              new File(
                [
                  JSON.stringify({
                    format: "offline-billing-backup-v1",
                    records: snapshot(),
                  }),
                ],
                "offline-billing-backup.json",
                { type: "application/json" },
              ),
            );
            msg("Backup file prepared.");
          } catch {
            msg("Backup cancelled or unavailable.");
          }
        }}
      >
        Export backup
      </button>
      <label className="field">
        Choose backup to restore
        <input
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            set(null);
            if (!f) return;
            try {
              const records = decodeBackup(await f.text());
              set(records);
              msg(
                "Validated backup. Restoring replaces all saved records on this device.",
              );
            } catch {
              msg(
                "Invalid or incompatible backup. Existing records were preserved.",
              );
            }
          }}
        />
      </label>
      <p role="status">{message}</p>
      {pending && (
        <div>
          <button
            className="button primary"
            onClick={async () => {
              try {
                await exclusive("billing-numbers", async () => {
                  const current = snapshot();
                  for (const [key, value] of Object.entries(current))
                    if (key.startsWith(issuedKey) && pending[key] !== value)
                      throw Error(
                        "This backup would remove or alter a finalised invoice.",
                      );
                  const seen = (storage: Record<string, string>): string[] =>
                    JSON.parse(storage[historicalKey] || "[]");
                  const revised = {
                    ...pending,
                    [historicalKey]: JSON.stringify([
                      ...new Set([...seen(current), ...seen(pending)]),
                    ]),
                  };
                  if (revised[numberingKey])
                    revised[numberingKey] = JSON.stringify({
                      ...JSON.parse(revised[numberingKey]),
                      enabled: false,
                    });
                  await commit(revised, true);
                });
                set(null);
                msg("Backup restored.");
              } catch (e) {
                msg(
                  e instanceof Error
                    ? e.message
                    : "Could not restore the backup.",
                );
              }
            }}
          >
            Replace device data
          </button>
          <button
            className="button secondary"
            onClick={() => {
              set(null);
              msg("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
