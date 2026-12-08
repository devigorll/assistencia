import { requireAdmin } from "@/lib/auth/require-staff";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/dates";
import { AUDIT_ACTION, AUDIT_TABLE, describeChanges, type AuditRow } from "@/lib/admin/audit";
import { SettingsSection } from "@/components/admin/settings-section";

export const dynamic = "force-dynamic";

const TONE: Record<string, string> = { INSERT: "bg-good/15 text-good", UPDATE: "bg-surface-2 text-ink", DELETE: "bg-bad/15 text-bad" };

export default async function AuditPage() {
  const profile = await requireAdmin(); // o banco também só devolve estas linhas para administradores (RLS)
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_log")
    .select("id, created_at, actor, action, table_name, row_id, label, changes")
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as AuditRow[];

  const ids = [...new Set(rows.map((r) => r.actor).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ps } = await supabase.from("store_members").select("user_id, full_name").eq("store_id", profile.store_id).in("user_id", ids);
    (ps ?? []).forEach((p) => names.set(p.user_id, p.full_name));
  }

  return (
    <SettingsSection slug="auditoria">
      {error ? (
        <p role="alert" className="rounded-xl bg-bad/15 p-4 text-sm font-semibold text-bad">
          Não foi possível carregar o histórico. Se esta é a primeira vez nesta versão, aplique a migração <code>0015_security_hardening.sql</code> no Supabase.
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">Nenhuma alteração registrada ainda.</p>
      ) : (
        <>
          <ul className="space-y-3 md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="adm-card space-y-1 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className={`adm-badge ${TONE[r.action]}`}>{AUDIT_ACTION[r.action]} · {AUDIT_TABLE[r.table_name] ?? r.table_name}</span>
                  <span className="text-xs text-muted">{fmtDateTime(r.created_at)}</span>
                </div>
                <p className="font-semibold text-ink">{r.label ?? "—"}</p>
                <p className="break-words text-sm text-muted">{describeChanges(r)}</p>
                <p className="text-xs text-muted">Por {r.actor ? names.get(r.actor) ?? "usuário removido" : "sistema / SQL"}</p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
            <table className="adm-table">
              <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Registro</th><th>Detalhes</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{fmtDateTime(r.created_at)}</td>
                    <td>{r.actor ? names.get(r.actor) ?? "usuário removido" : "sistema / SQL"}</td>
                    <td><span className={`adm-badge ${TONE[r.action]}`}>{AUDIT_ACTION[r.action]} · {AUDIT_TABLE[r.table_name] ?? r.table_name}</span></td>
                    <td className="font-semibold">{r.label ?? "—"}</td>
                    <td className="max-w-md break-words text-muted">{describeChanges(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">Mostrando as 200 alterações mais recentes. Movimentações de estoque e estornos têm histórico próprio.</p>
        </>
      )}
    </SettingsSection>
  );
}
