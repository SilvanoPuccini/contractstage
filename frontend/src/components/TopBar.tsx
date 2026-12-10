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
          <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
            <rect x="1" y="17" width="20" height="8" fill="#4a5257" stroke="#1e2326" strokeWidth="1.5" />
            <rect x="1" y="9" width="20" height="8" fill="none" stroke="#2448c8" strokeWidth="1.5" strokeDasharray="4 2" />
            <rect x="1" y="1" width="20" height="8" fill="none" stroke="#8c9290" strokeWidth="1.5" strokeDasharray="1.5 2" />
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
        <span className="network">{config.devnet ? "devnet" : config.network}</span>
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
              <div
                role="menu"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  background: "#f4f5f3",
                  border: "2px solid #1e2326",
                  padding: "0.5rem",
                  minWidth: "14rem",
                  zIndex: 10,
                  display: "grid",
                  gap: "0.4rem",
                }}
              >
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
                    style={{ display: "flex", gap: "0.5rem", alignItems: "center", justifyContent: "flex-start" }}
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
                {problem && <p style={{ color: "#b42318", fontSize: "0.875rem" }}>{problem}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
