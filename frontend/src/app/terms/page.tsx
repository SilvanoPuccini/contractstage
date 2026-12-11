import type { Metadata } from "next";
import Link from "next/link";

import styles from "@/components/legal.module.css";

export const metadata: Metadata = { title: "Terms of use · ContractStage" };

export default function Terms() {
  return (
    <article className={styles.legal}>
      <p className="label">Legal</p>
      <h1>Terms of use</h1>
      <p className={styles.updated}>Last updated 11 December 2026</p>

      <p className={styles.lead}>
        <span className="notranslate name" translate="no">
          ContractStage
        </span>{" "}
        is a pilot. It runs on Cardano&apos;s test network (preprod), where tUSD is a test dollar with no value. By using
        this site you accept the terms below.
      </p>

      <h2>What this site is</h2>
      <p>
        A web application for construction trusts on Cardano: it shows projects, lets a connected wallet invest in
        them, and lets developers, inspectors and investors take the actions the trust allows. The trust is a public
        smart contract; the site only builds transactions that your wallet signs.
      </p>

      <h2>Nothing here is an offer</h2>
      <ul>
        <li>The projects, figures and photographs are illustrative. No real building is being financed.</li>
        <li>
          Nothing on this site is an offer of securities, investment advice or a promise of return. A real offering
          would be made by a regulated issuer, under its own documents and the law of its country.
        </li>
        <li>Do not send real assets to any address shown here.</li>
      </ul>

      <h2>Your wallet, your keys</h2>
      <p>
        You connect your own Cardano wallet and sign every transaction yourself. We never see or hold your keys or
        recovery phrase and cannot move, freeze or recover your assets. Transactions on Cardano are final once
        confirmed.
      </p>

      <h2>The smart contract</h2>
      <p>
        The trust&apos;s rules are enforced by an open-source validator that has been tested but not independently
        audited. It is provided as is, without warranty of any kind. Read how it works in the{" "}
        <Link href="/#how">overview</Link> before you use it.
      </p>

      <h2>Approval of investors</h2>
      <p>
        Every investment is co-signed by the issuer, which in a real offering checks the investor&apos;s identity
        first. In this pilot the issuer approves every wallet on the test network.
      </p>

      <h2>Availability and changes</h2>
      <p>
        The site may change, pause or stop at any time, and the test network may be reset by its operators. We may
        update these terms; the date above shows the latest version.
      </p>

      <h2>Liability</h2>
      <p>
        To the extent the law allows, we are not liable for any loss arising from the use of this pilot, the test
        network or the wallets and services it connects to.
      </p>
    </article>
  );
}
