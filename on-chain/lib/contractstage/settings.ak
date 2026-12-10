//// ContractStage protocol settings, stored in the contracts-library Settings
//// UTxO (`settings_typed`) and read as a reference input.
////
//// The value is wrapped in a single field (`Constr(0, [params])`), the shape
//// the contracts-library `settings_typed` validator requires (the
//// variant this project deploys).

use cardano/address.{Address}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}

pub type Params {
  /// Emergency stop for Create, Invest and Release. Never blocks refunds.
  pause_protocol: Bool,
  /// Platform fee for new projects, in basis points.
  fee_bps: Int,
  /// Where platform fees are paid.
  treasury: Address,
}

pub type ContractStageSettings {
  params: Params,
}

/// Read the settings from the reference input that holds the settings NFT.
/// `settings_policy` and `settings_token_name` must come from validator
/// parameters, never from a datum or redeemer.
pub fn read(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Params {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect settings: ContractStageSettings = datum.current
  settings.params
}
