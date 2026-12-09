"use client";
import { useEffect, useState } from "react";
import { initialize } from "@/lib/mobile/store";
export function DeviceReady({ children }: { children: React.ReactNode }) {
  const [state, set] = useState("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => {
      if (active) set("error");
    }, 8000);
    initialize()
      .then(
        () => {
          if (active) set("ready");
        },
        () => {
          if (active) set("error");
        },
      )
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [attempt]);
  if (state === "ready") return children;
  if (state === "error")
    return (
      <div className="panel grid gap-2">
        <p role="alert">
          Could not open billing records. Check device storage and try again.
        </p>
        <button
          className="button secondary justify-self-start"
          onClick={() => {
            set("loading");
            retry((n) => n + 1);
          }}
        >
          Retry
        </button>
      </div>
    );
  return <p role="status">Opening local records…</p>;
}
