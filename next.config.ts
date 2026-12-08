import type { NextConfig } from "next";
import { buildHeaderRules } from "./config/security-headers.mjs";

const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false, // não anuncia a tecnologia do servidor
  // Cabeçalhos de segurança (CSP, HSTS, anti-enquadramento...). CSP_REPORT_ONLY=true liga o modo só-relatório (rollback seguro).
  async headers() {
    return buildHeaderRules({
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      isProd: process.env.NODE_ENV === "production",
      reportOnly: process.env.CSP_REPORT_ONLY === "true",
    });
  },
  // O Controle de caixa foi incorporado ao Dashboard: favoritos antigos continuam funcionando.
  async redirects() {
    return [
      // A aba Segurança agora é uma seção de Configurações
      { source: "/admin/seguranca", destination: "/admin/configuracoes/seguranca", permanent: true },
    ];
  },
  images: {
    remotePatterns: supabaseHost ? [{ protocol: "https", hostname: supabaseHost }] : [],
    formats: ["image/avif", "image/webp"],
  },
};
export default nextConfig;
