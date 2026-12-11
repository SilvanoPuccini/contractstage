# ContractStage

**Money for a building, released stage by stage.**

ContractStage is a tokenized construction trust on Cardano. Investors fund a
building project in a stablecoin. The money waits in an on-chain vault and is
paid to the developer one construction stage at a time, only when the
developer **and** an independent verifier (an architect or a notary) both sign
before that stage's deadline. If a stage is missed, anyone can stop the
project, and every investor takes back their share of what is left. Nobody,
including the platform, can move the money any other way.

Live on preprod: **https://contractstage.vercel.app**. Pitch deck: [`docs/pitch.pdf`](docs/pitch.pdf) (Spanish: [`docs/pitch-es.pdf`](docs/pitch-es.pdf)). Security model: [`docs/SECURITY.md`](docs/SECURITY.md).

**Status at submission (13 Dec 2026):** complete on preprod. The validator
covers the whole life of a project (raise, stage releases, failure, refunds,
close), `just build` and `just test` pass (unit tests plus devnet end-to-end
tests), four demo projects run on preprod, one per state, and the web app
lets anyone browse them, invest with a CIP-30 wallet and claim a refund. What
comes next is in the [Roadmap](#roadmap).

Built for the Cardano DevEx Hackathon (Always True + IOG) with
[`cardano-init`](https://github.com/input-output-hk/cardano-init) and IOG's
[contracts-library](https://github.com/input-output-hk/contracts-library).

## Team

| Name | Role | GitHub |
|---|---|---|
| Silvano Puccini | Full-stack developer: design, contracts, off-chain, frontend | [@SilvanoPuccini](https://github.com/SilvanoPuccini) |

## Run it

Requirements: [Node.js](https://nodejs.org) 22+, [Aiken](https://aiken-lang.org) 1.1.x,
[just](https://just.systems) 1.40+, and for the devnet tests
[Yaci DevKit](https://devkit.yaci.xyz) (Docker).

```bash
cp frontend/.env.example frontend/.env.local   # then set DEMETER_API_KEY or BLOCKFROST_PROJECT_ID (preprod)
just frontend                                  # http://localhost:3000
```

`just frontend` builds the validators and the off-chain library, then starts
the web app against **preprod**. The app needs one preprod API key, kept on
the server: a [Demeter](https://demeter.run) key (`DEMETER_API_KEY`) or a
[Blockfrost](https://blockfrost.io) project id (`BLOCKFROST_PROJECT_ID`). Use a
CIP-30 wallet (Lace, Eternl) set to preprod with a little test ADA from the
[faucet](https://docs.cardano.org/cardano-testnets/tools/faucet). The
Portfolio page mints free test tUSD.

To invest from your own wallet, the issuer has to co-sign (the KYC gate). For
the demo, set `ISSUER_MNEMONIC` in `frontend/.env.local` to the wallet that
issued the projects (see [`frontend/.env.example`](frontend/.env.example)), or
issue your own project from the **Issue a project** page: the issuer of a
project can invest in it without a desk.

```bash
just build    # validators, off-chain library, web app
just test     # Aiken tests, off-chain unit tests, web app typecheck + tests, devnet end-to-end
just clean
```

`just test` starts a local Yaci devnet and runs the full life cycle with four
separate wallets (issuer, developer, verifier, investor).

## How it works

```
Create ──► Raising ──Invest (investor + issuer KYC)──► Raising
              │
              ├─ CloseRaise, goal met ─────► Building ──Release (developer + verifier)──► … ──► Completed ──Close──► burned
              │                                 │
              └─ CloseRaise, deadline missed ─► Failed ◄── MarkFailed (anyone, after a missed stage deadline)
                                                  │
                                                  └─ Refund (any share holder, pro rata) … ──Close──► burned
```

- One **project UTxO** per building: it holds the stablecoin vault, an NFT
  that authenticates it, and a datum with the goal, the stages (amount +
  deadline), who signs what, and the fee.
- Investors receive **shares** (a fungible token, 1 share = 1 stablecoin
  unit invested). Shares are transferable; a refund burns them.
- Each release pays `amount × (1 − fee)` to the developer's payout address
  and the fee to the platform treasury, in the same transaction, and records a
  32-byte hash of the evidence (inspection report, photos) on-chain.
- Global parameters (emergency pause, fee for new projects, treasury) live in a
  contracts-library **Settings** UTxO. A pause stops new projects,
  investments and releases. It never stops failing a project or refunding.

The full protocol, with every rule the validator enforces, is in
[`spec/contractstage.md`](spec/contractstage.md). The threat model and the test
behind each defense are in [`docs/SECURITY.md`](docs/SECURITY.md).

## The web app

Live at **https://contractstage.vercel.app**, code in [`frontend/`](frontend/).

### Why it looks like a sales suite

The people who put money into a building off plan are used to buying from a
developer's showroom: large photographs, a walk-through film, plans and a
delivery date. A trust that asks them to connect a wallet has to feel at least
as serious as that, or it loses them before they read how the money is
protected. So the site borrows the language of premium real estate (night
tones, one gold accent, generous type, a film of a finished tower) and puts
the chain's guarantees inside it: every figure on the page is read from the
trust on Cardano, not written into a brochure.

### What each page does

| Page | For | What it shows and does |
|---|---|---|
| Home (`/`) | Investors and developers | What ContractStage is: an opening film, a strip of live facts, how the trust works, the four on-chain guarantees, one open project up close, an **investment calculator**, a call to developers, and questions and answers |
| Projects (`/projects`) | Investors | Every project offered, read live from its trust: one numbered panel each with its photographs, progress and stage table (amount, deadline, paid / in progress / planned / stopped) |
| Project (`/projects/[id]`) | Investors, developer, inspector | Photographs, the stages with the evidence hash of each paid stage, the vault, and the actions the connected wallet is allowed to take: invest (co-signed by the issuer), release a stage (developer and inspector), mark as failed after a missed deadline (anyone), refund (share holders) |
| Portfolio (`/portfolio`) | Investors | The shares the wallet holds in each project and free test tUSD on preprod |
| Issue a project (`/issue`) | Developers and issuers | A form that sets the goal, the stages and their deadlines, the inspector and the payout address, and creates the project on-chain |

The calculator takes a project and an amount and shows the shares received,
the part of the project they represent, what each stage pays to the site, and
what would come back if the site stopped before each stage. It uses the
off-chain library's `refundAmount` and `milestoneFee`, which round exactly as
the validator does.

### How it is built

- **No database.** The chain is the record. The browser reads projects through
  a narrow proxy (`/api/chain`) that keeps the API key on the server and only
  forwards the endpoints the app uses. Transactions are built in the browser
  with the off-chain library and signed in the person's CIP-30 wallet (Lace,
  Eternl): the wallet is the login.
- **The issuer desk** (`/api/issuer`) is the only part that signs on the
  server: it adds the issuer's KYC co-signature to an investment after
  checking that the transaction does nothing else (see
  [`frontend/src/lib/issuer-policy.ts`](frontend/src/lib/issuer-policy.ts) and
  its tests).
- **Motion with restraint.** The opening film plays on its own under a floor
  plan whose lines draw themselves once, and folds into a card as the page
  scrolls on. Project photographs are uncovered by a curtain and then follow
  one another like stories; progress bars fill as they appear; the closing
  photograph moves slower than the page. All of it uses
  [`motion`](https://motion.dev) (`animate`, `inView`, `scroll`) on HTML that is
  already complete: every word is readable without JavaScript, nothing starts
  invisible, and with reduced motion or data saving the page stays still.
- **Type and mark.** Bricolage Grotesque for headlines, Inter for text and
  figures, and Bodoni Moda for the CS initials of the mark, drawn as outlines
  around an art deco tower so the logo never waits on a font.
- Responsive down to 360 px, keyboard focus visible, contrast checked against
  the dark ground.

## Business case

### The problem
Buying a flat "off plan" (*en pozo*) is one of the main ways Latin American
families save in hard currency, and it runs on blind trust. The developer
receives the money up front; investors cannot see how it is spent, works stall
when the money runs out, and getting it back means years in court. Even the
regulated vehicle, a construction trust (*fideicomiso*), reports on paper,
after the fact.

### Who pays, and how we earn
- **Developers pay a fee on each released stage** (2 % in the demo, set in
  Settings, capped at 10 % by the validator). We only earn when the building
  advances, which is exactly what investors want too. The fee is paid on-chain,
  in the same transaction as the release, to the treasury.
- **Regulated issuers** (trust companies, tokenization platforms) pay for the
  software they run on top: the KYC co-signing desk, reporting, and project
  set-up. *Assumption to validate with pilots: a monthly subscription per
  issuer.*
- **Investors pay nothing to enter.** They buy into the works at cost, without
  the developer's margin, in a dollar stablecoin, with a live view of the
  vault and an automatic refund of the unspent money if the works stop.

Example: a USD 2 million project released in full pays USD 40,000 in fees at
2 %, spread over the construction period. *(Illustrative; real fee levels
depend on the issuer agreement.)*

### Why now
- **Regulation exists.** Argentina's securities regulator (CNV) opened a
  tokenization regime in 2025 (RG 1069) covering financial trusts and closed
  real-estate funds, and widened it in 2026; the first real-estate projects
  have been tokenized under it.
  ([Infobae](https://www.infobae.com/economia/2025/06/13/la-cnv-reglamento-la-tokenizacion-de-activos-en-que-casos-podra-utilizarse/),
  [Ámbito](https://www.ambito.com/real-estate/revolucion-blockchain-que-medida-la-cnv-impulsa-la-tokenizacion-inmobiliaria-y-como-invertir-esta-herramienta-n6162430))
- **A dollar on Cardano.** Circle's USDCx reached Cardano in 2026, so a
  construction budget in dollars can finally live on-chain.
  ([Crowdfund Insider](https://www.crowdfundinsider.com/2026/03/264455-circle-launches-usdcx-on-cardano-via-xreserve-integration/))
- **An empty niche.** Cardano has no live real-estate RWA protocol with
  meaningful value locked, and real-world assets are one of the gaps the
  ecosystem's own DeFi assessment points at.
- **Revenue from the real world.** Fees come from construction progress, not
  from ADA speculation or trading volume, so the business does not depend on
  the market cycle.

### Competition
Traditional trusts (paper reporting, no automatic refund), public offerings on
an exchange (expensive for small developers), and tokenized rentals such as
RealT or Lofty (finished buildings in the US). ContractStage focuses on the
riskiest and most common moment, **construction**, in Latin America.

### Roadmap
ContractStage does not replace real-estate law or the legal trust: it
automates the audit and cuts off the diversion of funds. The next steps make
it fit how construction trusts work today.

1. **Fractional model (Q1 2027).** A minimum ticket per project, and a
   pro-rata payout of the sale proceeds when the building is sold. The payout
   reuses the refund code path that already exists: burn `k` shares, take
   `k / shares` of the vault.
2. **Cost overruns (Q2 2027).** A top-up round when costs rise, approved by
   the investors, as a construction trust does today.
3. Pilot with one regulated issuer on preprod, then mainnet with USDCx.
4. A **construction account** for released money: a contracts-library Smart
   wallet that can only pay approved suppliers (`full_recipient_allow_list`).
5. Rental income distribution to share holders, and a secondary market among
   verified investors.
6. External audit before mainnet.

## Deployed on preprod

Seeded on 2026-12-10 with four separate wallets. Machine-readable record: [`off-chain/deployments/preprod.json`](off-chain/deployments/preprod.json); Settings instance: [`off-chain/settings.preprod.json`](off-chain/settings.preprod.json).

| What | Value |
|---|---|
| `project` validator: script hash = minting policy id (NFT + shares) | `809469496d39b73557cf8e1594313f002447072ea7fb22ae0633024f` |
| `project` script address (every vault) | [`addr_test1wzqfg62fd5umwd2he78pt9p38uqzg3c896nlkg4wqcesyncqkf78p`](https://preprod.cardanoscan.io/address/addr_test1wzqfg62fd5umwd2he78pt9p38uqzg3c896nlkg4wqcesyncqkf78p) |
| contracts-library Settings NFT policy id (validator parameter) | `acb27987e751f93f7432195cdc1539d03a9901695364204e0db08a9b` |
| Settings token name | `73657474696e6773` ("settings") |
| Settings script address | [`addr_test1wzkty7v8uaglj0m5xgv4ehq488gr4xgpd9fkggzwpkcg4xc5hexpt`](https://preprod.cardanoscan.io/address/addr_test1wzkty7v8uaglj0m5xgv4ehq488gr4xgpd9fkggzwpkcg4xc5hexpt) |
| Settings launch transaction | [`4ed5110a6b…`](https://preprod.cardanoscan.io/transaction/4ed5110a6b55751a5bd9f0b31a0895506f6644f850024a67410b5b30b3dcc94c) |
| `tusd` test stablecoin policy id | `ae1eb19a032bf06305436df438d6fc440f6a9c005f52bb7ed335d74e` (asset name `tUSD`) |

Demo projects, one per state:

| Project | State | Transactions |
|---|---|---|
| **Altos del Río — Tower B**, Rosario, Santa Fe<br>`5ac9fb8680afd4ab853945eb56eedecfe272529f69d037fd0d7c54ba` | Raising: 42,500 tUSD seeded, plus 2,000 invested from the web app through the issuer desk | create [`e7ea92f4bf…`](https://preprod.cardanoscan.io/transaction/e7ea92f4bfacfc3c4894695275615c4329151641fb84fbfb036d0b717bc03055)<br>invest 42500 [`ab74f3cfe7…`](https://preprod.cardanoscan.io/transaction/ab74f3cfe7dd713465d8b503fd8cb602277b67ff7a216e9a50537033333ea2dc)<br>web app invest 1500 [`0081723755…`](https://preprod.cardanoscan.io/transaction/0081723755e550350f7508bc308e9f3eaaacfac01093499f49f95b03265ae5d7)<br>web app invest 500 [`6536202bba…`](https://preprod.cardanoscan.io/transaction/6536202bba311b2bc4f0fa531be6995108f5e6851bd22a4766105407d7adf139) |
| **Casa Nogal — 8 townhouses**, Córdoba, Córdoba<br>`4774528a038896e811204ce76fbaf8a13aaba88712afcdff9d60dacd` | Building: stage 1 of 3 released | create [`1fd5290cd1…`](https://preprod.cardanoscan.io/transaction/1fd5290cd13e82b7432e397cb8ee187e3077942b7cf066bd390cdb3f60d9df20)<br>invest 60000 [`4187f24118…`](https://preprod.cardanoscan.io/transaction/4187f2411876f53651f3abddbe624e40fecd99b22e15f004976cd8914efe93d6)<br>close raise [`80f5bfdd78…`](https://preprod.cardanoscan.io/transaction/80f5bfdd789b380242c6dff33e0f7c7555ed0c78d0b2f09942dfdaec9f1f2226)<br>release 1 [`be3daa0de6…`](https://preprod.cardanoscan.io/transaction/be3daa0de616a2a99dabe56df0cac1fb96ea7f4f462d71c0ed2523efe4884a3a) |
| **Lofts La Perla — Retrofit**, Mar del Plata, Buenos Aires<br>`2f4ae85395bf51a34fd988d5e83892b23c6671bb57b355331fa5fb33` | Completed: 2 of 2 stages released | create [`ba25e6673a…`](https://preprod.cardanoscan.io/transaction/ba25e6673a5d7b649aa1a5165c3b6b70828470c3f1806cb65248509de964d3a1)<br>invest 30000 [`936811c7fb…`](https://preprod.cardanoscan.io/transaction/936811c7fbb8cd85e0bcc110d3be9dd4d3fd36379828b4b518288eb2916f6d8e)<br>close raise [`c23df456dd…`](https://preprod.cardanoscan.io/transaction/c23df456dd19abd74824e4a502bab1e2a8e9add31e25022073b737035cb0d933)<br>release 1 [`58e1ee7690…`](https://preprod.cardanoscan.io/transaction/58e1ee7690f3add818c12cba5bce65e00dc9fe23506e1899ef776a8f5538fe7b)<br>release 2 [`bffb815d47…`](https://preprod.cardanoscan.io/transaction/bffb815d47d1ff461367a2038559df47354bd97dd90342d0c6af452dd3993270) |
| **Mirador Sur — Phase 1**, Mendoza, Mendoza<br>`6a2696584071fb033558e97ee58ce0ed251d705c81bf95b489d70227` | Failed: stage 1 missed, 10,000 tUSD refunded | create [`7de2021256…`](https://preprod.cardanoscan.io/transaction/7de2021256b2d6f258b0418dc44f6689549b95a37c6ef41d34e7aeae679ff183)<br>invest 25000 [`7a0e851b36…`](https://preprod.cardanoscan.io/transaction/7a0e851b36a2d259906560a54f9cc35b37613636825af8d1024ef43f26b6ab79)<br>close raise [`4c501265e5…`](https://preprod.cardanoscan.io/transaction/4c501265e51e5779b6600c55a42c68cd45cf2856784b8b92e345ac89cf80de3c)<br>mark failed [`e24a45bdb3…`](https://preprod.cardanoscan.io/transaction/e24a45bdb33801bcda967599719afa65116154c971efce2d517163ab685035c3)<br>refund 10000 [`f232a1df30…`](https://preprod.cardanoscan.io/transaction/f232a1df300da157e4df112cf165b0d13dce0e1fa1b7e5e8149040911543a137) |

Each release pays 98 % to the developer and the 2 % fee to the treasury in the same transaction (for example [`be3daa0de6…`](https://preprod.cardanoscan.io/transaction/be3daa0de616a2a99dabe56df0cac1fb96ea7f4f462d71c0ed2523efe4884a3a)).

## What is reused and what is new

| Piece | Origin | Status |
|---|---|---|
| Monorepo layout, Justfiles, Yaci devnet wiring, blueprint plumbing | `cardano-init --contracts-library` (first commit) | Reused; the gift-card example was **replaced** |
| Settings validator and its MeshJS builders (`@contracts-library/meshjs`) | contracts-library | Reused as is: our validator reads it as a reference input |
| `contracts_library/authorization.is_authorized` | contracts-library (Aiken) | Reused: every role can be a key or a script (multisig, DAO) |
| `project` validator (mint + spend): vault, shares, stages, refunds | **New** | `on-chain/validators/project.ak`, `on-chain/lib/contractstage/` |
| `tusd` test stablecoin policy | **New** | Test networks only |
| 74 Aiken tests (valid and must-fail), including a refund property test | **New** | `on-chain/validators/project.test.ak`, `tusd.ak`, `lib/contractstage/types.ak` |
| Off-chain library: every transaction of the life cycle, datum codecs | **New** | `off-chain/src/` |
| Devnet end-to-end test with four wallets | **New** | `off-chain/src/contract.integration.test.ts` |
| CLI and preprod seeding script | **New** | `off-chain/src/cli.ts`, `off-chain/src/seed-demo.ts` |
| Web app: projects, invest, release with evidence, refunds, issue, portfolio | **New** | `frontend/` |
| Issuer co-signing desk (KYC gate) with its signing policy and tests | **New** | `frontend/src/app/api/issuer/`, `frontend/src/lib/issuer-policy.ts` |
| 33 adversarial property tests: 26 attacks that must fail and 7 honest twins that must pass | **New** | `on-chain/validators/attacks.test.ak` |
| Photographs and the opening film | Author's own image bank (AI-generated) | `frontend/public/`; illustrative, not the actual sites, and the site says so |
| Typefaces (Bricolage Grotesque, Inter, Bodoni Moda) and the `motion` animation library | Open source (SIL Open Font License, MIT) | `frontend/package.json`; the CS mark is our own drawing |

We read the other contracts-library modules and chose not to use them here:
Event-triggered assets hold capital in ADA (a construction budget is in
dollars), and Vesting releases on time alone, while a stage must be released
on **proof** of work. The Smart wallet is the next step (see Roadmap).

## Notes on the tools

What we ran into with the designated tools, and how we got past it:

- **cardano-init 0.6.1** generates for `preview`; the hackathon needs `preprod`
  (one line in `.env`, but a `--network` flag would help). There is no
  frontend role, so `just frontend` and `frontend/` are ours.
- **contracts-library Settings** (`@contracts-library/meshjs` 0.2.0):
  `launchParts` puts a fixed 1.5 ADA in the Settings output, too little once
  the value holds an address. The `minUtxoLovelace` option fixes it but is not
  shown in the template.
- **MeshJS 2.0.1**: a parameterless blueprint script hashes differently in
  `resolveScriptHash` than in the transaction builder (one CBOR wrap versus
  two); `applyParamsToScript(code, [])` makes them agree. When inspecting a
  transaction, key hashes must be read with `.value()`, not `toString()`.
- **Yaci DevKit**: the full devnet end-to-end run takes about 4 minutes, and a
  devnet left over from an interrupted run makes the faucet fail with a bare
  HTTP 500.

## Repository layout

```
contractstage/
├── on-chain/      Aiken validators (project, tusd) and their tests → blueprint/plutus.json
├── off-chain/     MeshJS library, CLI, preprod deployment files, devnet e2e test
├── frontend/      Next.js web app (CIP-30 wallets), chain proxy, issuer desk
├── devnet/        Yaci DevKit wiring for local tests
├── spec/          Protocol specification
├── docs/          Security model, pitch
└── blueprint/     CIP-57 blueprint (build output)
```

The network is set by `CARDANO_NETWORK` in [`.env`](.env) (`preprod`). With a
local devnet running (`just -f devnet/Justfile dev`), every component switches
to it automatically through `INDEXER_URL`.

## Off-chain CLI

```bash
just -f off-chain/Justfile --list
just -f off-chain/Justfile projects                 # every live project and its state
just -f off-chain/Justfile invest <id> 1000
just -f off-chain/Justfile release <id> report.pdf  # evidence: a file, a text or a hash (sha-256 recorded)
just -f off-chain/Justfile mark-failed <id>
just -f off-chain/Justfile refund <id> 500
just -f off-chain/Justfile pause                    # operator only; refunds keep working
```

The CLI signs with `MNEMONIC` in `off-chain/.env.local` (see
`off-chain/.env.example`). Use a test wallet only.

## Disclaimer

Prototype on a test network with a test stablecoin that has no value. Not
audited. contracts-library is pre-release (v0.x).
