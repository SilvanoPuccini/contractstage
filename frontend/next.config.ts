import path from "node:path";

import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // The off-chain library is a local package (file:../off-chain).
  transpilePackages: ["contractstage-off-chain"],
  // Trace from the repository root so a hosted build ships the files the
  // server needs from ../off-chain (its dist and node_modules).
  outputFileTracingRoot: path.resolve(".."),
  // MeshJS reaches for Node built-ins in code paths the browser never runs.
  webpack: (webpackConfig, { isServer }) => {
    // One copy of MeshJS for the app and the off-chain library it imports.
    webpackConfig.resolve.alias = {
      ...webpackConfig.resolve.alias,
      "@meshsdk/core": path.resolve("node_modules/@meshsdk/core"),
    };
    webpackConfig.experiments = { ...webpackConfig.experiments, asyncWebAssembly: true, layers: true };
    if (!isServer) {
      webpackConfig.resolve.fallback = { ...webpackConfig.resolve.fallback, fs: false, net: false, tls: false };
    }
    return webpackConfig;
  },
};

export default config;
