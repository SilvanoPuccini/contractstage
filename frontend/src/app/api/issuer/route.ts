import { NextResponse } from "next/server";

import { BlockfrostProvider, deserializeAddress, MeshWallet } from "@meshsdk/core";
import { ContractStage } from "contractstage-off-chain";

import { refusal } from "@/lib/issuer-policy";
import { txShape } from "@/lib/issuer-shape";
import { deployment, issuerEnabled, network, upstream } from "@/lib/server-config";

// The issuer's co-signing desk (simulated KYC). In production the regulated
// issuer runs this service behind its KYC registry: it co-signs an investment
// only for an approved investor. In this demo every wallet is approved on a
// test network, unless KYC_ALLOWLIST lists the approved addresses.
//
// What it co-signs is decided by refusal() in src/lib/issuer-policy.ts: an
// investment and nothing else, since the issuer's key also authorizes Create
// and Close on-chain.

type Body = { tx?: unknown; investor?: unknown };

const hex = (value: unknown, bytes?: number) =>
  typeof value === "string" && /^[0-9a-f]*$/.test(value) && (bytes === undefined || value.length === bytes * 2);

let cached: Promise<{ wallet: MeshWallet; keyHash: string }> | null = null;

function issuer() {
  cached ??= (async () => {
    const wallet = new MeshWallet({
      networkId: network() === "mainnet" ? 1 : 0,
      key: { type: "mnemonic", words: (process.env.ISSUER_MNEMONIC ?? "").trim().split(/\s+/) },
    });
    await wallet.init();
    return { wallet, keyHash: deserializeAddress(await wallet.getChangeAddress()).pubKeyHash };
  })();
  return cached;
}

function approved(investor: string): boolean {
  const list = (process.env.KYC_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (list.length > 0) return list.includes(investor);
  return network() !== "mainnet";
}

/** GET: whether the desk is open, and the issuer key it signs with. */
export async function GET() {
  if (!issuerEnabled()) return NextResponse.json({ enabled: false });
  return NextResponse.json({ enabled: true, keyHash: (await issuer()).keyHash });
}

export async function POST(request: Request) {
  if (!issuerEnabled()) {
    return NextResponse.json({ error: "The issuer desk is not configured (ISSUER_MNEMONIC)." }, { status: 503 });
  }
  const body = (await request.json().catch(() => ({}))) as Body;
  if (!hex(body.tx) || typeof body.investor !== "string") {
    return NextResponse.json({ error: "Send { tx: <cbor hex>, investor: <bech32> }." }, { status: 400 });
  }
  const txHex = body.tx as string;
  const investor = body.investor;
  if (!approved(investor)) {
    return NextResponse.json({ error: "This wallet has not passed the issuer's KYC." }, { status: 403 });
  }

  const up = upstream();
  const settings = deployment().settings;
  if ("error" in up || settings === null) {
    return NextResponse.json({ error: "The chain connection or the Settings deployment is missing." }, { status: 503 });
  }
  const provider = new BlockfrostProvider(up.url);
  Object.assign(
    (provider as unknown as { _axiosInstance: { defaults: { headers: { common: Record<string, string> } } } })
      ._axiosInstance.defaults.headers.common,
    up.headers,
  );
  const contract = new ContractStage({ provider, network: network(), settings });
  const { wallet, keyHash } = await issuer();

  let shape;
  try {
    shape = await txShape(txHex, async (hash, index) => (await provider.fetchUTxOs(hash, index))[0]?.output.address);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Not a transaction." }, { status: 400 });
  }
  const reason = refusal(shape, {
    issuerKeyHash: keyHash,
    projectAddress: contract.address,
    projectPolicyId: contract.policyId,
  });
  if (reason !== null) return NextResponse.json({ error: reason }, { status: 400 });

  const witness = await wallet.signTxWitnesses(txHex, [keyHash]);
  return NextResponse.json({ witness });
}
