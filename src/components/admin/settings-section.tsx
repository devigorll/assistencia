import type { ReactNode } from "react";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/lib/admin/settings";

/** Cabeçalho padrão de cada seção de Configurações (título e descrição vêm de lib/admin/settings.ts). */
export function SettingsSection({ slug, children }: { slug: SettingsSlug; children: ReactNode }) {
  const s = SETTINGS_SECTIONS.find((x) => x.slug === slug)!;
  return (
    <section aria-labelledby={`cfg-${slug}`} className="space-y-5">
      <div>
        <h2 id={`cfg-${slug}`} className="text-lg font-bold text-ink">{s.label}</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">{s.description}</p>
      </div>
      {children}
    </section>
  );
}
