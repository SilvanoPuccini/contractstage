//// tUSD: a TEST-ONLY stablecoin for devnet and preprod demos.
////
//// Anyone can mint or burn any amount, so it has no value. It exists only
//// so a demo investor can get "stablecoins" without a faucet. The `project`
//// validator does not know about it: a project names its stablecoin in its
//// datum (`stable_policy`, `stable_name`), and on mainnet that is a real,
//// regulated stablecoin (for example USDM). Never deploy tUSD to mainnet.

use aiken/collection/dict
use cardano/assets.{PolicyId}
use cardano/transaction.{Transaction, placeholder}

/// The only asset name this policy mints: "tUSD".
pub const token_name = "tUSD"

validator tusd {
  mint(_redeemer: Data, policy_id: PolicyId, self: Transaction) {
    // Only the "tUSD" asset name, with any non-zero quantity.
    expect [Pair(name, quantity)] = self.mint
      |> assets.tokens(policy_id)
      |> dict.to_pairs()
    and {
      name == token_name,
      quantity != 0,
    }
  }

  else(_) {
    fail
  }
}

test mint_tusd_succeeds() {
  let policy = #"aa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy, token_name, 500),
  }
  tusd.mint(Void, policy, tx)
}

test burn_tusd_succeeds() {
  let policy = #"aa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy, token_name, -5),
  }
  tusd.mint(Void, policy, tx)
}

test mint_other_name_fails() fail {
  let policy = #"aa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy, "USD", 500),
  }
  tusd.mint(Void, policy, tx)
}

test mint_two_names_fails() fail {
  let policy = #"aa"
  let tx = Transaction {
    ..placeholder,
    mint: assets.from_asset(policy, token_name, 1)
      |> assets.add(policy, "other", 1),
  }
  tusd.mint(Void, policy, tx)
}
