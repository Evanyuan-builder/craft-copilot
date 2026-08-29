import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // 部署到 qiangwall.cn/tiaoji/ 这种子路径时，build 前设 NEXT_BASE_PATH=/tiaoji。
  // 本地 dev 不设，就是根路径。
  // ⚠️ basePath 是编译期常量，改了必须重新 build。
  // ⚠️ Caddy 那边要用 handle 不能用 handle_path —— handle_path 会 strip 掉前缀，
  //    而开了 basePath 的 Next 期望收到带前缀的完整路径。（jiepai 当年就栽在这）
  basePath: process.env.NEXT_BASE_PATH || undefined,
};

export default nextConfig;
