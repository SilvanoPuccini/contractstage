use aiken/cbor
use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{blake2b_224}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{Address, Credential, Script}
use cardano/assets.{AssetName, Assets, PolicyId}
use cardano/transaction.{InlineDatum, Output, OutputReference, Transaction}
use contracts_library/authorization.{is_authorized}
use contractstage/settings
use contractstage/types.{
  Building, Close, CloseRaise, Completed, Create, Delegate, Failed, Invest,
  MarkFailed, Milestone, MintAction, ProjectDatum, Raising, Refund, Release,
  SpendAction, bps_base, evidence_length, max_fee_bps, max_milestones, nft_name,
  share_name,
}

// ContractStage: a tokenized construction trust.
//
// One multi-purpose validator. Its hash is both the minting policy of the
// project NFTs and shares, and the payment credential of every project UTxO.
//
//   Create      issuer               mint NFT, lock datum (Raising)
//   Invest      investor + issuer    +n stablecoin, mint n shares
//   CloseRaise  anyone               Raising -> Building (goal met)
//                                    Raising -> Failed (deadline passed)
//   Release     developer + verifier pay one milestone (minus fee) + fee
//   MarkFailed  anyone               Building -> Failed (deadline missed)
//   Refund      share holder         burn k shares, take k/shares of vault
//   Close       issuer               burn NFT when nothing is left to protect
//
// The global pause (contracts-library Settings) stops Create, Invest and
// Release. It never stops MarkFailed or Refund: the operator cannot hold
// investors' money hostage.

validator project(settings_policy: PolicyId, settings_token_name: AssetName) {
  mint(action: MintAction, policy_id: PolicyId, tx: Transaction) {
    when action is {
      Create { seed } ->
        create(tx, policy_id, seed, settings_policy, settings_token_name)
      // Every share mint/burn and the NFT burn are checked, to the unit, by the
      // spend validator of the (single) project UTxO in the transaction.
      Delegate ->
        list.any(
          tx.inputs,
          fn(input) {
            input.output.address.payment_credential == Script(policy_id)
          },
        )
    }
  }

  spend(
    datum: Option<ProjectDatum>,
    action: SpendAction,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(d) = datum
    let  
        Transaction {
          inputs,
          outputs,
          mint,
          extra_signatories,
          withdrawals,
          validity_range,
          ..
        }
      = tx
    expect Some(own_input) = transaction.find_input(inputs, own_ref)
    let own_address = own_input.output.address
    let own_credential = own_address.payment_credential
    expect Script(policy_id) = own_credential
    let in_value = own_input.output.value

    // One project per transaction. This rules out double satisfaction between
    // projects (two projects "paying" with the same output).
    expect
      list.count(
        inputs,
        fn(input) { input.output.address.payment_credential == own_credential },
      ) == 1

    // The NFT authenticates the datum: only `create` can mint it, and only
    // into a UTxO with a validated datum.
    expect assets.quantity_of(in_value, policy_id, nft_name(d.id)) == 1

    let minted = dict.to_pairs(assets.tokens(mint, policy_id))
    let authorized = fn(credential: Credential) {
      is_authorized(credential, extra_signatories, withdrawals)
    }
    let continues_with = fn(value: Assets, new_datum: ProjectDatum) {
      continues(outputs, own_address, value, new_datum)
    }

    when action is {
      Invest { amount } -> {
        let params = settings.read(tx, settings_policy, settings_token_name)
        and {
          d.status == Raising,
          !params.pause_protocol,
          amount > 0,
          d.raised + amount <= d.goal,
          interval.is_entirely_before(validity_range, d.raise_deadline),
          // KYC gate: the regulated issuer co-signs every investment.
          authorized(d.issuer),
          minted == [Pair(share_name(d.id), amount)],
          continues_with(
            assets.add(in_value, d.stable_policy, d.stable_name, amount),
            ProjectDatum {
              ..d,
              raised: d.raised + amount,
              shares: d.shares + amount,
            },
          ),
        }
      }

      CloseRaise -> and {
          d.status == Raising,
          minted == [],
          if d.raised == d.goal {
            continues_with(in_value, ProjectDatum { ..d, status: Building })
          } else {
            and {
              interval.is_entirely_after(validity_range, d.raise_deadline),
              continues_with(in_value, ProjectDatum { ..d, status: Failed }),
            }
          },
        }

      Release { evidence } -> {
        expect Some(milestone) = list.at(d.milestones, d.next)
        let params = settings.read(tx, settings_policy, settings_token_name)
        let fee = milestone.amount * d.fee_bps / bps_base
        let next = d.next + 1
        let status = if next == list.length(d.milestones) {
          Completed
        } else {
          Building
        }
        and {
          d.status == Building,
          !params.pause_protocol,
          // Nobody alone can move money: builder AND independent verifier.
          authorized(d.developer),
          authorized(d.verifier),
          bytearray.length(evidence) == evidence_length,
          interval.is_entirely_before(validity_range, milestone.deadline),
          minted == [],
          pays(
            outputs,
            d.stable_policy,
            d.stable_name,
            d.payout,
            milestone.amount - fee,
            params.treasury,
            fee,
          ),
          continues_with(
            assets.add(
              in_value,
              d.stable_policy,
              d.stable_name,
              -milestone.amount,
            ),
            ProjectDatum { ..d, next, status, evidence: Some(evidence) },
          ),
        }
      }

      MarkFailed -> {
        expect Some(milestone) = list.at(d.milestones, d.next)
        and {
          d.status == Building,
          interval.is_entirely_after(validity_range, milestone.deadline),
          minted == [],
          continues_with(in_value, ProjectDatum { ..d, status: Failed }),
        }
      }

      Refund { amount } -> {
        let vault = assets.quantity_of(in_value, d.stable_policy, d.stable_name)
        let payment = refund_amount(amount, vault, d.shares)
        and {
          d.status == Failed,
          amount > 0,
          amount <= d.shares,
          minted == [Pair(share_name(d.id), -amount)],
          continues_with(
            assets.add(in_value, d.stable_policy, d.stable_name, -payment),
            ProjectDatum { ..d, shares: d.shares - amount },
          ),
        }
      }

      Close -> and {
          authorized(d.issuer),
          or {
            d.status == Completed,
            and {
              d.status == Failed,
              d.shares == 0,
            },
          },
          minted == [Pair(nft_name(d.id), -1)],
          list.all(
            outputs,
            fn(output) { output.address.payment_credential != own_credential },
          ),
        }
    }
  }

  else(_) {
    fail
  }
}

// ---------------------------------- CREATE ------------------------------------

fn create(
  tx: Transaction,
  policy_id: PolicyId,
  seed: OutputReference,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Bool {
  let Transaction { inputs, outputs, mint, extra_signatories, withdrawals, .. }
    = tx
  let id = blake2b_224(cbor.serialise(seed))
  let nft = nft_name(id)
  let params = settings.read(tx, settings_policy, settings_token_name)
  // Exactly one new project output, holding only the NFT (plus ADA).
  expect [output] = list.filter(
    outputs,
    fn(output) { output.address.payment_credential == Script(policy_id) },
  )
  expect InlineDatum(raw) = output.datum
  expect d: ProjectDatum = raw
  and {
    // One-shot: the seed can only be spent once, so the id is unique.
    list.any(inputs, fn(input) { input.output_reference == seed }),
    dict.to_pairs(assets.tokens(mint, policy_id)) == [Pair(nft, 1)],
    assets.without_lovelace(output.value) == assets.from_asset(
      policy_id,
      nft,
      1,
    ),
    output.reference_script == None,
    !params.pause_protocol,
    is_authorized(d.issuer, extra_signatories, withdrawals),
    valid_new_project(d, id, params.fee_bps, policy_id),
  }
}

/// A fresh project: consistent amounts and dates, counters at zero.
pub fn valid_new_project(
  d: ProjectDatum,
  id: ByteArray,
  fee_bps: Int,
  policy_id: PolicyId,
) -> Bool {
  let total = list.foldl(d.milestones, 0, fn(m, acc) { acc + m.amount })
  and {
    d.id == id,
    d.goal > 0,
    total == d.goal,
    list.length(d.milestones) <= max_milestones,
    milestones_in_order(d.milestones, d.raise_deadline),
    d.fee_bps == fee_bps,
    fee_bps >= 0,
    fee_bps <= max_fee_bps,
    // A real native asset, and not one of our own shares.
    d.stable_policy != "",
    d.stable_policy != policy_id,
    d.next == 0,
    d.raised == 0,
    d.shares == 0,
    d.status == Raising,
    d.evidence == None,
  }
}

/// Every milestone unlocks something, and deadlines strictly increase after
/// the raise deadline.
fn milestones_in_order(milestones: List<Milestone>, previous: Int) -> Bool {
  when milestones is {
    [] -> True
    [m, ..rest] ->
      m.amount > 0 && m.deadline > previous && milestones_in_order(
        rest,
        m.deadline,
      )
  }
}

// ---------------------------------- HELPERS -----------------------------------

/// Pro-rata refund, rounded down (in favour of the remaining holders). The
/// last holder (`amount == shares`) takes the whole remaining vault.
pub fn refund_amount(amount: Int, vault: Int, shares: Int) -> Int {
  amount * vault / shares
}

/// The single continuing project output: same address, exactly the expected
/// non-ADA value, at least the same ADA, and exactly the expected datum.
fn continues(
  outputs: List<Output>,
  own_address: Address,
  expected_value: Assets,
  expected_datum: ProjectDatum,
) -> Bool {
  expect [output] = list.filter(
    outputs,
    fn(output) {
      output.address.payment_credential == own_address.payment_credential
    },
  )
  expect InlineDatum(raw) = output.datum
  expect new_datum: ProjectDatum = raw
  and {
    output.address == own_address,
    assets.without_lovelace(output.value) == assets.without_lovelace(
      expected_value,
    ),
    assets.lovelace_of(output.value) >= assets.lovelace_of(expected_value),
    output.reference_script == None,
    new_datum == expected_datum,
  }
}

/// Stablecoin sent to `address` across all outputs.
fn paid_to(
  outputs: List<Output>,
  address: Address,
  policy: PolicyId,
  name: AssetName,
) -> Int {
  list.foldl(
    outputs,
    0,
    fn(output, total) {
      if output.address == address {
        total + assets.quantity_of(output.value, policy, name)
      } else {
        total
      }
    },
  )
}

/// The payout account gets the milestone minus the fee; the treasury gets the
/// fee. Works when both are the same address.
fn pays(
  outputs: List<Output>,
  policy: PolicyId,
  name: AssetName,
  payout: Address,
  net: Int,
  treasury: Address,
  fee: Int,
) -> Bool {
  if payout == treasury {
    paid_to(outputs, payout, policy, name) >= net + fee
  } else {
    and {
      paid_to(outputs, payout, policy, name) >= net,
      paid_to(outputs, treasury, policy, name) >= fee,
    }
  }
}
