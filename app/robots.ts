import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: [
      "https://rifornio.it/sitemap.xml",
      "https://rifornio.it/prezzi-carburanti/sitemap.xml",
    ],
  };
}
