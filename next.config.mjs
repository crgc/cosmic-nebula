/** @type {import('next').NextConfig} */

// GITHUB_ACTIONS=true is automatically set in every GitHub Actions runner.
// Locally it is unset, so basePath stays empty and the app serves from /.
const isProd = process.env.GITHUB_ACTIONS === 'true';

const nextConfig = {
  output: 'export',
  basePath: isProd ? '/cosmic-nebula' : '',
};

export default nextConfig;
