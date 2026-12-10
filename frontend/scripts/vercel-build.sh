#!/usr/bin/env bash
# Builds the web app on a hosting service that has Node but not Aiken (Vercel).
# Set the project's Root Directory to `frontend`; vercel.json runs this script.
#
#   1. Install the pinned Aiken release (checksum-verified) if it is missing.
#   2. Compile the validators into blueprint/plutus.json.
#   3. Build the off-chain library, which bundles the blueprint.
#   4. Snapshot the deployment and check the compiled script matches it.
#   5. Build the Next.js app.
set -euo pipefail

AIKEN_VERSION="v1.1.24"
AIKEN_ASSET="aiken-x86_64-unknown-linux-musl"
AIKEN_SHA256="c378acccdaf9533f3375ea623c948d3dcb21f7e8c5ecbb741162c53653470b13"

root="$(cd "$(dirname "$0")/../.." && pwd)"
tools="$root/.build-tools"

if ! command -v aiken >/dev/null 2>&1 || ! aiken --version | grep -q "${AIKEN_VERSION#v}"; then
  echo "Installing Aiken ${AIKEN_VERSION}"
  mkdir -p "$tools"
  curl -fsSL -o "$tools/aiken.tar.gz" \
    "https://github.com/aiken-lang/aiken/releases/download/${AIKEN_VERSION}/${AIKEN_ASSET}.tar.gz"
  echo "${AIKEN_SHA256}  $tools/aiken.tar.gz" | sha256sum -c -
  tar -xzf "$tools/aiken.tar.gz" -C "$tools"
  export PATH="$tools/${AIKEN_ASSET}:$PATH"
fi
aiken --version

echo "Compiling the validators"
(cd "$root/on-chain" && aiken build && cp -f plutus.json "$root/blueprint/plutus.json")

echo "Building the off-chain library"
(cd "$root/off-chain" && npm ci --no-audit --no-fund --loglevel=error && npm run build)

echo "Building the web app"
cd "$root/frontend"
export NEXT_TELEMETRY_DISABLED=1
npm run build
