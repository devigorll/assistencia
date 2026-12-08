"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { extractToken } from "@/lib/repair/public";

/** Campo "Acompanhar OS": aceita o link recebido por WhatsApp ou só o código dele. */
export function TrackBox() {
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function go(e: React.FormEvent) {
    e.preventDefault();
    const t = extractToken(v);
    if (!t) { setErr("Cole aqui o link de acompanhamento que enviamos por WhatsApp."); return; }
    router.push(`/acompanhar/${t}`);
  }

  return (
    <form onSubmit={go} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Link ou código de acompanhamento</span>
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input value={v} onChange={(e) => { setV(e.target.value); setErr(null); }} placeholder="Cole o link de acompanhamento" autoComplete="off" className="sh-field !min-h-12 pl-10" />
        </label>
        <button type="submit" className="sh-btn sh-btn-primary shrink-0">Ver andamento</button>
      </div>
      {err && <p role="alert" className="text-sm font-medium text-muted">{err}</p>}
    </form>
  );
}
