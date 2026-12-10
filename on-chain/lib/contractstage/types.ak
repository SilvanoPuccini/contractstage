//// Types shared by the ContractStage `project` validator and its tests.
////
//// A project is one UTxO at the `project` script address. It holds the
//// project NFT, the stablecoin vault and min ADA, and an inline
//// `ProjectDatum`. See `spec/contractstage.md` for the full state machine.

use aiken/crypto.{blake2b_224}
use aiken/primitive/bytearray
use cardano/address.{Address, Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference}

/// One construction milestone: how much stablecoin it unlocks and the last
/// moment (POSIX ms) it can be released. A missed deadline lets anyone mark
/// the project as failed.
pub type Milestone {
  amount: Int,
  deadline: Int,
}

/// Lifecycle of a project.
pub type Status {
  /// Accepting investments until `raise_deadline` or until `goal` is met.
  Raising
  /// Goal met: milestones are released one by one.
  Building
  /// Raise missed its goal, or a milestone deadline passed: refunds only.
  Failed
  /// Every milestone was released.
  Completed
}

pub type ProjectDatum {
  /// blake2b-224 of the seed UTxO consumed at creation. Unique per project.
  id: ByteArray,
  /// Regulated issuer (trustee): creates the project, co-signs investments
  /// (KYC gate) and closes the project.
  issuer: Credential,
  /// Builder that requests milestone releases.
  developer: Credential,
  /// Independent verifier (architect / notary) that co-signs releases.
  verifier: Credential,
  /// Where released funds go (the project's spending account).
  payout: Address,
  /// The stablecoin the project is denominated in.
  stable_policy: PolicyId,
  stable_name: AssetName,
  /// Total to raise. Equals the sum of all milestone amounts.
  goal: Int,
  /// Last moment (POSIX ms) to invest.
  raise_deadline: Int,
  milestones: List<Milestone>,
  /// Platform fee on each released milestone, in basis points. Fixed at
  /// creation from the protocol settings, so investors know it up front.
  fee_bps: Int,
  /// Index of the next milestone to release.
  next: Int,
  /// Total stablecoin invested (historical, never decreases).
  raised: Int,
  /// Shares outstanding (1 share = 1 stablecoin unit invested).
  shares: Int,
  status: Status,
  /// Hash of the evidence documents for the last released milestone.
  evidence: Option<ByteArray>,
}

/// Redeemer of the `project` minting policy.
pub type MintAction {
  /// Mint the project NFT, consuming `seed` (one-shot).
  Create { seed: OutputReference }
  /// Mint or burn shares, or burn the NFT: the project's spend validator
  /// checks the exact amounts, so the policy only requires that a project
  /// UTxO is being spent in the same transaction.
  Delegate
}

/// Redeemer of the `project` spending validator.
pub type SpendAction {
  /// Investor adds `amount` stablecoin and receives `amount` shares.
  Invest { amount: Int }
  /// After the deadline (or once the goal is met): Raising -> Building/Failed.
  CloseRaise
  /// Release the next milestone, recording the hash of its evidence.
  Release { evidence: ByteArray }
  /// A milestone deadline passed without a release: Building -> Failed.
  MarkFailed
  /// Burn `amount` shares for a pro-rata part of the vault.
  Refund { amount: Int }
  /// Burn the NFT once nothing is left to protect.
  Close
}

/// 100 % in basis points.
pub const bps_base = 10_000

/// Hard cap on the platform fee (10 %), whatever the settings say.
pub const max_fee_bps = 1_000

/// Hard cap on milestones. Keeps every transaction on a project well inside
/// the execution budget, so a project can never become too big to refund.
pub const max_milestones = 12

/// Evidence is a 32-byte hash (blake2b-256 or sha-256) of the documents.
/// A fixed size stops the datum from being inflated until it is unspendable.
pub const evidence_length = 32

/// Asset name of a project's NFT.
pub fn nft_name(id: ByteArray) -> AssetName {
  bytearray.concat("N", id)
}

/// Asset name of a project's shares.
pub fn share_name(id: ByteArray) -> AssetName {
  bytearray.concat("S", id)
}

/// Project id: blake2b-224 of the seed output reference, written as the
/// 32-byte transaction id followed by the output index as 2 big-endian
/// bytes. A fixed byte layout (rather than CBOR) keeps the off-chain
/// derivation trivial and unambiguous.
pub fn project_id(seed: OutputReference) -> ByteArray {
  blake2b_224(
    bytearray.concat(
      seed.transaction_id,
      bytearray.from_int_big_endian(seed.output_index, 2),
    ),
  )
}

// Cross-language vectors: off-chain/src/datum.test.ts checks the same values.
test project_id_vector_1() {
  project_id(
    OutputReference {
      transaction_id: #"abababababababababababababababababababababababababababababababab",
      output_index: 1,
    },
  ) == #"a027f2cb2f780f04bb32ea3167cb95f2ee0b3286a8e4e4a3b3f7f19e"
}

test project_id_vector_2() {
  project_id(
    OutputReference {
      transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
      output_index: 258,
    },
  ) == #"2c3ae487e0b37e7d97a65435c3e1b7d4bce6d1d4adb4f90f57cf0385"
}
