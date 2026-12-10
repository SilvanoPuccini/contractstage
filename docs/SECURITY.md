# Security model

ContractStage holds other people's money for months, sometimes years, while a
building goes up. This document says what is protected, whom we trust for
what, how each known attack is stopped, and where the test for it lives. The
protocol itself is specified in [`spec/contractstage.md`](../spec/contractstage.md).

## What is at stake

| Asset | Where it lives | Who may move it |
|---|---|---|
| Investor stablecoin | The project UTxO (the vault) | `Release` (developer **and** verifier, before the milestone deadline) or `Refund` (share holders, after failure) |
| Shares | Investor wallets | Freely transferable; burned only by `Refund` |
| Project NFT | Always in the project UTxO | Burned by `Close` (issuer) once nothing is left to protect |
| Protocol settings (pause, fee, treasury) | contracts-library Settings UTxO | The operator, through the Settings validator |
| Issuer co-signing key | The issuer's backend (the app's `/api/issuer` in the demo) | The issuer |

## Trust assumptions

| Party | Trusted for | Not trusted for |
|---|---|---|
| Operator | Pausing new activity, setting the fee for **future** projects | Touching any vault; blocking refunds; raising the fee of a live project; any fee above 10 % |
| Issuer | KYC (who may invest), creating projects, closing finished ones | Moving funds: the issuer has no path to the vault |
| Developer | Asking for a release | Releasing alone, releasing late, choosing where the money goes |
| Verifier | Confirming a stage was built (with evidence) | Releasing alone |
| Investors | Nothing | — |
| Anyone | Advancing time-based transitions (`CloseRaise`, `MarkFailed`) | Anything else: those transitions move no money |

The verifier is a human oracle. A developer and a verifier who collude can
release a stage that was not built. The protocol limits what they get: one
stage at a time, to the payout address fixed at creation, with a 32-byte
evidence hash recorded on-chain for later legal recourse, and only before the
deadline. Missing a deadline lets anyone fail the project and opens refunds.

## Attacks and how they are stopped

Each line names the Aiken test (`on-chain/validators/project.test.ak`) that
tries the attack and must fail.

### Double satisfaction
A transaction that spends two projects could satisfy both with one output.
The validator requires exactly **one** project input per transaction.
Test: `double_satisfaction_fails`.

### Forged or unauthenticated datum
A project UTxO is only genuine if it holds the NFT named after its own `id`.
The NFT can only be minted by `Create`, which checks the full initial datum, so
a datum sent to the script address by someone else is never treated as a
project. Every continuing output must carry exactly the expected datum.
Tests: `invest_tampering_datum_fails`, `create_sending_nft_elsewhere_fails`,
`release_stealing_nft_fails`, `create_with_counters_not_zero_fails`.

### Uncontrolled minting
The policy mints exactly what the action says and nothing else. `Delegate`
minting requires a project input whose spend validator checks the quantities.
Shares exist only against stablecoin paid into the vault.
Tests: `create_minting_extra_shares_fails`, `invest_minting_more_shares_than_paid_fails`,
`invest_paying_less_than_shares_fails`, `delegate_mint_without_project_input_fails`,
`create_with_own_shares_as_stablecoin_fails`.

### Draining the vault
`Release` pays exactly the milestone amount, split into net payout and fee,
to the addresses in the datum and settings. `Refund` pays the pro-rata part,
rounded down, against burned shares.
Tests: `release_overdraw_fails`, `release_to_wrong_payee_fails`,
`release_skipping_fee_fails`, `refund_overpay_fails`,
`refund_without_burning_shares_fails`, `refund_more_than_outstanding_fails`,
property test `prop_refunds_drain_vault_exactly`.

### Locked funds
A failed project can always be emptied. `MarkFailed` and `Refund` need no
signature and do not read the settings, so neither a pause nor a broken
Settings UTxO can trap investor money.
Tests: `mark_failed_works_while_paused`, `refund_works_while_paused`,
`refund_works_without_settings`, `refund_last_holder_takes_the_rest`.

### Time manipulation
Deadlines are checked against the transaction's validity range, which must lie
**entirely** before (invest, release) or entirely after (fail) the deadline.
An open-ended range is rejected.
Tests: `invest_after_deadline_fails`, `invest_without_upper_bound_fails`,
`release_after_deadline_fails`, `mark_failed_before_deadline_fails`,
`close_raise_before_deadline_without_goal_fails`.

### Fake settings
The Settings UTxO is found by its NFT, whose policy and name are **validator
parameters**, never read from a datum or a redeemer. The fee is copied into
the project at creation and capped at 10 %.
Tests: `fake_settings_reference_fails`, `create_with_wrong_fee_fails`,
`create_with_fee_above_cap_fails`.

### Missing signatures
Tests: `create_without_issuer_fails`, `invest_without_issuer_kyc_fails`,
`release_without_verifier_fails`, `release_without_developer_fails`,
`close_without_issuer_fails`. Script credentials (multisig, DAO) work through
contracts-library's `is_authorized`: `release_with_script_verifier_succeeds`.

### Execution budget
At most 12 milestones and fixed-size evidence keep every transaction well
inside the limits. Tests: `create_with_too_many_milestones_fails`,
`create_with_max_milestones_succeeds`, `release_with_oversized_evidence_fails`.

## Adversarial property tests

The unit tests above check one hand-picked transaction each. On top of them,
`on-chain/validators/attacks.test.ak` holds **33 property tests** that throw
randomly generated transactions at the validator: random projects (1 to 12
milestones, amounts up to 10^12, any fee up to the 10 % cap, any milestone in
progress) and a random attack size.

- **26 attacks**, each of which must be rejected for every sample:
  - release: overdraw, diverted payout, skimmed fee, missing signatures,
    late, tampered datum, wrong status, double satisfaction (8);
  - invest: underpaid, over-minted shares, draining the vault, over the goal,
    without the issuer, extra mint, late, tampered datum, wrong status (9);
  - refund: overpaid, burning fewer shares, more than outstanding, tampered
    datum, wrong status (5);
  - mark as failed: early, draining the vault, tampered datum (3);
  - close the raise early (1).
- **7 honest twins**, built from the same generators, each of which must be
  accepted for every sample. Most attacks are an honest transaction with one
  number moved, so a rejection always comes from the attack and never from a
  broken fixture.

`just test` runs 100 samples per property. With the refund property in
`project.test.ak`, `aiken check -m prop_` makes 3,400 checks with no
failures. For a deeper run: `aiken check -m prop_ --max-success 2000`.

## The issuer's co-signing desk

The issuer's key authorizes three actions on-chain: `Create`, `Invest` and
`Close`. The desk exists for one of them, the KYC gate on `Invest`, so it must
never sign anything else. A naive desk that signed "anything paying into the
project address" would let an attacker create a project in the issuer's name.

`frontend/src/lib/issuer-policy.ts` signs only when the transaction:

1. asks for the issuer's signature;
2. spends nothing locked by the issuer's key, as input or collateral;
3. has no withdrawals and no certificates;
4. spends exactly one project;
5. mints only project shares, in positive amounts, under the project policy
   (no NFT mint or burn, no share burn, no other policy);
6. pays back into the project address;

and the investor's address passes KYC (`KYC_ALLOWLIST`, or every address on a
test network). Tests: `frontend/src/lib/issuer-policy.test.ts`, including a
forged `Create` and a `Close`, and `frontend/src/lib/issuer-shape.test.ts`,
which reads a real preprod investment made from the web app. A forged `Create`
naming the desk's key as issuer was also sent to the running desk on preprod:
it refused with "An investment spends exactly one project".

The desk returns a witness only; it never builds, submits or pays for a
transaction. In production it runs in the issuer's own infrastructure behind
its KYC registry, with its key in an HSM.

## Off-chain and front end

- The chain API key stays on the server: the browser talks to the app's
  `/api/chain` route, which forwards only the read and submit endpoints the
  app uses.
- Wallet keys never leave the person's CIP-30 wallet. The app builds unsigned
  transactions and asks the wallet to sign them.
- Every role check in the UI is a convenience. The validator enforces the
  same rules.

## Known limits

- The verifier is trusted to tell the truth (see above).
- contracts-library is pre-release (v0.x) and not audited; its Aiken and npm
  versions are pinned together.
- This code has not had an external audit. It runs on preprod with a test
  stablecoin that has no value.
