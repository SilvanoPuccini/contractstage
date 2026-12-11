import type { Metadata } from "next";

import styles from "@/components/legal.module.css";

export const metadata: Metadata = { title: "Privacy · ContractStage" };

export default function Privacy() {
  return (
    <article className={styles.legal}>
      <p className="label">Legal</p>
      <h1>Privacy</h1>
      <p className={styles.updated}>Last updated 11 December 2026</p>

      <p className={styles.lead}>
        There are no accounts on{" "}
        <span className="notranslate name" translate="no">
          ContractStage
        </span>
        : no sign-up, no password, no profile. Your Cardano wallet is how you take part, and this page explains the
        little information that passes through the site.
      </p>

      <h2>What a blockchain makes public</h2>
      <p>
        Wallet addresses and every transaction you sign (investments, payments to the site, refunds) are written to
        Cardano&apos;s public ledger. Anyone can read them, and they cannot be changed or erased, by us or anyone else.
        Do not put personal information in a project&apos;s name or evidence.
      </p>

      <h2>What the site handles</h2>
      <ul>
        <li>
          <strong>Your wallet address</strong>, read from your wallet when you connect it, to build your transactions
          and show your shares. It is not stored on our servers.
        </li>
        <li>
          <strong>Investments to co-sign.</strong> The transaction is sent to the issuer&apos;s service, which checks
          it and adds its signature. The service keeps no record of it beyond standard request logs.
        </li>
        <li>
          <strong>Chain queries.</strong> Our server reads the chain through a data provider (Demeter, compatible with
          Blockfrost). The provider sees our server&apos;s requests, not your IP address.
        </li>
        <li>
          <strong>Projects you issue</strong>: their name, place and stage names are saved in your own browser (local
          storage) so this browser can show them. Clear your browser&apos;s site data to remove them.
        </li>
        <li>
          <strong>Hosting logs.</strong> The site is hosted on Vercel, which records technical request data such as IP
          addresses for security and operation, under its own privacy policy.
        </li>
      </ul>

      <h2>What we do not do</h2>
      <p>
        No advertising, no analytics, no tracking cookies and no sale of data. In this pilot we collect no identity
        documents. In a real offering, the regulated issuer would verify investors under its own privacy notice.
      </p>

      <h2>Your choices</h2>
      <p>
        You can use every public page without connecting a wallet, and disconnect it at any time from the top bar.
        Information already on the blockchain stays there by design.
      </p>
    </article>
  );
}
