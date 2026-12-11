"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Mark } from "@/components/Logo";
import { useChain } from "@/lib/chain";
import { errorText, short } from "@/lib/format";

const LINKS = [
  { href: "/projects", label: "Projects" },
  { href: "/#how", label: "How it works" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/issue", label: "Issue a project" },
];

export function TopBar() {
  const { config, wallets, wallet, connect, disconnect } = useChain();
  const pathname = usePathname();
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // On pages that open on a full-bleed picture the bar floats over it.
  const over = pathname === "/" || pathname.startsWith("/projects");
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    if (!over) return;
    const check = () => setSolid(window.scrollY > 24);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [over]);

  return (
    <header className={over ? (solid ? "topbar over solid" : "topbar over") : "topbar"}>
      <div className="frame">
        <Link href="/" className="brand notranslate" translate="no" aria-label="ContractStage home">
          <Mark size={38} />
          ContractStage
        </Link>
        <nav className="nav" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href || (l.href === "/projects" && pathname.startsWith("/projects/")) ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <span className="network">Cardano {config.devnet ? "devnet" : config.network}</span>
        {wallet ? (
          <button className="secondary wallet" onClick={disconnect} title={wallet.address}>
            {wallet.name}: {short(wallet.address.replace(/^addr_test1|^addr1/, ""), 6)}
          </button>
        ) : (
          <div style={{ position: "relative" }}>
            <button className="wallet" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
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
