import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // devIndicators: false,
  // The preview route can create a sandbox, which reads lib/games/runtime with
  // fs; tracing can't see that, so include it explicitly.
  outputFileTracingIncludes: {
    "/api/games/*/preview": ["./lib/games/runtime/**/*"],
  },
}

export default nextConfig
