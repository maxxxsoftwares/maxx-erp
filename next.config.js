/** @type {import('next').NextConfig} */
module.exports = {
  // Keep these as plain Node packages on the server. Bundling them breaks SignalR's WebSocket transport in production builds.
  experimental: {
    serverComponentsExternalPackages: ['@microsoft/signalr', 'ws', 'nodemailer'],
    // Vercel's build tracer can miss 'ws' because @microsoft/signalr requires it conditionally deep
    // inside its own code, not via a top-level import it can see. Without this, the deployed function
    // is missing node_modules/ws entirely and throws "Cannot find module 'ws'" only in production.
    outputFileTracingIncludes: {
      '/api/rates': ['./node_modules/ws/**/*'],
    },
  },
};
