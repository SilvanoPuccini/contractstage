import "@fontsource-variable/bricolage-grotesque/wght.css";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Mark } from "@/components/Logo";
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
              <div className="lead">
                <span className="mark">
                  <Mark size={44} />
                  ContractStage
                </span>
                <p>Construction trusts on Cardano. The money waits on-chain and is paid one inspected stage at a time.</p>
              </div>
              <p className="wordmark" aria-hidden="true">
                ContractStage
              </p>
              <div className="fine">
                <span>
                  Running on Cardano {config.network}
                  {config.devnet ? " (local devnet)" : ""}. tUSD is a test stablecoin with no value.
                </span>
                <span>Images are illustrative, not photographs of the sites.</span>
              </div>
            </div>
          </footer>
        </ChainProvider>
      </body>
    </html>
  );
}
