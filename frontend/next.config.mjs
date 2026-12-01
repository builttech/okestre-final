/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Builder-generated code is runtime-correct but not always type-pristine
  // (e.g. a duplicate style key from an editing session — last one wins at
  // runtime). Don't let type nits fail a site build off-platform.
  // TypeScript errors must fail the production build.
};

export default nextConfig;
