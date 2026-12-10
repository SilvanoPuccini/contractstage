import { type NextRequest, NextResponse } from "next/server";

import { upstream } from "@/lib/server-config";

// A narrow proxy to the Blockfrost-compatible chain API, so the API key stays
// on the server. Only the read endpoints MeshJS's BlockfrostProvider uses, and
// transaction submission, are forwarded.

const ALLOWED = [
  /^addresses\/[a-z0-9_]+\/utxos(\/[0-9a-f]+)?$/,
  /^addresses\/[a-z0-9_]+$/,
  /^txs\/[0-9a-f]{64}(\/utxos|\/redeemers|\/metadata)?$/,
  /^blocks\/latest$/,
  /^epochs\/latest\/parameters$/,
  /^genesis$/,
  /^assets\/[0-9a-f]+(\/addresses|\/transactions)?$/,
  /^scripts\/[0-9a-f]{56}(\/cbor|\/json)?$/,
  /^tx\/submit$/,
  /^utils\/txs\/evaluate(\/utxos)?$/,
];

async function forward(request: NextRequest, path: string[], method: "GET" | "POST") {
  const target = path.join("/");
  if (!ALLOWED.some((re) => re.test(target))) {
    return NextResponse.json({ error: `Endpoint not allowed: ${target}` }, { status: 403 });
  }
  const up = upstream();
  if ("error" in up) return NextResponse.json({ error: up.error }, { status: 503 });

  const search = request.nextUrl.search;
  const headers: Record<string, string> = { ...up.headers };
  const contentType = request.headers.get("content-type");
  if (contentType) headers["content-type"] = contentType;
  const response = await fetch(`${up.url}/${target}${search}`, {
    method,
    headers,
    body: method === "POST" ? await request.arrayBuffer() : undefined,
    cache: "no-store",
  });
  return new NextResponse(response.body, {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
  });
}

type Context = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, { params }: Context) {
  return forward(request, (await params).path, "GET");
}

export async function POST(request: NextRequest, { params }: Context) {
  return forward(request, (await params).path, "POST");
}
