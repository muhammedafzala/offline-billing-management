"use client";
import Link from "next/link";
import { useState } from "react";
import { commit, exclusive } from "@/lib/mobile/store";
import { companySettings, settingsKey, type Company } from "@/lib/company";
import {
  suggestBillNumber,
  numberingKey,
  settingsNumbering,
  validateNumbering,
  validGSTIN,
  type Series,
} from "@/lib/numbering";
import { history, today } from "@/lib/bills";
const groups = [
  [
    "Company",
    {
      name: "Company name",
      description: "Business description",
      address: "Address",
      gstin: "GSTIN",
      state: "State",
      stateCode: "State code",
      email: "Email",
      payment: "Default payment mode",
    },
  ],
  [
    "Bank and signatory",
    {
      bank: "Bank name",
      branch: "Branch",
      account: "Account number",
      ifsc: "IFSC code",
      signatory: "Authorised signatory",
    },
  ],
] as const;
export function CompanySettings() {
  const [company, set] = useState(companySettings),
    [numbering, numbers] = useState(() => settingsNumbering(company));
  const [phones, setPhones] = useState(() =>
    company.phones
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p && !/^0+$/.test(p)),
  );
  const [feedback, msg] = useState<{ ok: boolean; text: string } | null>(null),
    [busy, work] = useState(false);
  async function save() {
    work(true);
    msg(null);
    try {
      const values = {
        ...company,
        gstin: company.gstin.trim().toUpperCase(),
        phones: phones
          .map((p) => p.trim())
          .filter(Boolean)
          .join(","),
        b2bSeries: numbering.B2B.prefix,
        b2cSeries: numbering.B2C.prefix,
      };
      const config = {
        ...numbering,
        B2B: { ...numbering.B2B },
        B2C: { ...numbering.B2C },
      };
      for (const p of phones)
        if (p.trim() && !/^\+?[\d ()-]{7,20}$/.test(p.trim()))
          throw Error("Enter valid phone numbers.");
      validateNumbering(config);
      if (
        config.enabled &&
        (!validGSTIN(values.gstin) ||
          !values.gstin.startsWith(values.stateCode))
      )
        throw Error(
          "Enter a valid GSTIN that matches the supplier state before enabling issuance.",
        );
      await exclusive("billing-numbers", () =>
        commit({
          [settingsKey]: JSON.stringify(values),
          [numberingKey]: JSON.stringify(config),
        }),
      );
      set(values);
      msg({ ok: true, text: "Company settings saved." });
    } catch (e) {
      msg({
        ok: false,
        text:
          e instanceof Error ? e.message : "Could not save company settings.",
      });
    } finally {
      work(false);
    }
  }
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Link href="/" className="button secondary justify-self-start">
        ← Home
      </Link>
      <h1 className="section-title">Company settings</h1>
      {groups.map(([title, fields], i) => (
        <section className="panel grid gap-3 sm:grid-cols-2" key={title}>
          <h2 className="sm:col-span-2">{title}</h2>
          {Object.entries(fields).map(([key, label]) => {
            const k = key as keyof Company;
            return (
              <label className="field" key={k}>
                {label}
                {k === "address" ? (
                  <textarea
                    value={company[k]}
                    onChange={(e) => set({ ...company, [k]: e.target.value })}
                  />
                ) : (
                  <input
                    required={["name", "state", "stateCode"].includes(k)}
                    pattern={k === "stateCode" ? "[0-9]{2}" : undefined}
                    type={k === "email" ? "email" : "text"}
                    value={company[k]}
                    onChange={(e) => set({ ...company, [k]: e.target.value })}
                  />
                )}
              </label>
            );
          })}
          {i === 0 &&
            [0, 1].map((i) => (
              <label className="field" key={i}>
                Phone number {i + 1}
                <input
                  type="tel"
                  value={phones[i] || ""}
                  onChange={(e) =>
                    setPhones(
                      [0, 1].map((j) =>
                        j === i ? e.target.value : phones[j] || "",
                      ),
                    )
                  }
                />
              </label>
            ))}
        </section>
      ))}
      <section className="panel grid gap-3">
        <h2>Invoice numbering</h2>
        <p className="muted">
          Use a separate approved series for each device and the desktop billing
          system. Enter the next number agreed with the owner.
        </p>
        {(["B2B", "B2C"] as const).map((type) => (
          <fieldset key={type}>
            <legend className="font-medium">{type} series</legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "prefix", label: "Prefix" },
                  { key: "next", label: "Next number" },
                  { key: "digits", label: "Digits" },
                  { key: "suffix", label: "Suffix" },
                ] as {
                  key: Exclude<keyof Series, "resetOnNewFY">;
                  label: string;
                }[]
              ).map(({ key, label }) => (
                <label className="field" key={key}>
                  {label}
                  <input
                    aria-label={type + " " + label}
                    inputMode={
                      key === "next" || key === "digits" ? "numeric" : undefined
                    }
                    value={numbering[type][key]}
                    onChange={(e) =>
                      numbers({
                        ...numbering,
                        [type]: {
                          ...numbering[type],
                          [key]: e.target.value.trim(),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <label className="mt-2 flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={numbering[type].resetOnNewFY}
                onChange={(e) =>
                  numbers({
                    ...numbering,
                    [type]: {
                      ...numbering[type],
                      resetOnNewFY: e.target.checked,
                    },
                  })
                }
              />
              Reset to the configured next number each April 1
            </label>
            <small className="muted">
              Next available:{" "}
              {suggestBillNumber(numbering, type, today(), history()) ||
                "Set the series above"}
            </small>
          </fieldset>
        ))}
        <label className="flex items-start gap-2 text-sm">
          <input
            className="mt-1"
            type="checkbox"
            checked={numbering.enabled}
            onChange={(e) =>
              numbers({ ...numbering, enabled: e.target.checked })
            }
          />{" "}
          Enable official issuance after approving GST treatment, numbering,
          rounding and physical prints.
        </label>
      </section>
      {feedback && (
        <p
          className={feedback.ok ? "notice-ok" : "notice-error"}
          role={feedback.ok ? "status" : "alert"}
        >
          {feedback.text}
        </p>
      )}
      <button className="button primary justify-self-start" disabled={busy}>
        Save company settings
      </button>
    </form>
  );
}
