"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { House, Users, Package, ReceiptText } from "lucide-react";
import { Suspense, useEffect } from "react";

import { route } from "@/lib/routes";
const tabs = [
  ["Home", "", House],
  ["Customers", "Customers", Users],
  ["Products", "Products", Package],
  ["Bills", "Bill History", ReceiptText],
] as const;
function Tabs() {
  useEffect(() => {
    const viewport = window.visualViewport;
    const measure = () => {
      const editing = document.activeElement?.matches("input, textarea");
      document.documentElement.classList.toggle("keyboard-visible", Boolean(editing && viewport && viewport.scale === 1 && innerHeight - viewport.height > 120));
    };
    viewport?.addEventListener("resize", measure);
    document.addEventListener("focusin", measure);
    document.addEventListener("focusout", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      document.removeEventListener("focusin", measure);
      document.removeEventListener("focusout", measure);
      document.documentElement.classList.remove("keyboard-visible");
    };
  }, []);
  const path = usePathname(),
    mode = useSearchParams().get("mode");
  return (
    <nav aria-label="Main navigation" className="tabbar">
      {tabs.map(([title, id, Icon]) => {
        const active = id ? mode === id : path === "/";
        return (
          <Link
            href={id ? route(id) : "/"}
            aria-current={active ? "page" : undefined}
            key={title}
          >
            <Icon size={21} aria-hidden />
            <span>{title}</span>
          </Link>
        );
      })}
    </nav>
  );
}
export function Navigation() {
  return (
    <Suspense>
      <Tabs />
    </Suspense>
  );
}
