/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  // Lint chạy riêng (npm run lint) ở trạm "soát lỗi code" trước khi build, không chạy lại trong next build.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
