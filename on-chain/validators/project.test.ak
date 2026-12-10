// Tests for the `project` validator. Every security property in
// `docs/SECURITY.md` has at least one test that must fail.

use aiken/collection/list
use aiken/fuzz
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Script, VerificationKey}
use cardano/assets.{from_lovelace, merge, negate}
use cardano/transaction.{Input, Output, Transaction}
use helpers.{test_settings_policy, test_settings_token_name}
use project.{refund_amount}
use contractstage/fixtures.{
  building_datum, developer_key, first_deadline, investor_key, issuer_key,
  new_datum, nft, out_ref, paused, payout, project_hash, project_input,
  project_output, raise_deadline, second_deadline, settings_input_with,
  shares_value, signed_by, stable, treasury, tx_at, verifier_key, wallet_input,
  wallet_output, with_inputs, with_mint, with_outputs, with_range, with_status,
}
use contractstage/types.{
  Building, Close, CloseRaise, Completed, Create, Delegate, Failed, Invest,
  MarkFailed, Milestone, ProjectDatum, Raising, Refund, Release, SpendAction,
}

const evidence_hash =
  #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

// ------------------------------------------------------------------- runners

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

fn mint_create(tx: Transaction) -> Bool {
  project.project.mint(
    test_settings_policy,
    test_settings_token_name,
    Create { seed: fixtures.seed() },
    project_hash,
    tx,
  )
}

fn mint_delegate(tx: Transaction) -> Bool {
  project.project.mint(
    test_settings_policy,
    test_settings_token_name,
    Delegate,
    project_hash,
    tx,
  )
}

// -------------------------------------------------------------------- create

fn seed_input() -> Input {
  Input {
    output_reference: fixtures.seed(),
    output: wallet_output(payout(), from_lovelace(5_000_000)),
  }
}

fn create_tx(d: ProjectDatum) -> Transaction {
  tx_at(0)
    |> with_inputs([seed_input()])
    |> with_mint(nft())
    |> with_outputs([project_output(d, 0)])
    |> signed_by([issuer_key])
}

test create_succeeds() {
  mint_create(create_tx(new_datum()))
}

test create_without_seed_fails() fail {
  mint_create(
    create_tx(new_datum()) |> with_inputs([wallet_input(3, from_lovelace(1))]),
  )
}

test create_without_issuer_fails() fail {
  mint_create(create_tx(new_datum()) |> signed_by([developer_key]))
}

test create_when_paused_fails() fail {
  mint_create(create_tx(new_datum()) |> paused)
}

test create_with_milestones_not_matching_goal_fails() fail {
  mint_create(create_tx(ProjectDatum { ..new_datum(), goal: 999 }))
}

test create_with_unordered_deadlines_fails() fail {
  let d = ProjectDatum {
    ..new_datum(),
    milestones: [
      Milestone { amount: 400, deadline: second_deadline },
      Milestone { amount: 600, deadline: first_deadline },
    ],
  }
  mint_create(create_tx(d))
}

test create_with_milestone_before_raise_deadline_fails() fail {
  mint_create(
    create_tx(ProjectDatum { ..new_datum(), raise_deadline: first_deadline }),
  )
}

test create_with_too_many_milestones_fails() fail {
  let milestones = list.map(
    list.range(1, 13),
    fn(i) { Milestone { amount: 1, deadline: raise_deadline + i } },
  )
  mint_create(create_tx(ProjectDatum { ..new_datum(), goal: 13, milestones }))
}

test create_with_max_milestones_succeeds() {
  let milestones = list.map(
    list.range(1, 12),
    fn(i) { Milestone { amount: 1, deadline: raise_deadline + i } },
  )
  mint_create(create_tx(ProjectDatum { ..new_datum(), goal: 12, milestones }))
}

test create_with_wrong_fee_fails() fail {
  mint_create(create_tx(ProjectDatum { ..new_datum(), fee_bps: 0 }))
}

test create_with_fee_above_cap_fails() fail {
  let tx = Transaction {
    ..create_tx(ProjectDatum { ..new_datum(), fee_bps: 1_500 }),
    reference_inputs: [settings_input_with(False, 1_500)],
  }
  mint_create(tx)
}

test create_with_counters_not_zero_fails() fail {
  mint_create(create_tx(ProjectDatum { ..new_datum(), raised: 10, shares: 10 }))
}

test create_minting_extra_shares_fails() fail {
  mint_create(
    create_tx(new_datum()) |> with_mint(merge(nft(), shares_value(10))),
  )
}

test create_sending_nft_elsewhere_fails() fail {
  mint_create(
    create_tx(new_datum())
      |> with_outputs(
          [wallet_output(payout(), merge(from_lovelace(2_000_000), nft()))],
        ),
  )
}

test create_with_own_shares_as_stablecoin_fails() fail {
  mint_create(
    create_tx(ProjectDatum { ..new_datum(), stable_policy: project_hash }),
  )
}

// -------------------------------------------------------------------- invest

fn invest_tx(d: ProjectDatum, vault: Int, amount: Int) -> Transaction {
  tx_at(raise_deadline - 100)
    |> with_inputs([project_input(d, vault), wallet_input(1, stable(amount))])
    |> with_mint(shares_value(amount))
    |> with_outputs(
        [
          project_output(
            ProjectDatum {
              ..d,
              raised: d.raised + amount,
              shares: d.shares + amount,
            },
            vault + amount,
          ),
          wallet_output(
            address.from_verification_key(investor_key),
            shares_value(amount),
          ),
        ],
      )
    |> signed_by([investor_key, issuer_key])
}

test invest_succeeds() {
  let tx = invest_tx(new_datum(), 0, 250)
  spend(new_datum(), Invest { amount: 250 }, tx) && mint_delegate(tx)
}

test invest_up_to_goal_succeeds() {
  let d = ProjectDatum { ..new_datum(), raised: 700, shares: 700 }
  spend(d, Invest { amount: 300 }, invest_tx(d, 700, 300))
}

test invest_without_issuer_kyc_fails() fail {
  spend(
    new_datum(),
    Invest { amount: 250 },
    invest_tx(new_datum(), 0, 250) |> signed_by([investor_key]),
  )
}

test invest_over_goal_fails() fail {
  let d = ProjectDatum { ..new_datum(), raised: 900, shares: 900 }
  spend(d, Invest { amount: 200 }, invest_tx(d, 900, 200))
}

test invest_after_deadline_fails() fail {
  spend(
    new_datum(),
    Invest { amount: 250 },
    invest_tx(new_datum(), 0, 250)
      |> with_range(interval.between(900, raise_deadline + 1)),
  )
}

test invest_without_upper_bound_fails() fail {
  spend(
    new_datum(),
    Invest { amount: 250 },
    invest_tx(new_datum(), 0, 250) |> with_range(interval.after(0)),
  )
}

test invest_when_paused_fails() fail {
  spend(
    new_datum(),
    Invest { amount: 250 },
    invest_tx(new_datum(), 0, 250) |> paused,
  )
}

test invest_minting_more_shares_than_paid_fails() fail {
  spend(
    new_datum(),
    Invest { amount: 250 },
    invest_tx(new_datum(), 0, 250) |> with_mint(shares_value(500)),
  )
}

test invest_paying_less_than_shares_fails() fail {
  let tx = invest_tx(new_datum(), 0, 250)
  let cheap = tx
    |> with_outputs(
        [
          project_output(
            ProjectDatum { ..new_datum(), raised: 250, shares: 250 },
            100,
          ),
        ],
      )
  spend(new_datum(), Invest { amount: 250 }, cheap)
}

test invest_tampering_datum_fails() fail {
  let tampered = ProjectDatum {
    ..new_datum(),
    raised: 250,
    shares: 250,
    developer: VerificationKey(investor_key),
  }
  let tx = invest_tx(new_datum(), 0, 250)
    |> with_outputs([project_output(tampered, 250)])
  spend(new_datum(), Invest { amount: 250 }, tx)
}

test invest_after_raise_closed_fails() fail {
  let d = building_datum(0)
  spend(d, Invest { amount: 10 }, invest_tx(d, 1_000, 10))
}

test delegate_mint_without_project_input_fails() fail {
  mint_delegate(tx_at(0) |> with_mint(shares_value(1_000)))
}

// ---------------------------------------------------------------- close raise

fn close_raise_tx(d: ProjectDatum, vault: Int, now: Int, to: ProjectDatum) {
  tx_at(now)
    |> with_inputs([project_input(d, vault)])
    |> with_outputs([project_output(to, vault)])
}

test close_raise_when_goal_met_starts_building() {
  let d = ProjectDatum { ..new_datum(), raised: 1_000, shares: 1_000 }
  spend(d, CloseRaise, close_raise_tx(d, 1_000, 500, with_status(d, Building)))
}

test close_raise_after_deadline_without_goal_fails_project() {
  let d = ProjectDatum { ..new_datum(), raised: 600, shares: 600 }
  spend(
    d,
    CloseRaise,
    close_raise_tx(d, 600, raise_deadline + 1, with_status(d, Failed)),
  )
}

test close_raise_before_deadline_without_goal_fails() fail {
  let d = ProjectDatum { ..new_datum(), raised: 600, shares: 600 }
  spend(d, CloseRaise, close_raise_tx(d, 600, 500, with_status(d, Failed)))
}

test close_raise_to_building_without_goal_fails() fail {
  let d = ProjectDatum { ..new_datum(), raised: 600, shares: 600 }
  spend(
    d,
    CloseRaise,
    close_raise_tx(d, 600, raise_deadline + 1, with_status(d, Building)),
  )
}

test close_raise_moving_vault_fails() fail {
  let d = ProjectDatum { ..new_datum(), raised: 600, shares: 600 }
  let tx = tx_at(raise_deadline + 1)
    |> with_inputs([project_input(d, 600)])
    |> with_outputs(
        [
          project_output(with_status(d, Failed), 0),
          wallet_output(payout(), stable(600)),
        ],
      )
  spend(d, CloseRaise, tx)
}

// ------------------------------------------------------------------- release

// Milestone 1: 400 tUSD, fee 2 % = 8 → payout 392, treasury 8.
fn release_tx(
  d: ProjectDatum,
  vault: Int,
  amount: Int,
  fee: Int,
  to: ProjectDatum,
) {
  tx_at(first_deadline - 100)
    |> with_inputs([project_input(d, vault)])
    |> with_outputs(
        [
          project_output(to, vault - amount),
          wallet_output(
            payout(),
            merge(from_lovelace(2_000_000), stable(amount - fee)),
          ),
          wallet_output(
            treasury(),
            merge(from_lovelace(2_000_000), stable(fee)),
          ),
        ],
      )
    |> signed_by([developer_key, verifier_key])
}

fn released(d: ProjectDatum) -> ProjectDatum {
  ProjectDatum { ..d, next: d.next + 1, evidence: Some(evidence_hash) }
}

test release_first_milestone_succeeds() {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d)),
  )
}

test release_last_milestone_completes() {
  let d = building_datum(1)
  let to = ProjectDatum { ..released(d), status: Completed }
  let tx = release_tx(d, 600, 600, 12, to)
    |> with_range(interval.between(second_deadline - 10, second_deadline - 1))
  spend(d, Release { evidence: evidence_hash }, tx)
}

test release_last_milestone_without_completing_fails() fail {
  let d = building_datum(1)
  let tx = release_tx(d, 600, 600, 12, released(d))
    |> with_range(interval.between(second_deadline - 10, second_deadline - 1))
  spend(d, Release { evidence: evidence_hash }, tx)
}

test release_without_verifier_fails() fail {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d)) |> signed_by([developer_key]),
  )
}

test release_without_developer_fails() fail {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d)) |> signed_by([verifier_key]),
  )
}

test release_overdraw_fails() fail {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 500, 10, released(d)),
  )
}

test release_to_wrong_payee_fails() fail {
  let d = building_datum(0)
  let tx = release_tx(d, 1_000, 400, 8, released(d))
    |> with_outputs(
        [
          project_output(released(d), 600),
          wallet_output(
            address.from_verification_key(developer_key),
            stable(392),
          ),
          wallet_output(treasury(), stable(8)),
        ],
      )
  spend(d, Release { evidence: evidence_hash }, tx)
}

test release_skipping_fee_fails() fail {
  let d = building_datum(0)
  let tx = release_tx(d, 1_000, 400, 8, released(d))
    |> with_outputs(
        [project_output(released(d), 600), wallet_output(payout(), stable(400))],
      )
  spend(d, Release { evidence: evidence_hash }, tx)
}

test release_after_deadline_fails() fail {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d))
      |> with_range(interval.between(first_deadline - 1, first_deadline + 1)),
  )
}

test release_when_paused_fails() fail {
  let d = building_datum(0)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d)) |> paused,
  )
}

test release_with_oversized_evidence_fails() fail {
  let d = building_datum(0)
  let big = bytearray.concat(evidence_hash, evidence_hash)
  let to = ProjectDatum { ..d, next: 1, evidence: Some(big) }
  spend(d, Release { evidence: big }, release_tx(d, 1_000, 400, 8, to))
}

test release_while_raising_fails() fail {
  let d = with_status(building_datum(0), Raising)
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, released(d)),
  )
}

test release_without_recording_evidence_fails() fail {
  let d = building_datum(0)
  let to = ProjectDatum { ..d, next: 1, evidence: None }
  spend(
    d,
    Release { evidence: evidence_hash },
    release_tx(d, 1_000, 400, 8, to),
  )
}

test release_stealing_nft_fails() fail {
  let d = building_datum(0)
  let tx = release_tx(d, 1_000, 400, 8, released(d))
    |> with_outputs(
        [
          Output {
            ..project_output(released(d), 600),
            value: merge(from_lovelace(2_000_000), stable(600)),
          },
          wallet_output(payout(), merge(nft(), stable(392))),
          wallet_output(treasury(), stable(8)),
        ],
      )
  spend(d, Release { evidence: evidence_hash }, tx)
}

// Two projects, same developer and verifier, same payout: one payment output
// cannot satisfy both releases.
test double_satisfaction_fails() fail {
  let d = building_datum(0)
  let other = Input {
    output_reference: out_ref(1),
    output: project_output(d, 1_000),
  }
  let tx = release_tx(d, 1_000, 400, 8, released(d))
    |> with_inputs([project_input(d, 1_000), other])
  spend(d, Release { evidence: evidence_hash }, tx)
}

test fake_settings_reference_fails() fail {
  let d = building_datum(0)
  let fake = Input {
    ..settings_input_with(False, 200),
    output: Output {
      ..settings_input_with(False, 200).output,
      value: from_lovelace(2_000_000),
    },
  }
  let tx = Transaction {
    ..release_tx(d, 1_000, 400, 8, released(d)),
    reference_inputs: [fake],
  }
  spend(d, Release { evidence: evidence_hash }, tx)
}

// ---------------------------------------------------------------- mark failed

fn mark_failed_tx(d: ProjectDatum, vault: Int, now: Int) -> Transaction {
  tx_at(now)
    |> with_inputs([project_input(d, vault)])
    |> with_outputs([project_output(with_status(d, Failed), vault)])
}

test mark_failed_after_missed_deadline_succeeds() {
  let d = building_datum(0)
  spend(d, MarkFailed, mark_failed_tx(d, 1_000, first_deadline + 1))
}

test mark_failed_works_while_paused() {
  let d = building_datum(1)
  spend(d, MarkFailed, mark_failed_tx(d, 600, second_deadline + 1) |> paused)
}

test mark_failed_before_deadline_fails() fail {
  let d = building_datum(0)
  spend(d, MarkFailed, mark_failed_tx(d, 1_000, first_deadline - 1))
}

test mark_failed_on_completed_project_fails() fail {
  let d = with_status(building_datum(2), Completed)
  spend(d, MarkFailed, mark_failed_tx(d, 0, second_deadline + 1))
}

// -------------------------------------------------------------------- refund

// Failed after milestone 1: 600 tUSD left for 1000 shares.
fn failed_datum() -> ProjectDatum {
  with_status(building_datum(1), Failed)
}

fn refund_tx(d: ProjectDatum, vault: Int, burn: Int, pay: Int) -> Transaction {
  tx_at(second_deadline + 10)
    |> with_inputs(
        [project_input(d, vault), wallet_input(1, shares_value(burn))],
      )
    |> with_mint(negate(shares_value(burn)))
    |> with_outputs(
        [
          project_output(
            ProjectDatum { ..d, shares: d.shares - burn },
            vault - pay,
          ),
          wallet_output(
            address.from_verification_key(investor_key),
            stable(pay),
          ),
        ],
      )
}

test refund_pro_rata_succeeds() {
  // 250 of 1000 shares → 250 × 600 / 1000 = 150 tUSD.
  let tx = refund_tx(failed_datum(), 600, 250, 150)
  spend(failed_datum(), Refund { amount: 250 }, tx) && mint_delegate(tx)
}

test refund_last_holder_takes_the_rest() {
  let d = ProjectDatum { ..failed_datum(), shares: 3 }
  spend(d, Refund { amount: 3 }, refund_tx(d, 7, 3, 7))
}

test refund_works_while_paused() {
  spend(
    failed_datum(),
    Refund { amount: 250 },
    refund_tx(failed_datum(), 600, 250, 150) |> paused,
  )
}

test refund_works_without_settings() {
  let tx = Transaction {
    ..refund_tx(failed_datum(), 600, 250, 150),
    reference_inputs: [],
  }
  spend(failed_datum(), Refund { amount: 250 }, tx)
}

test refund_overpay_fails() fail {
  spend(
    failed_datum(),
    Refund { amount: 250 },
    refund_tx(failed_datum(), 600, 250, 151),
  )
}

test refund_without_burning_shares_fails() fail {
  spend(
    failed_datum(),
    Refund { amount: 250 },
    refund_tx(failed_datum(), 600, 250, 150) |> with_mint(assets.zero),
  )
}

test refund_while_building_fails() fail {
  let d = building_datum(1)
  spend(d, Refund { amount: 250 }, refund_tx(d, 600, 250, 150))
}

test refund_more_than_outstanding_fails() fail {
  let d = ProjectDatum { ..failed_datum(), shares: 100 }
  spend(d, Refund { amount: 200 }, refund_tx(d, 600, 200, 600))
}

// Property: whatever the holdings, refunding everyone one by one empties the
// vault exactly, never pays a holder more than their share, and never goes
// negative. No funds can stay locked in a failed project.
fn holdings_and_vault() -> Fuzzer<(List<Int>, Int)> {
  fuzz.tuple(
    fuzz.list_between(fuzz.int_between(1, 1_000_000), 1, 20),
    fuzz.int_between(0, 1_000_000_000),
  )
}

fn drain(holdings: List<Int>, vault: Int, shares: Int) -> Bool {
  when holdings is {
    [] -> vault == 0 && shares == 0
    [k, ..rest] -> {
      let pay = refund_amount(k, vault, shares)
      and {
        pay >= 0,
        pay <= vault,
        // Never more than the exact pro-rata share.
        pay * shares <= k * vault,
        drain(rest, vault - pay, shares - k),
      }
    }
  }
}

test prop_refunds_drain_vault_exactly(
  (holdings, vault) via holdings_and_vault(),
) {
  let shares = list.foldl(holdings, 0, fn(k, acc) { acc + k })
  // A failed project never holds more than its shares (1 share = 1 unit in).
  let vault = vault % ( shares + 1 )
  drain(holdings, vault, shares)
}

// --------------------------------------------------------------------- close

fn close_tx(d: ProjectDatum) -> Transaction {
  tx_at(second_deadline + 10)
    |> with_inputs([project_input(d, 0)])
    |> with_mint(negate(nft()))
    |> with_outputs([wallet_output(payout(), from_lovelace(2_000_000))])
    |> signed_by([issuer_key])
}

test close_completed_project_succeeds() {
  let d = with_status(building_datum(2), Completed)
  spend(d, Close, close_tx(d)) && mint_delegate(close_tx(d))
}

test close_failed_project_after_all_refunds_succeeds() {
  spend(
    ProjectDatum { ..failed_datum(), shares: 0 },
    Close,
    close_tx(ProjectDatum { ..failed_datum(), shares: 0 }),
  )
}

test close_with_shares_outstanding_fails() fail {
  spend(failed_datum(), Close, close_tx(failed_datum()))
}

test close_while_building_fails() fail {
  spend(building_datum(1), Close, close_tx(building_datum(1)))
}

test close_without_issuer_fails() fail {
  let d = with_status(building_datum(2), Completed)
  spend(d, Close, close_tx(d) |> signed_by([developer_key]))
}

test close_without_burning_nft_fails() fail {
  let d = with_status(building_datum(2), Completed)
  spend(d, Close, close_tx(d) |> with_mint(assets.zero))
}

// ------------------------------------------------------------- authorization

// The verifier can be a script (multisig, DAO, smart wallet) instead of a key:
// it authorizes by running as a withdraw-0 in the same transaction.
test release_with_script_verifier_succeeds() {
  let script_verifier = Script(
    #"5c000000000000000000000000000000000000000000000000000000",
  )
  let d = ProjectDatum { ..building_datum(0), verifier: script_verifier }
  let tx = Transaction {
    ..release_tx(d, 1_000, 400, 8, released(d)) |> signed_by([developer_key]),
    withdrawals: [Pair(script_verifier, 0)],
  }
  spend(d, Release { evidence: evidence_hash }, tx)
}
