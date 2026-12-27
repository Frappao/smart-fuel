import type { NextConfig } from "next";

// Header di sicurezza per tutte le risposte del sito e delle API.
// Niente Content-Security-Policy completa: GA4, Adsterra e la mappa caricano
// risorse esterne e una policy rigida va prima provata in modalità
// report-only. Qui solo `frame-ancestors`, che non tocca gli script.
const securityHeaders = [
  // Il sito non va mai incorporato in pagine altrui (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La posizione serve solo a Rifornio stesso, mai a iframe di terze parti.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)",
  },
];

// Pagine comune e provincia: rese a richiesta e tenute 6 ore nella cache CDN di
// Vercel, che a differenza dell'ISR non consuma "ISR Writes". I prezzi MIMIT
// cambiano una volta al giorno. L'header vale solo per la CDN: ai browser non arriva.
const localPricesCacheHeaders = [
  {
    key: "Vercel-CDN-Cache-Control",
    value: "public, max-age=21600, stale-while-revalidate=86400",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Title, description e canonical sempre nell'<head>: con lo streaming dei
  // metadata le pagine dinamiche li metterebbero nel <body>, e la cache CDN
  // servirebbe quella versione anche ai bot che non eseguono JavaScript.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Un solo segmento, esclusa la sitemap dei comuni (che è statica).
      {
        source: "/prezzi-carburanti/:citta((?!sitemap\\.xml$)[^/]+)",
        headers: localPricesCacheHeaders,
      },
      {
        source: "/prezzi-carburanti/provincia/:provincia",
        headers: localPricesCacheHeaders,
      },
    ];
  },
};

export default nextConfig;
