/** Esqueleto exibido enquanto a próxima página carrega (a navegação nunca fica "parada"). */
export default function Loading() {
  return (
    <div className="sh-wrap py-10" aria-busy="true" aria-label="Carregando">
      <div className="sh-skeleton h-12 w-2/3 max-w-md" />
      <div className="sh-skeleton mt-3 h-4 w-40" />
      <div className="mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <div className="sh-skeleton aspect-[4/5]" />
            <div className="sh-skeleton mt-3 h-4 w-3/4" />
            <div className="sh-skeleton mt-2 h-4 w-1/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
