"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";

/** Botão fixo de WhatsApp (canto inferior direito). Some na sacola, que já tem o próprio botão de WhatsApp. */
export function WhatsAppFab({ href }: { href: string }) {
  const path = usePathname();
  if (path.startsWith("/carrinho")) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Conversar com a loja no WhatsApp"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-14 items-center gap-2 rounded-2xl bg-[#1b3fa0] pl-4 pr-5 font-semibold text-white shadow-[0_10px_30px_rgba(7,19,48,0.35)] transition hover:bg-[#16348a] active:scale-95 sm:right-6">
      <MessageCircle size={22} />
      <span className="hidden text-sm sm:inline">WhatsApp</span>
    </a>
  );
}
