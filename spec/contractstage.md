# ContractStage protocol

ContractStage is a tokenized construction trust. Investors fund a building
project in a stablecoin; the money sits in an on-chain vault and is released
one milestone at a time, only when the developer **and** an independent
verifier sign. If a milestone is missed, anyone can mark the project as failed
and every investor can take back a pro-rata share of what is left.

What the chain guarantees is the **flow of funds**. Legal title, KYC records
and the trust agreement stay off-chain with the regulated issuer.

## Actors

| Actor | Role | Credential |
|---|---|---|
| Operator | Runs the platform; manages the global Settings (pause, fee, treasury); receives fees | Settings owner (contracts-library) |
| Issuer | Regulated trustee. Creates projects, co-signs every investment (KYC gate), closes projects | `Credential` in the datum |
| Developer | Builds; requests milestone releases | `Credential` in the datum |
| Verifier | Independent architect / notary; co-signs every release | `Credential` in the datum |
| Investor | Invests, holds and transfers shares, claims refunds | Any wallet |
| Anyone | Triggers transitions that only depend on time | — |

A `Credential` is either a key (authorized by a signature) or a script
(authorized by running as a withdraw-0 in the same transaction), through
`contracts_library/authorization.is_authorized`. So the issuer or the verifier
can be a multisig, a DAO or a smart wallet without changing this protocol.

## Assets

- **Project NFT**: policy = `project` script hash, name = `"N" ++ id`. Exactly
  one per project, always in the project UTxO until `Close` burns it. It
  authenticates the datum.
- **Shares**: same policy, name = `"S" ++ id`. Fungible; 1 share = 1 stablecoin
  unit invested. Minted on `Invest`, burned on `Refund`.
- **Stablecoin**: any native asset chosen at creation (`stable_policy`,
  `stable_name`). USDCx on mainnet; the test token `tUSD` on devnet and preprod.
- `id = blake2b_224(seed.transaction_id ++ big_endian_2_bytes(seed.output_index))`,
  where `seed` is the UTxO consumed at creation. A fixed byte layout (not CBOR)
  so the off-chain code derives the same id without a CBOR encoder; both sides
  are checked against the same test vectors.

## Global settings

Stored in the contracts-library Settings UTxO (`settings_typed`), read as a
reference input and located by its NFT, which is a **validator parameter**
(never taken from a datum or redeemer):

```
ContractStageSettings { params: Params { pause_protocol: Bool, fee_bps: Int, treasury: Address } }
```

`fee_bps` is copied into each project's datum at creation, so the fee
investors see is the fee that applies; later changes only affect new projects.
It is capped at 10 % (`max_fee_bps = 1000`) whatever the settings say.

## Validator `project(settings_policy, settings_token_name)`

One multi-purpose validator: its hash is the minting policy (NFT and shares)
and the payment credential of every project UTxO.

### Datum `ProjectDatum`

| Field | Meaning |
|---|---|
| `id` | Project id (see Assets) |
| `issuer`, `developer`, `verifier` | Credentials |
| `payout` | Address that receives released funds (the project's spending account) |
| `stable_policy`, `stable_name` | The stablecoin |
| `goal` | Amount to raise; equals the sum of milestone amounts |
| `raise_deadline` | Last moment to invest (POSIX ms) |
| `milestones` | `[{ amount, deadline }]`, 1 to 12 items, deadlines strictly increasing after `raise_deadline` |
| `fee_bps` | Platform fee on each release, fixed at creation |
| `next` | Index of the next milestone to release |
| `raised` | Total invested (never decreases) |
| `shares` | Shares outstanding |
| `status` | `Raising` \| `Building` \| `Failed` \| `Completed` |
| `evidence` | 32-byte hash of the documents of the last released milestone |

### State machine

```mermaid
stateDiagram-v2
    [*] --> Raising: Create (issuer)
    Raising --> Raising: Invest (investor + issuer KYC)
    Raising --> Building: CloseRaise (goal met)
    Raising --> Failed: CloseRaise (deadline passed, goal not met)
    Building --> Building: Release (developer + verifier)
    Building --> Completed: Release of the last milestone
    Building --> Failed: MarkFailed (milestone deadline passed)
    Failed --> Failed: Refund (burn shares)
    Failed --> [*]: Close (no shares left)
    Completed --> [*]: Close
```

### Mint redeemer

- `Create { seed }`: `seed` is spent; mints exactly one NFT `"N" ++ id` and
  nothing else under the policy; exactly one output at the script, holding
  only the NFT plus ADA, with a valid new datum (`id` matches, `goal > 0`,
  milestones sum to `goal`, every amount `> 0`, deadlines ordered, at most 12
  milestones, `fee_bps` equal to the settings and `<= 1000`, stablecoin is a
  native asset other than our own policy, counters at zero, `status = Raising`,
  no evidence); signed by the issuer; protocol not paused.
- `Delegate`: a project UTxO is spent in the same transaction. That UTxO's
  spend validator checks the exact quantities minted or burned.

### Spend redeemer

Common to every action: exactly **one** project input per transaction (no
double satisfaction between projects); the input holds the NFT of its datum's
`id`; the policy mints exactly what the action says, and nothing else. Where
the project continues, there is exactly one output at the script: same address,
exactly the expected non-ADA value, at least the same ADA, no reference script,
and exactly the expected datum.

| Action | Requires | Effect |
|---|---|---|
| `Invest { amount }` | `Raising`; not paused; `amount > 0`; `raised + amount <= goal`; validity range entirely before `raise_deadline`; issuer authorized | vault `+amount`; mint `amount` shares; `raised` and `shares` `+amount` |
| `CloseRaise` | `Raising`; no mint | if `raised = goal` → `Building`; else, validity range entirely after `raise_deadline` → `Failed` |
| `Release { evidence }` | `Building`; not paused; developer **and** verifier authorized; `evidence` is 32 bytes; validity range entirely before `milestones[next].deadline`; no mint | vault `-amount`; `payout` receives `amount - fee`, `treasury` receives `fee = amount × fee_bps / 10000` (rounded down); `next + 1`; `evidence` recorded; `Completed` after the last milestone |
| `MarkFailed` | `Building`; validity range entirely after `milestones[next].deadline`; no mint | `Failed` |
| `Refund { amount }` | `Failed`; `0 < amount <= shares`; burn exactly `amount` shares | vault `- amount × vault / shares` (rounded down); `shares - amount` |
| `Close` | issuer authorized; `Completed`, or `Failed` with `shares = 0`; burn the NFT | no project output |

**Pause** stops `Create`, `Invest` and `Release`. It never stops `MarkFailed`
or `Refund`, and those two do not even read the settings: the operator cannot
hold investors' money hostage, and a broken Settings UTxO cannot lock funds.

## Test stablecoin `tusd` (devnet and preprod only)

A parameterless minting policy that lets anyone mint or burn any amount of one
asset name, `"tUSD"`. It has no value and is **not part of the protocol**: the
`project` validator only knows the stablecoin a project names in its datum
(`stable_policy`, `stable_name`). It exists so a demo investor can get
"stablecoins" without a faucet. On mainnet a project names a real, regulated
stablecoin; the off-chain library refuses to mint tUSD on mainnet.

## Off-chain transactions (`off-chain/src/contract.ts`)

Every builder returns an unsigned transaction. Required signatures are added
as `required_signers` (Mesh `guard.pubKey`), so a missing co-signature is
visible before submission (`built.missing`).

| Builder | Spends | Mints | Outputs | Reference inputs | Signers | Validity |
|---|---|---|---|---|---|---|
| `create` | a payer UTxO (seed) | NFT `+1` (`Create`) | project UTxO: 5 ADA + NFT, initial datum | Settings | issuer | — |
| `invest` | project (`Invest`) | shares `+amount` (`Delegate`) | project + `amount` stablecoin | Settings | investor (payer), issuer | until `raise_deadline` − 5 s |
| `closeRaise` | project (`CloseRaise`) | — | project | — | payer | after `raise_deadline` if not funded |
| `release` | project (`Release`) | — | project − milestone; payout `net`; treasury `fee` | Settings | developer, verifier | until the milestone deadline − 5 s |
| `markFailed` | project (`MarkFailed`) | — | project | — | payer | after the milestone deadline |
| `refund` | project (`Refund`) | shares `−amount` (`Delegate`) | project − refund (the refund goes to the payer's change) | — | share holder (payer) | — |
| `close` | project (`Close`) | NFT `−1` (`Delegate`) | — | — | issuer | — |
| `mintTestUsd` | — | tUSD `+amount` | — | — | payer | — |

The devnet test (`off-chain/src/contract.integration.test.ts`) runs these with
four separate wallets (issuer, developer, verifier, investor): a project
completed end to end with the fee paid to the treasury, a project whose first
milestone is missed and that is failed, refunded and closed **while the
protocol is paused**, and an investment rejected while paused.

## Invariants

1. Money only leaves the vault through `Release` (to `payout` and `treasury`,
   with both signatures, before the milestone deadline) or through `Refund`
   (pro-rata, against burned shares).
2. While `Raising`, `vault = raised = shares`. While `Failed`,
   `vault <= shares`.
3. A failed project can always be emptied: refunding every holder drains the
   vault exactly, nobody receives more than their pro-rata part, and nothing
   needs a signature or the settings (property test
   `prop_refunds_drain_vault_exactly`).
4. Shares exist only against stablecoin paid into the vault.
5. The project NFT never leaves the script address; it is burned by `Close`.
6. Every transaction on a project stays well inside the execution budget
   (at most 12 milestones, fixed-size evidence).

## Residual risks

- The verifier is a human oracle: a bribed verifier plus the developer can
  release a milestone that was not built. Mitigations: two signatures, evidence
  hash on-chain, deadlines with automatic failure, and the issuer's legal
  liability. Off-chain recourse is outside this protocol.
- The issuer's KYC co-signing key lives in a backend service. Since that key
  also authorizes `Create` and `Close`, the service must co-sign investments
  only; its signing policy is `frontend/src/lib/issuer-policy.ts` (see
  [`docs/SECURITY.md`](../docs/SECURITY.md)).
- contracts-library is pre-release (v0.x) and not audited.
