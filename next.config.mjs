// Plain JS config: the runtime image prunes devDependencies, so a TS config
// (which needs the typescript package at `next start`) would break in-container.
/** @type {import('next').NextConfig} */
const nextConfig = {};

export default nextConfig;
