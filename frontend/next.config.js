/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    domains: [],
  },
  transpilePackages: [],
  // In production the frontend (Vercel) and backend (Render) live on different
  // domains. Proxy /api/* through the frontend origin so the browser only talks
  // to the frontend and auth cookies (httpOnly, SameSite=Lax, Secure in prod)
  // are sent to the backend via the proxy. Set BACKEND_URL to the backend
  // origin (e.g. https://hireflow-api.onrender.com) to enable the proxy.
  async rewrites() {
    const backendUrl = process.env.BACKEND_URL
    if (!backendUrl) return []
    return [
      {
        source: '/api/:path*',
        destination: `${backendUrl.replace(/\/$/, '')}/api/:path*`,
      },
    ]
  },
}

module.exports = nextConfig
