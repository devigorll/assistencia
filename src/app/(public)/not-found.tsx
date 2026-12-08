import Link from "next/link";

export default function NotFound() {
  return (
    <div className="sh-wrap max-w-xl py-32 text-center">
      <p className="sh-eyebrow mb-3">Erro 404</p>
      <h1 className="sh-display text-6xl">Produto não encontrado</h1>
      <p className="mt-4 text-muted">Ele pode ter sido desativado ou o endereço está incorreto.</p>
      <Link href="/catalogo" className="sh-btn sh-btn-primary mt-8">Voltar ao catálogo</Link>
    </div>
  );
}
