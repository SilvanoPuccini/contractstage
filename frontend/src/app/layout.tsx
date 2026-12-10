import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { TopBar } from "@/components/TopBar";
import { ChainProvider } from "@/lib/chain";
import { publicConfig } from "@/lib/server-config";

export const metadata: Metadata = {
  title: "ContractStage",
  description: "Construction trusts on Cardano: money held on-chain and released stage by stage.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const config = publicConfig();
  return (
    <html lang="en">
      <body>
        <ChainProvider config={config}>
          <TopBar />
          <main>
            <div className="frame">{children}</div>
          </main>
          <footer>
            <div className="frame">
              <span className="mark">ContractStage</span>
              <span>
                Construction trusts on Cardano {config.network}
                {config.devnet ? " (local devnet)" : ""}. tUSD is a test stablecoin with no value.
              </span>
            </div>
          </footer>
        </ChainProvider>
      </body>
    </html>
  );
}
