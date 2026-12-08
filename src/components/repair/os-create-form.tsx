"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, UserPlus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/security/errors";
import { escapeLike } from "@/lib/security/urls";
import type { TeamMember } from "@/lib/repair/types";

type Cust = { id: string; name: string; phone: string };
type Dev = { id: string; brand: string; model: string; color: string | null };

const BRANDS = ["Apple", "Samsung", "Motorola", "Xiaomi", "LG", "Asus", "Realme", "Infinix", "Nokia", "Positivo", "Multilaser"];
const PROBLEMS = ["Tela quebrada", "Não carrega", "Não liga", "Bateria viciada", "Molhou", "Sem áudio", "Câmera com defeito", "Travando/lento"];
const lbl = "block text-xs font-medium text-muted";

export function OsCreateForm({ team }: { team: TeamMember[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"search" | "new">("search");
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Cust[]>([]);
  const [cust, setCust] = useState<Cust | null>(null);
  const [devices, setDevices] = useState<Dev[]>([]);
  const [deviceId, setDeviceId] = useState<string>("new");
  const [nc, setNc] = useState({ name: "", phone: "", email: "" });
  const [dv, setDv] = useState({ brand: "", model: "", color: "", imei: "", accessories: "" });
  const [f, setF] = useState({ problem: "", defect: "", notes: "", est: "", tech: "", warranty: "90" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // busca de clientes (nome ou telefone), com pequena espera entre as teclas
  useEffect(() => {
    const term = q.trim();
    if (mode !== "search" || term.length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      const digits = term.replace(/\D/g, "");
      const col = digits.length >= 4 ? "phone_norm" : "name";
      const pattern = col === "phone_norm" ? `%${escapeLike(digits)}%` : `%${escapeLike(term.replace(/[,()]/g, " "))}%`;
      const { data } = await createClient().from("customers").select("id, name, phone").ilike(col, pattern).order("name").limit(8);
      setResults((data ?? []) as Cust[]);
    }, 300);
    return () => clearTimeout(t);
  }, [q, mode]);

  async function pick(c: Cust) {
    setCust(c); setResults([]); setQ("");
    const { data } = await createClient().from("devices").select("id, brand, model, color").eq("customer_id", c.id).order("created_at", { ascending: false });
    const list = (data ?? []) as Dev[];
    setDevices(list); setDeviceId(list[0]?.id ?? "new");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (mode === "search" && !cust) { setError("Escolha um cliente ou cadastre um novo."); return; }
    const newDevice = mode === "new" || deviceId === "new";
    const data: Record<string, unknown> = {
      reported_problem: f.problem, defect_description: f.defect, notes: f.notes,
      estimated_completion_at: f.est || null, technician_id: f.tech || null, warranty_days: Number(f.warranty) || 0,
    };
    if (mode === "search" && cust) data.customer_id = cust.id; else data.customer = nc;
    if (newDevice) data.device = dv; else data.device_id = deviceId;

    setBusy(true);
    const { data: res, error: err } = await createClient().rpc("repair_create_service_order", { p_data: data });
    if (err) { setBusy(false); setError(friendlyError(err)); return; }
    const r = res as { id: string } | null;
    if (!r?.id) { setBusy(false); setError("Não foi possível abrir a OS."); return; }
    router.push(`/admin/os/${r.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {/* Cliente */}
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Cliente</h2>
          <div className="flex rounded-xl border border-line p-1" role="radiogroup" aria-label="Cliente">
            {[{ v: "search", t: "Já cadastrado" }, { v: "new", t: "Novo cliente" }].map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={mode === o.v} onClick={() => { setMode(o.v as "search" | "new"); setCust(null); setDeviceId("new"); }}
                className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition ${mode === o.v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink"}`}>{o.t}</button>
            ))}
          </div>
        </div>

        {mode === "search" ? (
          cust ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3">
              <div><p className="font-bold text-ink">{cust.name}</p><p className="text-sm text-muted">{cust.phone}</p></div>
              <button type="button" onClick={() => { setCust(null); setDevices([]); setDeviceId("new"); }} className="adm-btn min-h-9 px-3" aria-label="Trocar cliente"><X size={14} /> Trocar</button>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="relative block">
                <span className="sr-only">Buscar cliente</span>
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite o nome ou o telefone" className="adm-input pl-9" autoComplete="off" />
              </label>
              {results.length > 0 && (
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                  {results.map((c) => (
                    <li key={c.id}><button type="button" onClick={() => void pick(c)} className="flex w-full items-center justify-between gap-3 p-3 text-left transition hover:bg-surface-2">
                      <span className="font-semibold text-ink">{c.name}</span><span className="text-sm text-muted">{c.phone}</span></button></li>
                  ))}
                </ul>
              )}
              {q.trim().length >= 2 && results.length === 0 && <p className="text-sm text-muted">Nenhum cliente encontrado. Use “Novo cliente”.</p>}
            </div>
          )
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={lbl}>Nome<input required minLength={2} maxLength={120} value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} className="adm-input mt-1" autoComplete="off" /></label>
            <label className={lbl}>Telefone / WhatsApp<input required inputMode="tel" maxLength={30} value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} placeholder="(11) 98888-7777" className="adm-input mt-1" /></label>
            <label className={`${lbl} sm:col-span-2`}>E-mail <span className="font-normal">(opcional)</span><input type="email" maxLength={254} value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} className="adm-input mt-1" /></label>
          </div>
        )}
      </section>

      {/* Aparelho */}
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Aparelho</h2>
        {mode === "search" && cust && devices.length > 0 && (
          <label className={lbl}>Aparelho do cliente
            <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="adm-input mt-1">
              {devices.map((d) => <option key={d.id} value={d.id}>{d.brand} {d.model}{d.color ? ` · ${d.color}` : ""}</option>)}
              <option value="new">+ Outro aparelho</option>
            </select>
          </label>
        )}
        {(mode === "new" || deviceId === "new") && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={lbl}>Marca<input required maxLength={40} list="brands" value={dv.brand} onChange={(e) => setDv({ ...dv, brand: e.target.value })} className="adm-input mt-1" /></label>
            <datalist id="brands">{BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
            <label className={lbl}>Modelo<input required maxLength={60} value={dv.model} onChange={(e) => setDv({ ...dv, model: e.target.value })} placeholder="Ex.: Galaxy A54" className="adm-input mt-1" /></label>
            <label className={lbl}>Cor <span className="font-normal">(opcional)</span><input maxLength={30} value={dv.color} onChange={(e) => setDv({ ...dv, color: e.target.value })} className="adm-input mt-1" /></label>
            <label className={lbl}>IMEI / série <span className="font-normal">(opcional)</span><input maxLength={20} value={dv.imei} onChange={(e) => setDv({ ...dv, imei: e.target.value })} className="adm-input mt-1" /></label>
            <label className={`${lbl} sm:col-span-2`}>Acessórios deixados <span className="font-normal">(carregador, capa, chip...)</span><input maxLength={300} value={dv.accessories} onChange={(e) => setDv({ ...dv, accessories: e.target.value })} className="adm-input mt-1" /></label>
          </div>
        )}
        <p className="text-xs text-muted">Não anote a senha do aparelho aqui. Se precisar dela, combine com o cliente fora do sistema.</p>
      </section>

      {/* Problema */}
      <section className="adm-card space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">Atendimento</h2>
        <div>
          <label className={lbl}>Problema relatado pelo cliente
            <textarea required minLength={3} maxLength={500} rows={3} value={f.problem} onChange={(e) => setF({ ...f, problem: e.target.value })} className="adm-input mt-1 !h-auto" />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {PROBLEMS.map((p) => <button key={p} type="button" className="adm-chip" onClick={() => setF({ ...f, problem: f.problem ? `${f.problem}; ${p.toLowerCase()}` : p })}>{p}</button>)}
          </div>
        </div>
        <label className={lbl}>Detalhes do defeito / estado do aparelho <span className="font-normal">(opcional)</span>
          <textarea maxLength={2000} rows={2} value={f.defect} onChange={(e) => setF({ ...f, defect: e.target.value })} className="adm-input mt-1 !h-auto" />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={lbl}>Previsão de conclusão<input type="date" value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })} className="adm-input mt-1" /></label>
          <label className={lbl}>Técnico responsável
            <select value={f.tech} onChange={(e) => setF({ ...f, tech: e.target.value })} className="adm-input mt-1">
              <option value="">A definir</option>
              {team.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </label>
          <label className={lbl}>Garantia (dias)<input type="number" min={0} max={3650} value={f.warranty} onChange={(e) => setF({ ...f, warranty: e.target.value })} className="adm-input mt-1" /></label>
        </div>
        <label className={lbl}>Observações internas <span className="font-normal">(opcional)</span>
          <textarea maxLength={2000} rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="adm-input mt-1 !h-auto" />
        </label>
      </section>

      {error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-sm font-semibold text-bad">{error}</p>}
      <button type="submit" disabled={busy} className="adm-btn adm-btn-primary w-full sm:w-auto"><UserPlus size={16} /> {busy ? "Abrindo OS..." : "Abrir ordem de serviço"}</button>
    </form>
  );
}
