"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useChain } from "@/lib/chain";
import { errorText, short } from "@/lib/format";

const LINKS = [
  { href: "/", label: "Projects" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/issue", label: "Issue a project" },
];

export function TopBar() {
  const { config, wallets, wallet, connect, disconnect } = useChain();
  const pathname = usePathname();
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  return (
    <header className="topbar">
      <div className="frame">
        <Link href="/" className="brand" aria-label="ContractStage home">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <rect x="0.5" y="0.5" width="25" height="25" fill="none" stroke="#8f6c41" />
            <rect x="6" y="16" width="14" height="5" fill="#1f3a35" />
            <rect x="6" y="10" width="14" height="5" fill="#1f3a35" opacity="0.55" />
            <rect x="6.5" y="4.5" width="13" height="4.5" fill="none" stroke="#1f3a35" strokeDasharray="2 1.5" />
          </svg>
          ContractStage
        </Link>
        <nav className="nav" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <span className="network">Cardano {config.devnet ? "devnet" : config.network}</span>
        {wallet ? (
          <button className="secondary" onClick={disconnect} title={wallet.address}>
            {wallet.name}: {short(wallet.address.replace(/^addr_test1|^addr1/, ""), 6)}
          </button>
        ) : (
          <div style={{ position: "relative" }}>
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              Connect wallet
            </button>
            {open && (
              <div role="menu" className="wallet-menu">
                {wallets.length === 0 && (
                  <p className="muted" style={{ fontSize: "0.875rem", padding: "0.25rem" }}>
                    No Cardano wallet found in this browser. Install Lace or Eternl, set it to {config.network}, and reload.
                  </p>
                )}
                {wallets.map((w) => (
                  <button
                    key={w.id}
                    role="menuitem"
                    className="secondary"
                    onClick={async () => {
                      setProblem(null);
                      try {
                        await connect(w.id);
                        setOpen(false);
                      } catch (e) {
                        setProblem(errorText(e));
                      }
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.icon} alt="" width={20} height={20} />
                    {w.name}
                  </button>
                ))}
                {problem && <p style={{ color: "var(--failed)", fontSize: "0.875rem" }}>{problem}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
