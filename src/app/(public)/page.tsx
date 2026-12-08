import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, MapPin, MessageCircle, PackageCheck, Search as SearchIcon, ShieldCheck, Wrench } from "lucide-react";
import { ProductCard } from "@/components/shop/product-card";
import { Reveal } from "@/components/shop/reveal";
import { Hero } from "@/components/shop/hero";
import { Carousel } from "@/components/shop/carousel";
import { TrackBox } from "@/components/shop/track-box";
import { getCategories, getProducts, getStore } from "@/lib/catalog";
import { DEFAULT_CATEGORY_IMAGE } from "@/lib/defaults";
import { isValidImageUrl } from "@/lib/hero-image";
import { getPublicServices, fmtMinutes } from "@/lib/repair/public";
import { formatBRL } from "@/lib/format";
import { waText, whatsappChatUrl } from "@/lib/whatsapp";

// A empresa é resolvida pelo domínio (headers): a página é gerada a cada acesso, então preços e serviços editados no painel aparecem na hora.
export const dynamic = "force-dynamic";

const HEADLINE = "Seu celular de volta à vida.";
const STEPS = [
  { icon: ClipboardCheck, title: "Solicite", text: "Peça o orçamento aqui no site ou traga o aparelho até a loja." },
  { icon: SearchIcon, title: "Avaliamos", text: "Diagnosticamos o defeito e enviamos o orçamento antes de qualquer conserto." },
  { icon: Wrench, title: "Você aprova, nós consertamos", text: "Só começamos depois da sua aprovação. Acompanhe cada etapa online." },
  { icon: PackageCheck, title: "Retire com garantia", text: "Aviso de aparelho pronto e garantia registrada no comprovante." },
];

export default async function HomePage() {
  const store = await getStore();
  const [products, services, categories] = await Promise.all([getProducts(), getPublicServices(store.store_id), getCategories()]);
  // Imagem de cada categoria: a escolhida no painel (Configurações > Personalização). Sem ela, a imagem padrão.
  const tiles = categories.map((c) => ({ ...c, image: isValidImageUrl(c.image_url) ? c.image_url : DEFAULT_CATEGORY_IMAGE }));
  const available = products.filter((p) => p.product_variants.some((v) => v.stock > 0));
  const shown = (available.filter((p) => p.is_featured).length >= 4 ? available.filter((p) => p.is_featured) : available).slice(0, 8);
  const warranty = services.length ? Math.max(...services.map((s) => s.warranty_days)) : null;
  const wa = whatsappChatUrl(store.whatsapp, waText.budget(store.name));
  const maps = store.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.address)}` : null;
  const hours = Object.entries(store.opening_hours ?? {});

  return (
    <>
      <Hero headline={HEADLINE} description={store.description} warrantyDays={warranty && warranty > 0 ? warranty : null} />

      {services.length > 0 && (
        <section id="servicos" className="sh-wrap pt-16 sm:pt-24" aria-label="Serviços">
          <Reveal className="mb-6 flex items-end justify-between gap-4 sm:mb-8">
            <div><p className="sh-eyebrow mb-2">O que fazemos</p><h2 className="sh-display text-3xl sm:text-5xl">Serviços</h2></div>
            <Link href="/servicos" className="sh-link shrink-0 text-sm font-semibold">Ver todos</Link>
          </Reveal>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {services.slice(0, 6).map((s, i) => (
              <Reveal key={s.id} delay={(i % 3) * 0.06} y={18}>
                <Link href={`/solicitar?servico=${encodeURIComponent(s.name)}`} className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-line bg-surface p-5 transition duration-300 hover:-translate-y-1 hover:border-accent hover:shadow-[var(--shadow)]">
                  <div>
                    <span className="mb-3 grid size-10 place-items-center rounded-xl bg-accent/10 text-accent"><Wrench size={20} /></span>
                    <h3 className="text-lg font-bold">{s.name}</h3>
                    {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div><p className="text-xs text-muted">a partir de</p><p className="text-xl font-black">{formatBRL(Number(s.price))}</p></div>
                    <span className="flex items-center gap-1 text-sm font-semibold text-accent">{fmtMinutes(s.estimated_minutes) ?? "Solicitar"} <ArrowRight size={16} className="transition-transform duration-300 group-hover:translate-x-1" /></span>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      <section className="sh-wrap pt-16 sm:pt-24" aria-label="Como funciona">
        <Reveal className="mb-8"><p className="sh-eyebrow mb-2">Simples e transparente</p><h2 className="sh-display text-3xl sm:text-5xl">Como funciona</h2></Reveal>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.07} y={18}>
              <li className="h-full rounded-2xl bg-surface-2 p-5">
                <div className="mb-4 flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-accent text-accent-ink"><s.icon size={20} /></span><span className="text-3xl font-black text-line">{i + 1}</span></div>
                <h3 className="font-bold">{s.title}</h3><p className="mt-1 text-sm text-muted">{s.text}</p>
              </li>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="sh-wrap pt-16 sm:pt-24" aria-label="Acompanhar ordem de serviço">
        <Reveal>
          <div className="sh-invert grid items-center gap-6 rounded-3xl p-6 sm:p-10 lg:grid-cols-2">
            <div><p className="sh-eyebrow mb-2">Já deixou o aparelho conosco?</p><h2 className="sh-display text-3xl sm:text-4xl">Acompanhe sua ordem de serviço</h2>
              <p className="mt-2 text-muted">Cole o link que enviamos por WhatsApp e veja o andamento, aprove o orçamento e saiba quando retirar.</p></div>
            <TrackBox />
          </div>
        </Reveal>
      </section>

      {(shown.length > 0 || tiles.length > 0) && (
        <section className="sh-wrap pt-16 sm:pt-24" aria-label="Produtos">
          <Reveal className="mb-6 flex items-end justify-between gap-4">
            <div><p className="sh-eyebrow mb-2">Loja</p><h2 className="sh-display text-3xl sm:text-5xl">Acessórios e peças</h2></div>
            <Link href="/catalogo" className="sh-link shrink-0 text-sm font-semibold">Ver tudo</Link>
          </Reveal>
          {tiles.length > 0 && (
            <div className="sh-hide-scroll -mx-4 mb-8 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
              {tiles.map((c) => (
                <Link key={c.id} href={`/catalogo?categoria=${c.slug}`} className="group relative block aspect-[4/5] w-[42%] shrink-0 snap-start overflow-hidden rounded-2xl bg-surface-2 sm:w-auto">
                  <Image src={c.image} alt="" fill unoptimized={c.image.endsWith(".svg")} sizes="(min-width:1024px) 20vw, (min-width:640px) 33vw, 42vw" className="object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.05]" />
                  <span className="absolute inset-0 bg-gradient-to-t from-[#071330]/80 via-transparent to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 p-3 text-base font-bold leading-tight text-white sm:p-4">{c.name}</span>
                </Link>
              ))}
            </div>
          )}
          {shown.length > 0 && <Carousel label="Produtos em destaque">
            {shown.map((p, i) => (
              <div key={p.id} className="w-[62%] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]"><ProductCard product={p} priority={i < 2} /></div>
            ))}
          </Carousel>}
        </section>
      )}

      <section className="sh-wrap pt-16 sm:pt-24" aria-label="Contato">
        <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
          <div className="bg-surface p-6 sm:p-8"><ShieldCheck size={26} strokeWidth={1.6} /><h3 className="mt-4 text-xl font-bold">Garantia no serviço</h3><p className="mt-2 text-sm text-muted">Cada ordem de serviço sai com garantia registrada no comprovante.</p></div>
          <div className="bg-surface p-6 sm:p-8"><MapPin size={26} strokeWidth={1.6} /><h3 className="mt-4 text-xl font-bold">Onde estamos</h3>
            <p className="mt-2 text-sm text-muted">{store.address ?? "Fale conosco para saber o endereço."}</p>
            {maps && <a href={maps} target="_blank" rel="noopener noreferrer" className="sh-link mt-2 inline-block text-sm font-semibold">Ver no mapa</a>}
            {hours.length > 0 && <ul className="mt-2 space-y-0.5 text-sm text-muted">{hours.map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>}</div>
          <div className="bg-surface p-6 sm:p-8"><MessageCircle size={26} strokeWidth={1.6} /><h3 className="mt-4 text-xl font-bold">Fale com a gente</h3>
            <p className="mt-2 text-sm text-muted">Tire dúvidas e peça orçamento pelo WhatsApp.</p>
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="sh-btn sh-btn-outline mt-4 !min-h-10">Chamar no WhatsApp</a>}</div>
        </div>
      </section>
    </>
  );
}
