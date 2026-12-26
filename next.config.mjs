export default {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  experimental: { useTypeScriptCli: false, cpus: 2 },
  webpack(config, { webpack, isServer }) {
    if (!isServer)
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /^node:assert$/,
          "next/dist/compiled/assert",
        ),
      );
    return config;
  },
};
