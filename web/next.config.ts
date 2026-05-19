import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/**/*": ["./china-ma-legal-bundled/**/*"],
  },
};

export default nextConfig;
