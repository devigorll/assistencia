import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/catalog";
import { BADGE_LABEL, basePrice, isSoldOut } from "@/lib/product-utils";
import { formatBRL } from "@/lib/format";

const chip = "bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ink";

export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const images = [...product.product_images].sort((a, b) => a.position - b.position);
  const img = images[0]?.url ?? null;
  const hover = images[1]?.url ?? null;
  const soldOut = isSoldOut(product);
  const price = basePrice(product);
  const off = product.promo_price ? Math.round((1 - product.promo_price / product.price) * 100) : 0;
  const sizes = [...new Set(product.product_variants.filter((v) => v.stock > 0).map((v) => v.size).filter(Boolean))];

  return (
    <Link href={`/produto/${product.slug}`} className="group block">
      <div className="sh-media aspect-[4/5]">
        {img && (
          <Image src={img} alt={product.name} fill priority={priority} unoptimized={img.endsWith(".svg")}
            sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
            className={`object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.05] ${soldOut ? "opacity-50" : ""}`} />
        )}
        {hover && !soldOut && (
          <Image src={hover} alt="" fill unoptimized={hover.endsWith(".svg")} sizes="(min-width:1024px) 25vw, 33vw"
            className="object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
        )}

        <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {soldOut && <span className={chip}>Esgotado</span>}
          {!soldOut && product.badge && <span className={chip}>{BADGE_LABEL[product.badge]}</span>}
          {!soldOut && off > 0 && <span className="bg-ink px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-app">-{off}%</span>}
        </div>

        {/* Tamanhos disponíveis: surgem ao passar o mouse (computador) ou ao focar pelo teclado */}
        {!soldOut && sizes.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-full bg-surface/95 px-3 py-2.5 text-center text-xs font-semibold transition-transform duration-300 ease-brand group-hover:translate-y-0 group-focus-visible:translate-y-0">
            <span className="text-muted">Tamanhos </span>{sizes.join(" · ")}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[0.95rem] font-semibold leading-snug">{product.name}</p>
          <p className="truncate text-sm text-muted">{product.categories?.name}</p>
        </div>
        <p className="shrink-0 text-right text-[0.95rem] font-semibold">
          {formatBRL(price)}
          {product.promo_price && <span className="block text-xs font-normal text-muted line-through">{formatBRL(product.price)}</span>}
        </p>
      </div>
    </Link>
  );
}
