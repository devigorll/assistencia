/**
 * Marca NovaTech.
 *  • Símbolo: um "N" construído com traços retos (precisão técnica) dentro de um bloco azul-noite, com a "faísca"
 *    de 4 pontas no canto — a nova estrela ("nova") que dá nome à empresa.
 *  • As cores vêm dos tokens (--nt-tile, --spark), então o símbolo acompanha o tema claro/escuro e as seções escuras.
 * O mesmo desenho está em src/app/icon.svg (favicon do site e do painel) e em public/brand/.
 */
const N_PATH = "M12 36V12h5.6l8.4 15.4V12h5v24h-5.5L17 20.6V36z";
const SPARK_PATH = "M37.5 5.5c.6 3.6 1.7 4.7 5.5 5.5-3.8.8-4.9 1.9-5.5 5.5-.6-3.6-1.7-4.7-5.5-5.5 3.8-.8 4.9-1.9 5.5-5.5z";

export function BrandMark({ size = 28, className = "", title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={`shrink-0 ${className}`} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect width="48" height="48" rx="12" fill="var(--nt-tile, #0b1a3a)" />
      <path d={N_PATH} fill="#ffffff" />
      <path d={SPARK_PATH} fill="var(--spark, #8fb0ff)" />
    </svg>
  );
}

/** Nome da empresa. Para "NovaTech", destaca "Tech" na cor de ação; outros nomes aparecem como estão. */
export function Wordmark({ name, className = "" }: { name: string; className?: string }) {
  const m = /^\s*(nova)\s*(tech)\s*$/i.exec(name);
  return (
    <span className={`font-extrabold tracking-[-0.03em] [font-stretch:112%] ${className}`}>
      {m ? (<>Nova<span className="text-accent">Tech</span></>) : name}
    </span>
  );
}

/** Símbolo + nome, usado no cabeçalho do site, no rodapé, no menu do painel e na tela de login. */
export function BrandLogo({ name, size = 30, className = "", textClassName = "" }: { name: string; size?: number; className?: string; textClassName?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <BrandMark size={size} />
      <Wordmark name={name} className={textClassName} />
    </span>
  );
}
