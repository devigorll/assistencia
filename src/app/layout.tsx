import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/theme-provider";

const font = Archivo({ subsets: ["latin"], variable: "--font-archivo", axes: ["wdth"] });

export const metadata: Metadata = {
  title: { default: "NovaTech Assistência Técnica", template: "%s | NovaTech" },
  description: "Conserto de celulares com orçamento claro, acompanhamento online e garantia.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning data-store-slug={process.env.STORE_SLUG || undefined}>
      <body className={`${font.variable} font-sans antialiased bg-white text-[#0b1530] dark:bg-[#050b1a] dark:text-[#e9eefb]`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}