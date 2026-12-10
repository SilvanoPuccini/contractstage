"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  BlockfrostProvider,
  type BuiltTx,
  customNetwork,
  deserializeAddress,
  type NetworkInput,
  type TxWallet,
} from "@meshsdk/core";
import { ContractStage, type Project } from "contractstage-off-chain";

import type { CatalogEntry, PublicConfig } from "./public-config";

// Client-side chain access. Queries and submissions go through this app's own
// /api/chain proxy (the API key stays on the server); signing happens in the
// person's CIP-30 wallet (Lace, Eternl, ...).

/** The CIP-30 api a wallet extension returns from `enable()`. */
type Cip30Api = TxWallet & {
  getNetworkId(): Promise<number>;
  getChangeAddress(): Promise<string>;
  getBalance(): Promise<string>;
  signTx(tx: string, partialSign?: boolean): Promise<string>;
};

type InjectedWallet = { name: string; icon: string; apiVersion: string; enable(): Promise<Cip30Api> };

export type WalletInfo = { id: string; name: string; icon: string };

export type ConnectedWallet = {
  id: string;
  name: string;
  api: Cip30Api;
  address: string;
  keyHash: string;
};

type ChainState = {
  config: PublicConfig;
  contract: ContractStage | null;
  provider: BlockfrostProvider;
  error: string | null;
  wallets: WalletInfo[];
  wallet: ConnectedWallet | null;
  connect(id: string): Promise<void>;
  disconnect(): void;
  /** Bumped after each confirmed transaction: re-read chain state. */
  version: number;
  projects: Project[] | null;
  /** Sign with the wallet (and any co-signers), submit and wait. */
  submit(built: BuiltTx, cosigners?: Signer[]): Promise<string>;
};

/** Something that adds a CBOR witness set: the issuer desk, a second wallet. */
export type Signer = { signTxWitnesses(tx: string, keyHashes?: readonly string[]): Promise<string> };

/**
 * Transactions stay valid for 30 minutes (or until the deadline that bounds
 * them): long enough for a verifier to co-sign a release from their wallet.
 */
const TTL_MS = 30 * 60_000;

const ChainContext = createContext<ChainState | null>(null);

function cardano(): Record<string, InjectedWallet> {
  if (typeof window === "undefined") return {};
  return ((window as unknown as { cardano?: Record<string, InjectedWallet> }).cardano ?? {});
}

/** A devnet has its own slot clock; a public network is known by name. */
async function resolveNetwork(config: PublicConfig, provider: BlockfrostProvider): Promise<NetworkInput> {
  if (!config.devnet) return config.network as NetworkInput;
  const block = await provider.get("blocks/latest");
  let slotLengthMs = 1000;
  let epochLength = 432000;
  try {
    const genesis = await provider.get("genesis");
    if (Number(genesis?.slot_length) > 0) slotLengthMs = Number(genesis.slot_length) * 1000;
    if (Number(genesis?.epoch_length) > 0) epochLength = Number(genesis.epoch_length);
  } catch {
    // Not every indexer serves /genesis.
  }
  return customNetwork({
    name: "devnet",
    systemStart: Number(block.time) * 1000 - Number(block.slot) * slotLengthMs,
    slotLengthMs,
    epochLength,
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ChainProvider({ config, children }: { config: PublicConfig; children: ReactNode }) {
  const provider = useMemo(
    () => new BlockfrostProvider(typeof window === "undefined" ? "http://localhost/api/chain" : `${window.location.origin}/api/chain`),
    [],
  );
  const [contract, setContract] = useState<ContractStage | null>(null);
  const [error, setError] = useState<string | null>(config.problem);
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [version, setVersion] = useState(0);
  const [projects, setProjects] = useState<Project[] | null>(null);

  useEffect(() => {
    if (config.settings === null) return;
    const settings = config.settings;
    resolveNetwork(config, provider)
      .then((network) => setContract(new ContractStage({ provider, network, settings, ttlMs: TTL_MS })))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [config, provider]);

  useEffect(() => {
    // Extensions inject window.cardano shortly after load.
    const read = () =>
      setWallets(
        Object.entries(cardano())
          .filter(([, w]) => typeof w?.enable === "function" && w.name)
          .map(([id, w]) => ({ id, name: w.name, icon: w.icon })),
      );
    read();
    const timer = setTimeout(read, 1000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (contract === null) return;
    let live = true;
    contract
      .listProjects()
      .then((list) => live && setProjects(list.sort((a, b) => a.datum.raiseDeadline - b.datum.raiseDeadline)))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [contract, version]);

  const connect = useCallback(
    async (id: string) => {
      const injected = cardano()[id];
      if (!injected) throw new Error("That wallet is not installed in this browser.");
      const api = await injected.enable();
      const networkId = await api.getNetworkId();
      const expected = config.network === "mainnet" ? 1 : 0;
      if (networkId !== expected) {
        throw new Error(`Your wallet is on the wrong network. Switch it to ${config.network}.`);
      }
      const raw = await api.getChangeAddress();
      const address = /^[0-9a-f]+$/.test(raw)
        ? (await import("@meshsdk/core")).core.Address.fromBytes(raw as never).toBech32()
        : raw;
      setWallet({ id, name: injected.name, api, address, keyHash: deserializeAddress(address).pubKeyHash });
    },
    [config.network],
  );

  const submit = useCallback(
    async (built: BuiltTx, cosigners: Signer[] = []) => {
      if (wallet === null) throw new Error("Connect a wallet first.");
      await built.sign({ signers: [wallet.api, ...cosigners] });
      if (built.missing.length > 0) {
        throw new Error(`Still missing signatures from: ${built.missing.map((k) => k.keyHash.slice(0, 8)).join(", ")}`);
      }
      await built.submit();
      // Wait until the indexer serves the transaction.
      for (let i = 0; i < 90; i++) {
        try {
          if ((await provider.fetchUTxOs(built.txHash)).length > 0) break;
        } catch {
          // Not indexed yet.
        }
        await wait(2000);
      }
      setVersion((v) => v + 1);
      return built.txHash;
    },
    [wallet, provider],
  );

  const [local, setLocal] = useState<Record<string, CatalogEntry>>({});
  useEffect(() => setLocal(readLocalCatalog()), [version]);
  const merged = useMemo(() => ({ ...config, catalog: { ...local, ...config.catalog } }), [config, local]);

  const value: ChainState = {
    config: merged,
    contract,
    provider,
    error,
    wallets,
    wallet,
    connect,
    disconnect: () => setWallet(null),
    version,
    projects,
    submit,
  };
  return <ChainContext.Provider value={value}>{children}</ChainContext.Provider>;
}

const LOCAL_CATALOG = "contractstage.catalog";

/** Names of projects issued from this browser (they are not on-chain). */
export function saveLocalCatalog(id: string, entry: CatalogEntry): void {
  const all = JSON.parse(localStorage.getItem(LOCAL_CATALOG) ?? "{}") as Record<string, CatalogEntry>;
  all[id] = entry;
  localStorage.setItem(LOCAL_CATALOG, JSON.stringify(all));
}

function readLocalCatalog(): Record<string, CatalogEntry> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_CATALOG) ?? "{}") as Record<string, CatalogEntry>;
  } catch {
    return {};
  }
}

export function useChain(): ChainState {
  const state = useContext(ChainContext);
  if (state === null) throw new Error("useChain outside ChainProvider");
  return state;
}

/** The issuer desk as a co-signer: POSTs the transaction, gets a witness set back. */
export function issuerDesk(investor: string): Signer {
  return {
    async signTxWitnesses(tx: string) {
      const response = await fetch("/api/issuer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tx, investor }),
      });
      const body = (await response.json()) as { witness?: string; error?: string };
      if (!response.ok || !body.witness) throw new Error(body.error ?? "The issuer did not co-sign.");
      return body.witness;
    },
  };
}
