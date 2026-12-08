"use client";

import Image from "next/image";
import { useRef, useState } from "react";

type Img = { url: string; alt: string | null };

/**
 * Celular/tablet: carrossel com rolagem por toque e indicador.
 * Computador: colagem editorial (a primeira foto ocupa a largura toda; as demais em duas colunas).
 * Uma única estrutura de HTML para os dois, então nenhuma imagem é carregada em duplicidade.
 */
export function ProductGallery({ images, name }: { images: Img[]; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const raf = useRef(0);

  function onScroll() {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const el = ref.current;
      if (el) setIdx(Math.round(el.scrollLeft / el.clientWidth));
    });
  }

  if (images.length === 0) return <div className="sh-media aspect-[4/5]" />;

  return (
    <div className="relative">
      <div ref={ref} onScroll={onScroll} className="sh-hide-scroll flex snap-x snap-mandatory overflow-x-auto lg:grid lg:grid-cols-2 lg:gap-2 lg:overflow-visible">
        {images.map((img, i) => (
          <div key={img.url} className={`sh-media aspect-[4/5] w-full shrink-0 snap-center ${i === 0 ? "lg:col-span-2" : ""}`}>
            <Image src={img.url} alt={img.alt ?? name} fill priority={i === 0} unoptimized={img.url.endsWith(".svg")}
              sizes={i === 0 ? "(min-width:1024px) 58vw, 100vw" : "(min-width:1024px) 29vw, 100vw"} className="object-cover" />
          </div>
        ))}
      </div>
      {images.length > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5 lg:hidden" aria-hidden="true">
          {images.map((_, i) => <span key={i} className={`h-1 rounded-full bg-surface transition-all duration-300 ${i === idx ? "w-6" : "w-1.5 opacity-60"}`} />)}
        </div>
      )}
    </div>
  );
}
