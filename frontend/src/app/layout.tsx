import "@fontsource-variable/bricolage-grotesque/wght.css";
import "@fontsource-variable/inter/wght.css";
import "./globals.css";

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Mark } from "@/components/Logo";
import { Motion } from "@/components/Motion";
import { TopBar } from "@/components/TopBar";
import { ChainProvider } from "@/lib/chain";
import { publicConfig } from "@/lib/server-config";

export const metadata: Metadata = {
  title: "ContractStage",
  description: "Construction trusts on Cardano: money held on-chain and released stage by stage.",
};

export const dynamic = "force-dynamic";

// Browser page translators replace text nodes behind React's back; when React
// later removes or inserts next to one of them, the DOM call throws and the whole
// page goes blank. Ignore those two calls when the node has already moved.
const TRANSLATOR_GUARD = `(function(){if(typeof Node!=="function")return;var r=Node.prototype.removeChild;Node.prototype.removeChild=function(c){if(c.parentNode!==this)return c;return r.apply(this,arguments)};var i=Node.prototype.insertBefore;Node.prototype.insertBefore=function(n,ref){if(ref&&ref.parentNode!==this)return n;return i.apply(this,arguments)}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  const config = publicConfig();
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: TRANSLATOR_GUARD }} />
      </head>
      <body>
        <ChainProvider config={config}>
          <TopBar />
          <Motion />
          <main>
            <div className="frame">{children}</div>
          </main>
          <footer>
            <div className="frame">
              <div className="lead">
                <span className="mark notranslate" translate="no">
                  <Mark size={44} />
                  ContractStage
                </span>
                <p>Construction trusts on Cardano. The money waits on-chain and is paid one inspected stage at a time.</p>
              </div>
              {/* The name across the full width, fitted by the drawing itself so it is never cut. */}
              <svg className="wordmark notranslate" viewBox="0 0 1000 178" aria-hidden="true">
                <text x="2" y="138" textLength="996" lengthAdjust="spacingAndGlyphs">
                  ContractStage
                </text>
              </svg>
              <div className="fine">
                <span>
                  Running on Cardano {config.network}
                  {config.devnet ? " (local devnet)" : ""}. tUSD is a test stablecoin with no value.
                </span>
                <span>Images are illustrative, not photographs of the sites.</span>
                <nav className="legal-links" aria-label="Legal">
                  <Link href="/terms">Terms of use</Link>
                  <Link href="/privacy">Privacy</Link>
                </nav>
              </div>
            </div>
          </footer>
        </ChainProvider>
      </body>
    </html>
  );
}
