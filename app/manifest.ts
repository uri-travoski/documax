import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DocuMax",
    short_name: "DocuMax",
    description: "Self-hosted document management with AI-assisted triage",
    start_url: "/",
    display: "standalone",
    background_color: "#0d1e32",
    theme_color: "#0d1e32",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
