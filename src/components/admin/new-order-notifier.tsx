"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BellRing, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type NewOrder = { code: string; customer_name: string; source?: string; href: string; title: string; cta: string };

export function NewOrderNotifier() {
  const router = useRouter();
  const [toast, setToast] = useState<NewOrder | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const seen = new Set<string>();
    const channel = supabase
      .channel("admin-new-orders")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const o = payload.new as NewOrder;
        if (o.source !== "admin" && !seen.has(o.code)) { seen.add(o.code); setToast({ code: o.code, customer_name: o.customer_name, href: "/admin/possiveis-vendas", title: "Você recebeu um novo pedido!", cta: "Ver pedidos da loja" }); } // pedido criado no painel não é "novo pedido de cliente"
        router.refresh(); // atualiza o contador do menu e as listas
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "service_orders" }, (payload) => {
        const o = payload.new as { code: string; source?: string };
        if (o.source === "site" && !seen.has(o.code)) { seen.add(o.code); setToast({ code: o.code, customer_name: "Solicitação pelo site", href: "/admin/os?status=awaiting_evaluation", title: "Nova solicitação de serviço!", cta: "Ver ordens de serviço" }); }
        router.refresh();
      })
      .subscribe();

    // Plano B a cada 45 s: o tempo real avalia o acesso pela empresa PRINCIPAL do login. Quem é membro de várias
    // empresas e está numa que não é a principal não recebe o aviso em tempo real; a consulta abaixo usa a empresa
    // deste painel (cabeçalho conferido no banco) e mostra o mesmo aviso. Avisos repetidos são ignorados.
    let since = new Date().toISOString();
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const now = new Date().toISOString();
      const [os, ord] = await Promise.all([
        supabase.from("service_orders").select("code, source").eq("source", "site").gt("created_at", since).order("created_at", { ascending: false }).limit(1),
        supabase.from("orders").select("code, customer_name, source").neq("source", "admin").gt("created_at", since).order("created_at", { ascending: false }).limit(1),
      ]);
      since = now;
      const o = os.data?.[0] as { code: string } | undefined;
      const d = ord.data?.[0] as { code: string; customer_name: string } | undefined;
      if (o && !seen.has(o.code)) { seen.add(o.code); setToast({ code: o.code, customer_name: "Solicitação pelo site", href: "/admin/os?status=awaiting_evaluation", title: "Nova solicitação de serviço!", cta: "Ver ordens de serviço" }); }
      else if (d && !seen.has(d.code)) { seen.add(d.code); setToast({ code: d.code, customer_name: d.customer_name, href: "/admin/possiveis-vendas", title: "Você recebeu um novo pedido!", cta: "Ver pedidos da loja" }); }
      if (o || d) router.refresh();
    }, 45000);

    return () => { clearInterval(timer); supabase.removeChannel(channel); };
  }, [router]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 10000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <AnimatePresence>
      {toast && (
        <motion.div key="toast" role="status" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
          className="adm-card fixed inset-x-3 top-3 z-[200] flex items-start gap-3 border-good/40 p-4 sm:left-auto sm:right-4 sm:top-4 sm:w-96">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-good/15 text-good"><BellRing size={20} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">{toast.title}</p>
            <p className="truncate text-sm text-muted">{toast.code} · {toast.customer_name}</p>
            <Link href={toast.href} onClick={() => setToast(null)} className="mt-2 inline-block text-sm font-semibold text-accent underline underline-offset-4">{toast.cta}</Link>
          </div>
          <button type="button" aria-label="Fechar aviso" onClick={() => setToast(null)} className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-surface-2 active:scale-90"><X size={16} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
