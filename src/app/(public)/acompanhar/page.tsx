import type { Metadata } from "next";
import { TrackBox } from "@/components/shop/track-box";

export const metadata: Metadata = { title: "Acompanhar ordem de serviço", robots: { index: false, follow: false } };

export default function TrackIndexPage() {
  return (
    <div className="sh-wrap max-w-2xl pb-6 pt-10 sm:pt-14">
      <p className="sh-eyebrow mb-2">Ordem de serviço</p>
      <h1 className="sh-display text-4xl sm:text-5xl">Acompanhar andamento</h1>
      <p className="mt-3 text-muted">Cole abaixo o link de acompanhamento que enviamos para você por WhatsApp. Por segurança, não é possível consultar apenas pelo número da OS.</p>
      <div className="mt-8"><TrackBox /></div>
    </div>
  );
}
