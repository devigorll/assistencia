import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ChevronRight, MessageCircle } from "lucide-react";
import { ProductCard } from "@/components/shop/product-card";
import { Reveal } from "@/components/shop/reveal";
import { getProductBySlug, getRelated, getStore, mainImage } from "@/lib/catalog";
import { waText, whatsappChatUrl } from "@/lib/whatsapp";
import { BADGE_LABEL } from "@/lib/product-utils";
import { ProductGallery } from "./product-gallery";
import { ProductPurchase } from "./product-purchase";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProductBySlug((await params).slug);
  return { title: p?.name ?? "Produto", description: p?.description ?? undefined };
}

export default async function ProductPage({ params }: Props) {
  const product = await getProductBySlug((await params).slug);
  if (!product) notFound();

  const [related, store] = await Promise.all([getRelated(product), getStore()]);
  const askWa = whatsappChatUrl(store.whatsapp, waText.product(store.name, product.name));
  const images = [...product.product_images].sort((a, b) => a.position - b.position);
  const details = [
    store.delivery_info && { title: "Entrega", text: store.delivery_info },
    store.pickup_info && { title: "Retirada na loja", text: store.pickup_info },
  ].filter(Boolean) as { title: string; text: string }[];

  return (
    <div className="sh-wrap pb-10 pt-4 sm:pt-6">
      <nav aria-label="Você está em" className="mb-4 flex items-center gap-1.5 text-xs text-muted sm:mb-6">
        <Link href="/" className="hover:text-ink">Início</Link><ChevronRight size={12} />
        <Link href="/catalogo" className="hover:text-ink">Catálogo</Link>
        {product.categories && <><ChevronRight size={12} /><Link href={`/catalogo?categoria=${product.categories.slug}`} className="hover:text-ink">{product.categories.name}</Link></>}
      </nav>

      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="-mx-4 sm:mx-0 lg:col-span-7"><ProductGallery images={images} name={product.name} /></div>

        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-[calc(var(--sh-hdr,4rem)+1.5rem)] lg:transition-[top] lg:duration-300">
            <p className="flex items-center gap-2 text-sm text-muted">
              {product.categories?.name}
              {product.badge && <span className="border border-ink px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-ink">{BADGE_LABEL[product.badge]}</span>}
            </p>
            <h1 className="sh-display mt-2 text-5xl sm:text-6xl">{product.name}</h1>
            <div className="mt-8">
              <ProductPurchase key={product.id} product={product} image={mainImage(product)} />
            </div>
            {askWa && (
              <a href={askWa} target="_blank" rel="noopener noreferrer" className="sh-link mt-4 inline-flex items-center gap-2 text-sm font-semibold">
                <MessageCircle size={16} /> Tirar dúvida sobre este produto no WhatsApp
              </a>
            )}
            {product.description && <p className="mt-8 max-w-prose border-t border-line pt-6 leading-relaxed text-muted">{product.description}</p>}
            {details.length > 0 && (
              <div className="mt-6 divide-y divide-line border-y border-line">
                {details.map((d) => (
                  <details key={d.title} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                      {d.title}<span className="text-xl leading-none transition-transform duration-300 group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 text-sm text-muted">{d.text}</p>
                  </details>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-20 sm:mt-28">
          <Reveal><h2 className="sh-display mb-6 text-4xl sm:text-5xl">Você também pode gostar</h2></Reveal>
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-4">
            {related.map((p, i) => <Reveal key={p.id} delay={i * 0.06} y={18}><ProductCard product={p} /></Reveal>)}
          </div>
        </section>
      )}
    </div>
  );
}
