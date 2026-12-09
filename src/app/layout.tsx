import type { Metadata, Viewport } from "next";
import { Navigation } from "@/components/navigation";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F9EFE5",
};
import { DeviceReady } from "@/components/device-ready";

export const metadata: Metadata = {
  title: { default: "Offline Billing", template: "%s | Offline Billing" },
  description: "Local GST billing workspace for chemical sales.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body>
        <Navigation />
        <main className="app-main">
          <DeviceReady>{children}</DeviceReady>
        </main>
      </body>
    </html>
  );
}
