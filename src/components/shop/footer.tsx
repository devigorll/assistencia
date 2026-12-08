import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import type { Store } from "@/lib/catalog";
import { BackToTop } from "./back-to-top";
import { safeHttpUrl, whatsappHref } from "@/lib/security/urls";
import { normalizeWhatsApp } from "@/lib/whatsapp";

export function Footer({ store }: { store: Store }) {
  const wa = whatsappHref(normalizeWhatsApp(store.whatsapp));
  const col = "space-y-2 text-sm text-muted";
  const head = "sh-eyebrow mb-4 !text-ink";
  const link = "sh-link hover:text-ink";
  return (
    <footer className="sh-dark mt-24 sm:mt-32">
      <div className="sh-wrap grid gap-10 py-14 sm:py-16 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="flex items-center gap-2 text-2xl"><BrandMark size={20} /><span className="sh-display">{store.name}</span></p>
          {store.description && <p className="mt-4 max-w-xs text-sm text-muted">{store.description}</p>}
        </div>
        <div className={`${col} md:col-span-2`}>
          <p className={head}>Navegue</p>
          <p><Link className={link} href="/servicos">Serviços</Link></p>
          <p><Link className={link} href="/solicitar">Solicitar orçamento</Link></p>
          <p><Link className={link} href="/acompanhar">Acompanhar OS</Link></p>
          <p><Link className={link} href="/catalogo">Produtos</Link></p>
          <p><Link className={link} href="/carrinho">Sacola</Link></p>
        </div>
        <div className={`${col} md:col-span-2`}>
          <p className={head}>Atendimento</p>
          {wa && <p><a className={link} href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a></p>}
          {store.phone && <p>{store.phone}</p>}
          {store.address && <p>{store.address}</p>}
          {Object.entries(store.opening_hours).map(([k, v]) => <p key={k}>{k}: {v}</p>)}
        </div>
        <div className={`${col} md:col-span-3`}>
          <p className={head}>Entrega e retirada</p>
          {store.delivery_info && <p>{store.delivery_info}</p>}
          {store.pickup_info && <p>{store.pickup_info}</p>}
          {Object.entries(store.social_links).map(([k, v]) => {
            const href = safeHttpUrl(v); // só http(s): um "javascript:" cadastrado por engano ou má-fé nunca vira link
            return href ? <p key={k}><a className={link} href={href} target="_blank" rel="noopener noreferrer">{k}</a></p> : null;
          })}
        </div>
      </div>

      <div aria-hidden="true" className="sh-wrap overflow-hidden">
        <p className="sh-display select-none whitespace-nowrap text-center text-[clamp(3.5rem,19vw,17rem)] leading-[0.8] text-ink/10">{store.name}</p>
      </div>

      <div className="sh-wrap flex items-center justify-between border-t border-line py-5 text-xs text-muted">
        <span>© {new Date().getFullYear()} {store.name}</span>
        <BackToTop />
      </div>
    </footer>
  );
}
