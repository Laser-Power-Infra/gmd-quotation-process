import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  transpilePackages: ["@gmd/db-quotation", "@gmd/db-tender", "@gmd/ui", "@gmd/dashboard", "@gmd/contract-review", "@gmd/physical-stock", "@gmd/stock-allocation", "@gmd/valve-serial", "@gmd/execution-registers", "@gmd/debtors", "@gmd/lc-boe", "@gmd/debtor-reminders", "@gmd/accounts-summary", "@gmd/inspection-calls", "@gmd/utility-approvals", "@gmd/drawing-followups", "@gmd/performance-certificates", "@gmd/service-orders", "@gmd/actuator-mapping", "@gmd/pending-dockets", "@gmd/order-status", "@gmd/logistics","@gmd/sales-register", "@gmd/inspection-reports", "@gmd/drawings", "@gmd/masters-core"],
  allowedDevOrigins: ['192.168.1.*', 'localhost', '127.0.0.1'],
  // `unpdf` bundles PDF.js and relies on Node-specific loading; keep it out of
  // the server bundle so the docket-creation route can `require` it natively.
  serverExternalPackages: ["unpdf"],
  // Old bookmarks: the Indent Checking page lives at /indent_listing.
  async redirects() {
    return [
      { source: "/indent_checking", destination: "/indent_listing", permanent: true },
      { source: "/raw_material/product_cost", destination: "/raw_material", permanent: false },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '100mb',
    },
    // `proxy.ts` buffers every matched request body in memory (default 10MB).
    // Docket creation POSTs base64 attachments through the proxy, so raise the
    // proxy buffer to match the Server Action limit.
    proxyClientMaxBodySize: '100mb',
  },
   images: {
    remotePatterns: [{ protocol: "https", hostname: "drive.google.com", pathname: "/thumbnail" }],
    minimumCacheTTL: 2678400,
  },
   output: "standalone",
};

export default nextConfig;
