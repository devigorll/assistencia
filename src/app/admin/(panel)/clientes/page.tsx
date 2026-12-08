import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { requireRole } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { escapeLike } from "@/lib/security/urls";
import { fmtDay } from "@/lib/dates";
import { PageHeader } from "@/components/admin/page-header";

export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole(["admin", "manager", "staff"]);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const digits = q.replace(/\D/g, "");
  const supabase = await createClient();
  let query = supabase.from("customers").select("id, name, phone, email, created_at").order("name").limit(200);
  if (q) query = digits.length >= 4 ? query.ilike("phone_norm", `%${escapeLike(digits)}%`) : query.ilike("name", `%${escapeLike(q.replace(/[,()]/g, " "))}%`);
  const { data, error } = await query;
  const rows = (data ?? []) as { id: string; name: string; phone: string; email: string | null; created_at: string }[];

  return (
    <div className="space-y-5">
      <PageHeader title="Clientes" subtitle="Quem já passou pela assistência, com o histórico de aparelhos e ordens de serviço."
        actions={<Link href="/admin/clientes/novo" className="adm-btn adm-btn-primary"><Plus size={16} /> Novo cliente</Link>} />
      <form method="get" className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input name="q" defaultValue={q} maxLength={60} placeholder="Buscar por nome ou telefone" aria-label="Buscar cliente" className="adm-input pl-10" />
      </form>
      {error ? (
        <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-semibold text-bad">Não foi possível carregar os clientes. Tente novamente.</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-10 text-center text-sm text-muted">Nenhum cliente encontrado.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/clientes/${c.id}`} className="adm-card block space-y-0.5 p-4 transition hover:border-accent active:scale-[0.99]">
                <p className="font-bold text-ink">{c.name}</p>
                <p className="text-sm text-muted">{c.phone}</p>
                {c.email && <p className="truncate text-sm text-muted">{c.email}</p>}
                <p className="pt-1 text-xs text-muted">Cliente desde {fmtDay(c.created_at.slice(0, 10))}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
