//// Test fixtures for the `project` validator: a two-milestone project, its
//// actors, the Settings reference input and transaction builders.
//// Only used by tests.

use aiken/interval.{Interval}
use cardano/address.{Address, VerificationKey}
use cardano/assets.{Assets, from_asset, from_lovelace, merge, zero}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/settings/types.{SettingsDatum} as library_settings
use contractstage/settings.{ContractStageSettings, Params}
use contractstage/types.{
  Building, Milestone, ProjectDatum, Raising, Status, nft_name,
  project_id as derive_id, share_name,
}

// ---------------------------------------------------------------- identities

/// Policy id of the (mock) Settings NFT the tests read.
pub const test_settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

/// Asset name of the (mock) Settings NFT.
pub const test_settings_token_name = "settings"

/// Hash of the `project` validator (= minting policy of NFT and shares).
pub const project_hash =
  #"cb00000000000000000000000000000000000000000000000000000000"

pub const stable_policy =
  #"55000000000000000000000000000000000000000000000000000000"

pub const stable_name = "tUSD"

pub const issuer_key =
  #"a1000000000000000000000000000000000000000000000000000000"

pub const developer_key =
  #"d1000000000000000000000000000000000000000000000000000000"

pub const verifier_key =
  #"e1000000000000000000000000000000000000000000000000000000"

pub const investor_key =
  #"f1000000000000000000000000000000000000000000000000000000"

pub fn payout() -> Address {
  address.from_verification_key(
    #"0a000000000000000000000000000000000000000000000000000000",
  )
}

pub fn treasury() -> Address {
  address.from_verification_key(
    #"0b000000000000000000000000000000000000000000000000000000",
  )
}

pub fn project_address() -> Address {
  address.from_script(project_hash)
}

pub fn seed() -> OutputReference {
  OutputReference {
    transaction_id: #"7700000000000000000000000000000000000000000000000000000000000000",
    output_index: 0,
  }
}

pub fn project_id() -> ByteArray {
  derive_id(seed())
}

pub fn nft() -> Assets {
  from_asset(project_hash, nft_name(project_id()), 1)
}

pub fn stable(amount: Int) -> Assets {
  from_asset(stable_policy, stable_name, amount)
}

pub fn shares_value(amount: Int) -> Assets {
  from_asset(project_hash, share_name(project_id()), amount)
}

// ------------------------------------------------------------------ the deal

/// Fee for new projects in the default settings: 2 %.
pub const fee_bps = 200

pub const raise_deadline = 1_000

pub const first_deadline = 2_000

pub const second_deadline = 3_000

/// Goal 1000 tUSD: milestone 1 = 400 (foundations), milestone 2 = 600.
pub fn new_datum() -> ProjectDatum {
  ProjectDatum {
    id: project_id(),
    issuer: VerificationKey(issuer_key),
    developer: VerificationKey(developer_key),
    verifier: VerificationKey(verifier_key),
    payout: payout(),
    stable_policy,
    stable_name,
    goal: 1_000,
    raise_deadline,
    milestones: [
      Milestone { amount: 400, deadline: first_deadline },
      Milestone { amount: 600, deadline: second_deadline },
    ],
    fee_bps,
    next: 0,
    raised: 0,
    shares: 0,
    status: Raising,
    evidence: None,
  }
}

/// A project that raised its whole goal and is building milestone `next`.
pub fn building_datum(next: Int) -> ProjectDatum {
  ProjectDatum {
    ..new_datum(),
    raised: 1_000,
    shares: 1_000,
    status: Building,
    next,
  }
}

pub fn with_status(d: ProjectDatum, status: Status) -> ProjectDatum {
  ProjectDatum { ..d, status }
}

// --------------------------------------------------------------- UTxO pieces

pub fn out_ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0100000000000000000000000000000000000000000000000000000000000000",
    output_index: index,
  }
}

/// The project UTxO: NFT + `vault` tUSD + 2 ADA.
pub fn project_output(d: ProjectDatum, vault: Int) -> Output {
  Output {
    address: project_address(),
    value: from_lovelace(2_000_000) |> merge(nft()) |> merge(stable(vault)),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

pub fn project_input(d: ProjectDatum, vault: Int) -> Input {
  Input { output_reference: out_ref(0), output: project_output(d, vault) }
}

pub fn wallet_output(owner: Address, value: Assets) -> Output {
  Output { address: owner, value, datum: NoDatum, reference_script: None }
}

pub fn wallet_input(index: Int, value: Assets) -> Input {
  Input {
    output_reference: out_ref(index),
    output: wallet_output(
      address.from_verification_key(investor_key),
      merge(from_lovelace(10_000_000), value),
    ),
  }
}

pub fn settings_input(pause_protocol: Bool) -> Input {
  settings_input_with(pause_protocol, fee_bps)
}

pub fn settings_input_with(pause_protocol: Bool, fee: Int) -> Input {
  let current: Data = ContractStageSettings {
    params: Params { pause_protocol, fee_bps: fee, treasury: treasury() },
  }
  Input {
    output_reference: out_ref(9),
    output: Output {
      address: address.from_script(test_settings_policy),
      value: from_lovelace(2_000_000)
        |> assets.add(test_settings_policy, test_settings_token_name, 1),
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

// -------------------------------------------------------------- transactions

/// A transaction skeleton: live settings, valid at time `now` only.
pub fn tx_at(now: Int) -> Transaction {
  Transaction {
    ..placeholder,
    reference_inputs: [settings_input(False)],
    validity_range: interval.between(now, now),
  }
}

pub fn with_range(tx: Transaction, range: Interval) -> Transaction {
  Transaction { ..tx, validity_range: range }
}

pub fn with_inputs(tx: Transaction, inputs: List<Input>) -> Transaction {
  Transaction { ..tx, inputs }
}

pub fn with_outputs(tx: Transaction, outputs: List<Output>) -> Transaction {
  Transaction { ..tx, outputs }
}

pub fn with_mint(tx: Transaction, mint: Assets) -> Transaction {
  Transaction { ..tx, mint }
}

pub fn signed_by(tx: Transaction, keys: List<ByteArray>) -> Transaction {
  Transaction { ..tx, extra_signatories: keys }
}

pub fn paused(tx: Transaction) -> Transaction {
  Transaction { ..tx, reference_inputs: [settings_input(True)] }
}

pub fn no_settings(tx: Transaction) -> Transaction {
  Transaction { ..tx, reference_inputs: [] }
}

pub const nothing: Assets = zero
