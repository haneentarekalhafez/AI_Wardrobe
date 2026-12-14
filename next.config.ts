import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The tagger runs only in the browser; keep Node-only ONNX/sharp out of server bundles.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "sharp"],
  turbopack: {
    resolveAlias: {
      // Never pull Node-only backends into the client bundle.
      "onnxruntime-node": { browser: "./src/lib/empty.ts" },
      sharp: { browser: "./src/lib/empty.ts" },
    },
  },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
