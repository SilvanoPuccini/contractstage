//// Adversarial property tests for the `project` validator.
////
//// Every attack is a property: Aiken generates random projects (1 to 12
//// milestones, amounts up to 10^12, fees from 0 to the 10 % cap, any
//// milestone in progress) and a random attack size, and the validator must
//// reject every generated transaction. A `fail` property passes only when
//// all of its samples fail.
////
//// Every attack has an honest twin built from the same generator, which must
//// succeed for every sample. Most attacks are the honest transaction with
//// one number moved by the attack size `x >= 1`, so a rejection comes from
//// the attack and never from a broken fixture.
////
//// `just test` runs 100 samples per property; for a deeper run:
//// `aiken check -m prop_ --max-success 2000`.

use aiken/collection/list
use aiken/fuzz
use aiken/interval.{Interval}
use aiken/primitive/bytearray
use cardano/address.{Address, VerificationKey}
use cardano/assets.{Assets, from_asset, from_lovelace, merge, negate}
use cardano/transaction.{Input, Transaction}
use contractstage/fixtures.{
  developer_key, investor_key, issuer_key, new_datum, out_ref, payout,
  project_hash, project_id, project_input, project_output, raise_deadline,
  shares_value, signed_by, stable, test_settings_policy,
  test_settings_token_name, treasury, tx_at, verifier_key, wallet_input,
  wallet_output, with_inputs, with_mint, with_outputs, with_range,
}
use contractstage/types.{
  Building, CloseRaise, Completed, Failed, Invest, MarkFailed, Milestone,
  ProjectDatum, Raising, Refund, Release, SpendAction, Status, bps_base,
  max_fee_bps, max_milestones, nft_name,
}
use project

const attacker_key = #"bad00000000000000000000000000000000000000000000000000000"

const evidence_hash =
  #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

/// Largest amount generated: a trillion stablecoin units.
const max_amount = 1_000_000_000_000

fn attacker() -> Address {
  address.from_verification_key(attacker_key)
}

fn investor() -> Address {
  address.from_verification_key(investor_key)
}

fn spend(d: ProjectDatum, action: SpendAction, tx: Transaction) -> Bool {
  project.project.spend(
    test_settings_policy,
    test_settings_token_name,
    Some(d),
    action,
    out_ref(0),
    tx,
  )
}

fn ada(value: Assets) -> Assets {
  merge(from_lovelace(2_000_000), value)
}

// ---------------------------------------------------------------- generators

/// 1 to 12 milestones, each worth `min_amount` to 10^12, with deadlines that
/// strictly increase after the raise deadline.
fn milestones(min_amount: Int) -> Fuzzer<List<Milestone>> {
  let steps <- fuzz.map(
    fuzz.list_between(
      fuzz.tuple(
        fuzz.int_between(min_amount, max_amount),
        fuzz.int_between(1, 10_000_000),
      ),
      1,
      max_milestones,
    ),
  )
  let (done, _) = list.foldl(
    steps,
    ([], raise_deadline),
    fn(step, acc) {
      let (amount, gap) = step
      let (built, last) = acc
      let deadline = last + gap
      ([Milestone { amount, deadline }, ..built], deadline)
    },
  )
  list.reverse(done)
}

fn total(ms: List<Milestone>) -> Int {
  list.foldl(ms, 0, fn(m, acc) { acc + m.amount })
}

/// A random case and a random attack size between 1 and `max(case)`.
fn with_size(cases: Fuzzer<a>, max: fn(a) -> Int) -> Fuzzer<(a, Int)> {
  let c <- fuzz.and_then(cases)
  let x <- fuzz.map(fuzz.int_between(1, max(c)))
  (c, x)
}

fn any_size(_c: a) -> Int {
  max_amount
}

/// A validity range that reaches `point` (so it is not entirely before it).
fn reaching(point: Int) -> Fuzzer<Interval> {
  let t <- fuzz.map(
    fuzz.tuple3(
      fuzz.int_between(0, 2),
      fuzz.int_between(0, 1_000_000),
      fuzz.int_between(0, 1_000_000_000),
    ),
  )
  let (kind, back, ahead) = t
  when kind is {
    0 -> interval.between(point - back, point + ahead)
    1 -> interval.after(point - back)
    _ -> interval.everything
  }
}

/// A validity range that starts at or before `point` (so it is not entirely
/// after it).
fn not_after(point: Int) -> Fuzzer<Interval> {
  let t <- fuzz.map(
    fuzz.tuple3(
      fuzz.int_between(0, 2),
      fuzz.int_between(0, 1_000_000),
      fuzz.int_between(0, 1_000_000_000),
    ),
  )
  let (kind, back, ahead) = t
  when kind is {
    0 -> interval.between(point - back, point - back + ahead)
    1 -> interval.before(point + ahead)
    _ -> interval.everything
  }
}

/// Signers that never include both the developer and the verifier.
fn signers_without_both() -> Fuzzer<List<ByteArray>> {
  let keys <- fuzz.map(
    fuzz.sublist(
      [issuer_key, investor_key, attacker_key, developer_key, verifier_key],
    ),
  )
  if list.has(keys, developer_key) && list.has(keys, verifier_key) {
    list.filter(keys, fn(k) { k != verifier_key })
  } else {
    keys
  }
}

/// Signers that never include the issuer.
fn signers_without_issuer() -> Fuzzer<List<ByteArray>> {
  fuzz.sublist([investor_key, attacker_key, developer_key, verifier_key])
}

fn other_status(s: Status) -> Status {
  when s is {
    Raising -> Building
    Building -> Failed
    Failed -> Completed
    Completed -> Raising
  }
}

/// One of 15 ways to change the continuing datum, each a real change.
fn tamper(d: ProjectDatum, kind: Int, x: Int) -> ProjectDatum {
  when kind is {
    0 -> ProjectDatum { ..d, payout: attacker() }
    1 -> ProjectDatum { ..d, developer: VerificationKey(attacker_key) }
    2 -> ProjectDatum { ..d, verifier: VerificationKey(attacker_key) }
    3 -> ProjectDatum { ..d, issuer: VerificationKey(attacker_key) }
    4 -> ProjectDatum { ..d, fee_bps: d.fee_bps + x }
    5 -> ProjectDatum { ..d, next: d.next + x }
    6 -> ProjectDatum { ..d, raised: d.raised + x }
    7 -> ProjectDatum { ..d, shares: d.shares + x }
    8 -> ProjectDatum { ..d, goal: d.goal + x }
    9 -> ProjectDatum { ..d, raise_deadline: d.raise_deadline + x }
    10 ->
      ProjectDatum {
        ..d,
        milestones: list.map(
          d.milestones,
          fn(m) { Milestone { ..m, deadline: m.deadline + x } },
        ),
      }
    11 -> ProjectDatum { ..d, stable_policy: attacker_key }
    12 -> ProjectDatum { ..d, status: other_status(d.status) }
    13 ->
      ProjectDatum {
        ..d,
        evidence: if d.evidence == None {
          Some(evidence_hash)
        } else {
          None
        },
      }
    _ -> ProjectDatum { ..d, shares: d.shares - x }
  }
}

fn tampering() -> Fuzzer<(Int, Int)> {
  fuzz.tuple(fuzz.int_between(0, 14), fuzz.int_between(1, max_amount))
}

// ------------------------------------------------------------------- release

type ReleaseCase {
  d: ProjectDatum,
  vault: Int,
  amount: Int,
  fee: Int,
  deadline: Int,
}

/// A funded project building a random milestone, with a random fee.
fn release_case(min_amount: Int, min_fee_bps: Int) -> Fuzzer<ReleaseCase> {
  let ms <- fuzz.and_then(milestones(min_amount))
  let next <- fuzz.and_then(fuzz.int_between(0, list.length(ms) - 1))
  let fee_bps <- fuzz.map(fuzz.int_between(min_fee_bps, max_fee_bps))
  expect Some(m) = list.at(ms, next)
  let goal = total(ms)
  ReleaseCase {
    d: ProjectDatum {
      ..new_datum(),
      goal,
      milestones: ms,
      fee_bps,
      raised: goal,
      shares: goal,
      status: Building,
      next,
    },
    vault: total(list.drop(ms, next)),
    amount: m.amount,
    fee: m.amount * fee_bps / bps_base,
    deadline: m.deadline,
  }
}

fn released(c: ReleaseCase) -> ProjectDatum {
  let next = c.d.next + 1
  ProjectDatum {
    ..c.d,
    next,
    status: if next == list.length(c.d.milestones) {
      Completed
    } else {
      Building
    },
    evidence: Some(evidence_hash),
  }
}

/// Takes `take` out of the vault and pays `net` to the payout account, `fee`
/// to the treasury and `stolen` to the attacker.
fn release_tx(
  c: ReleaseCase,
  take: Int,
  net: Int,
  fee: Int,
  stolen: Int,
  to: ProjectDatum,
) -> Transaction {
  tx_at(c.deadline - 1)
    |> with_inputs([project_input(c.d, c.vault)])
    |> with_outputs(
        [
          project_output(to, c.vault - take),
          wallet_output(payout(), ada(stable(net))),
          wallet_output(treasury(), ada(stable(fee))),
          wallet_output(attacker(), ada(stable(stolen))),
        ],
      )
    |> signed_by([developer_key, verifier_key])
}

fn honest_release(c: ReleaseCase) -> Transaction {
  release_tx(c, c.amount, c.amount - c.fee, c.fee, 0, released(c))
}

fn release(c: ReleaseCase, tx: Transaction) -> Bool {
  spend(c.d, Release { evidence: evidence_hash }, tx)
}

test prop_release_honest_succeeds(c via release_case(1, 0)) {
  release(c, honest_release(c))
}

test prop_release_honest_with_fee_succeeds(c via release_case(10_000, 1)) {
  release(c, honest_release(c))
}

// Take more than the milestone out of the vault.
test prop_release_overdraw_rejected(
  (c, x) via with_size(release_case(1, 0), any_size),
) fail {
  release(
    c,
    release_tx(c, c.amount + x, c.amount - c.fee, c.fee, x, released(c)),
  )
}

// Divert part of the developer's payment.
test prop_release_payout_diverted_rejected(
  (c, x) via with_size(release_case(1, 0), net_of),
) fail {
  release(
    c,
    release_tx(c, c.amount, c.amount - c.fee - x, c.fee, x, released(c)),
  )
}

// Skim the platform fee.
test prop_release_fee_skimmed_rejected(
  (c, x) via with_size(release_case(10_000, 1), fee_of),
) fail {
  release(
    c,
    release_tx(c, c.amount, c.amount - c.fee, c.fee - x, x, released(c)),
  )
}

// Release with any set of signers that lacks the developer or the verifier.
test prop_release_without_both_signatures_rejected(
  (c, keys) via fuzz.tuple(release_case(1, 0), signers_without_both()),
) fail {
  release(c, honest_release(c) |> signed_by(keys))
}

// Release at or after the milestone deadline.
test prop_release_late_rejected((c, range) via late_release()) fail {
  release(c, honest_release(c) |> with_range(range))
}

// Rewrite the project's datum while releasing.
test prop_release_datum_tampered_rejected(
  (c, t) via fuzz.tuple(release_case(1, 0), tampering()),
) fail {
  let (kind, x) = t
  release(
    c,
    release_tx(
      c,
      c.amount,
      c.amount - c.fee,
      c.fee,
      0,
      tamper(released(c), kind, x),
    ),
  )
}

// Release from a project that is not building.
test prop_release_wrong_status_rejected(
  (c, status) via fuzz.tuple(
    release_case(1, 0),
    fuzz.one_of([Raising, Failed, Completed]),
  ),
) fail {
  let c = ReleaseCase { ..c, d: ProjectDatum { ..c.d, status } }
  release(c, honest_release(c))
}

// Two projects in one transaction, one set of payments.
test prop_release_double_satisfaction_rejected(c via release_case(1, 0)) fail {
  let other = Input {
    output_reference: out_ref(5),
    output: project_output(c.d, c.vault),
  }
  release(
    c,
    honest_release(c) |> with_inputs([project_input(c.d, c.vault), other]),
  )
}

// -------------------------------------------------------------------- invest

type InvestCase {
  d: ProjectDatum,
  amount: Int,
}

/// A raising project with room left, and an investment that fits with room
/// to spare.
fn invest_case() -> Fuzzer<InvestCase> {
  let ms <- fuzz.and_then(milestones(2))
  let goal = total(ms)
  let raised <- fuzz.and_then(fuzz.int_between(0, goal - 2))
  let amount <- fuzz.map(fuzz.int_between(1, goal - raised - 1))
  InvestCase {
    d: ProjectDatum {
      ..new_datum(),
      goal,
      milestones: ms,
      raised,
      shares: raised,
    },
    amount,
  }
}

fn invested(d: ProjectDatum, amount: Int) -> ProjectDatum {
  ProjectDatum { ..d, raised: d.raised + amount, shares: d.shares + amount }
}

/// The investor pays `paid`, the vault changes by `into_vault` and `mint` is
/// minted to the investor.
fn invest_tx(
  c: InvestCase,
  paid: Int,
  into_vault: Int,
  mint: Assets,
  to: ProjectDatum,
) -> Transaction {
  tx_at(raise_deadline - 1)
    |> with_inputs(
        [project_input(c.d, c.d.raised), wallet_input(1, stable(paid))],
      )
    |> with_mint(mint)
    |> with_outputs(
        [
          project_output(to, c.d.raised + into_vault),
          wallet_output(investor(), ada(mint)),
        ],
      )
    |> signed_by([investor_key, issuer_key])
}

fn honest_invest(c: InvestCase) -> Transaction {
  invest_tx(
    c,
    c.amount,
    c.amount,
    shares_value(c.amount),
    invested(c.d, c.amount),
  )
}

fn invest(c: InvestCase, amount: Int, tx: Transaction) -> Bool {
  spend(c.d, Invest { amount }, tx)
}

test prop_invest_honest_succeeds(c via invest_case()) {
  invest(c, c.amount, honest_invest(c))
}

// Claim (and mint) more shares than the stablecoin paid in.
test prop_invest_underpaid_rejected(
  (c, x) via with_size(invest_case(), room_left),
) fail {
  let claimed = c.amount + x
  invest(
    c,
    claimed,
    invest_tx(
      c,
      c.amount,
      c.amount,
      shares_value(claimed),
      invested(c.d, claimed),
    ),
  )
}

// Pay honestly but mint extra shares.
test prop_invest_overminted_rejected(
  (c, x) via with_size(invest_case(), any_size),
) fail {
  invest(
    c,
    c.amount,
    invest_tx(
      c,
      c.amount,
      c.amount,
      shares_value(c.amount + x),
      invested(c.d, c.amount),
    ),
  )
}

// Pay honestly but take stablecoin back out of the vault.
test prop_invest_draining_vault_rejected(
  (c, x) via with_size(invest_case(), vault_after),
) fail {
  invest(
    c,
    c.amount,
    invest_tx(
      c,
      c.amount,
      c.amount - x,
      shares_value(c.amount),
      invested(c.d, c.amount),
    ),
  )
}

// Invest past the goal.
test prop_invest_over_goal_rejected(
  (c, x) via with_size(invest_case(), any_size),
) fail {
  let amount = c.d.goal - c.d.raised + x
  invest(
    c,
    amount,
    invest_tx(c, amount, amount, shares_value(amount), invested(c.d, amount)),
  )
}

// Invest without the issuer's KYC signature.
test prop_invest_without_issuer_rejected(
  (c, keys) via fuzz.tuple(invest_case(), signers_without_issuer()),
) fail {
  invest(c, c.amount, honest_invest(c) |> signed_by(keys))
}

// Mint something else under the project policy: a second project NFT or any
// other token, positive or negative.
test prop_invest_extra_mint_rejected((c, t) via extra_mint_case()) fail {
  let (nft, name, q) = t
  let token_name = if nft {
    nft_name(project_id())
  } else {
    bytearray.concat("X", name)
  }
  let quantity = if q == 0 {
    1
  } else {
    q
  }
  let mint = shares_value(c.amount)
    |> merge(from_asset(project_hash, token_name, quantity))
  invest(
    c,
    c.amount,
    invest_tx(c, c.amount, c.amount, mint, invested(c.d, c.amount)),
  )
}

// Invest at or after the raise deadline.
test prop_invest_late_rejected(
  (c, range) via fuzz.tuple(invest_case(), reaching(raise_deadline)),
) fail {
  invest(c, c.amount, honest_invest(c) |> with_range(range))
}

// Rewrite the project's datum while investing.
test prop_invest_datum_tampered_rejected(
  (c, t) via fuzz.tuple(invest_case(), tampering()),
) fail {
  let (kind, x) = t
  invest(
    c,
    c.amount,
    invest_tx(
      c,
      c.amount,
      c.amount,
      shares_value(c.amount),
      tamper(invested(c.d, c.amount), kind, x),
    ),
  )
}

// Invest in a project that is not raising.
test prop_invest_wrong_status_rejected(
  (c, status) via fuzz.tuple(
    invest_case(),
    fuzz.one_of([Building, Failed, Completed]),
  ),
) fail {
  let c = InvestCase { ..c, d: ProjectDatum { ..c.d, status } }
  invest(c, c.amount, honest_invest(c))
}

// -------------------------------------------------------------------- refund

type RefundCase {
  d: ProjectDatum,
  vault: Int,
  amount: Int,
}

/// A failed project with `shares` outstanding, a non-empty vault worth at
/// most one unit per share, and a holder who is not the last one.
fn refund_case() -> Fuzzer<RefundCase> {
  let shares <- fuzz.and_then(fuzz.int_between(2, max_amount))
  let vault <- fuzz.and_then(fuzz.int_between(1, shares))
  let amount <- fuzz.map(fuzz.int_between(1, shares - 1))
  RefundCase {
    d: ProjectDatum { ..new_datum(), status: Failed, raised: shares, shares },
    vault,
    amount,
  }
}

fn fair(c: RefundCase) -> Int {
  c.amount * c.vault / c.d.shares
}

fn refunded(c: RefundCase) -> ProjectDatum {
  ProjectDatum { ..c.d, shares: c.d.shares - c.amount }
}

fn refund_tx(
  c: RefundCase,
  burn: Int,
  pay: Int,
  to: ProjectDatum,
) -> Transaction {
  tx_at(1_000_000_000_000)
    |> with_inputs(
        [project_input(c.d, c.vault), wallet_input(1, shares_value(burn))],
      )
    |> with_mint(negate(shares_value(burn)))
    |> with_outputs(
        [
          project_output(to, c.vault - pay),
          wallet_output(investor(), ada(stable(pay))),
        ],
      )
}

fn refund(c: RefundCase, tx: Transaction) -> Bool {
  spend(c.d, Refund { amount: c.amount }, tx)
}

test prop_refund_honest_succeeds(c via refund_case()) {
  refund(c, refund_tx(c, c.amount, fair(c), refunded(c)))
}

test prop_refund_last_holder_takes_the_rest(c via refund_case()) {
  let c = RefundCase { ..c, amount: c.d.shares }
  refund(c, refund_tx(c, c.amount, c.vault, refunded(c)))
}

// Take more than the pro-rata share.
test prop_refund_overpaid_rejected(
  (c, x) via with_size(refund_case(), above_fair),
) fail {
  refund(c, refund_tx(c, c.amount, fair(c) + x, refunded(c)))
}

// Get paid for shares that are not burned.
test prop_refund_burning_less_rejected(
  (c, x) via with_size(refund_case(), burned),
) fail {
  refund(c, refund_tx(c, c.amount - x, fair(c), refunded(c)))
}

// Refund more shares than are outstanding.
test prop_refund_more_than_outstanding_rejected(
  (c, x) via with_size(refund_case(), any_size),
) fail {
  let c = RefundCase { ..c, amount: c.d.shares + x }
  refund(c, refund_tx(c, c.amount, c.vault, ProjectDatum { ..c.d, shares: 0 }))
}

// Rewrite the datum while refunding, e.g. keep the shares count to refund
// the same shares twice.
test prop_refund_datum_tampered_rejected(
  (c, t) via fuzz.tuple(refund_case(), tampering()),
) fail {
  let (kind, x) = t
  refund(c, refund_tx(c, c.amount, fair(c), tamper(refunded(c), kind, x)))
}

// Refund from a project that has not failed.
test prop_refund_wrong_status_rejected(
  (c, status) via fuzz.tuple(
    refund_case(),
    fuzz.one_of([Raising, Building, Completed]),
  ),
) fail {
  let c = RefundCase { ..c, d: ProjectDatum { ..c.d, status } }
  refund(c, refund_tx(c, c.amount, fair(c), refunded(c)))
}

// --------------------------------------------------------------- mark failed

fn mark_failed_tx(c: ReleaseCase, into_vault: Int, to: ProjectDatum) {
  tx_at(c.deadline + 1)
    |> with_inputs([project_input(c.d, c.vault)])
    |> with_outputs(
        [
          project_output(to, c.vault + into_vault),
          wallet_output(attacker(), ada(stable(-into_vault))),
        ],
      )
}

fn marked(c: ReleaseCase) -> ProjectDatum {
  ProjectDatum { ..c.d, status: Failed }
}

test prop_mark_failed_honest_succeeds(c via release_case(1, 0)) {
  spend(c.d, MarkFailed, mark_failed_tx(c, 0, marked(c)))
}

// Mark a project failed before its milestone deadline.
test prop_mark_failed_early_rejected((c, range) via early_mark_failed()) fail {
  spend(c.d, MarkFailed, mark_failed_tx(c, 0, marked(c)) |> with_range(range))
}

// Take money out of the vault while marking it failed.
test prop_mark_failed_draining_vault_rejected(
  (c, x) via with_size(release_case(1, 0), vault_of),
) fail {
  spend(c.d, MarkFailed, mark_failed_tx(c, -x, marked(c)))
}

// Rewrite the datum while marking it failed.
test prop_mark_failed_datum_tampered_rejected(
  (c, t) via fuzz.tuple(release_case(1, 0), tampering()),
) fail {
  let (kind, x) = t
  spend(c.d, MarkFailed, mark_failed_tx(c, 0, tamper(marked(c), kind, x)))
}

// --------------------------------------------------------------- close raise

fn close_raise_tx(c: InvestCase, range: Interval) -> Transaction {
  tx_at(0)
    |> with_range(range)
    |> with_inputs([project_input(c.d, c.d.raised)])
    |> with_outputs(
        [project_output(ProjectDatum { ..c.d, status: Failed }, c.d.raised)],
      )
}

test prop_close_raise_after_deadline_fails_project(c via invest_case()) {
  spend(
    c.d,
    CloseRaise,
    close_raise_tx(c, interval.between(raise_deadline + 1, raise_deadline + 1)),
  )
}

// Fail a raise that is short of its goal before its deadline.
test prop_close_raise_early_rejected(
  (c, range) via fuzz.tuple(invest_case(), not_after(raise_deadline)),
) fail {
  spend(c.d, CloseRaise, close_raise_tx(c, range))
}

// Attack sizes, from the case they apply to.

fn net_of(c: ReleaseCase) -> Int {
  c.amount - c.fee
}

fn fee_of(c: ReleaseCase) -> Int {
  c.fee
}

fn vault_of(c: ReleaseCase) -> Int {
  c.vault
}

fn room_left(c: InvestCase) -> Int {
  c.d.goal - c.d.raised - c.amount
}

fn vault_after(c: InvestCase) -> Int {
  c.d.raised + c.amount
}

fn above_fair(c: RefundCase) -> Int {
  c.vault - fair(c)
}

fn burned(c: RefundCase) -> Int {
  c.amount
}

fn late_release() -> Fuzzer<(ReleaseCase, Interval)> {
  let c <- fuzz.and_then(release_case(1, 0))
  let r <- fuzz.map(reaching(c.deadline))
  (c, r)
}

fn early_mark_failed() -> Fuzzer<(ReleaseCase, Interval)> {
  let c <- fuzz.and_then(release_case(1, 0))
  let r <- fuzz.map(not_after(c.deadline))
  (c, r)
}

fn extra_mint_case() -> Fuzzer<(InvestCase, (Bool, ByteArray, Int))> {
  fuzz.tuple(
    invest_case(),
    fuzz.tuple3(
      fuzz.bool(),
      fuzz.bytearray_between(0, 32),
      fuzz.int_between(-max_amount, max_amount),
    ),
  )
}
