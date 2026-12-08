import { Header } from "@/components/shop/header";
import { Footer } from "@/components/shop/footer";
import { MotionProvider } from "@/components/shop/motion-provider";
import { getCategories, getStore } from "@/lib/catalog";
import { getCurrentStore } from "@/lib/store-context";
import { WhatsAppFab } from "@/components/shop/whatsapp-fab";
import { waText, whatsappChatUrl } from "@/lib/whatsapp";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  if (!(await getCurrentStore())) {
    return (
      <main className="sh grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="sh-display text-5xl">Assistência não encontrada</h1>
          <p className="mt-3 max-w-sm text-muted">Este endereço não está associado a nenhuma assistência técnica ativa.</p>
        </div>
      </main>
    );
  }
  const [store, categories] = await Promise.all([getStore(), getCategories()]);
  // Faixa de aviso no topo: só aparece se a loja tiver um texto curto de entrega cadastrado.
  const announcement = store.delivery_info && store.delivery_info.length <= 90 ? store.delivery_info : null;
  const wa = whatsappChatUrl(store.whatsapp, waText.general(store.name));
  return (
    <div className="sh">
      <MotionProvider>
        <Header storeName={store.name} categories={categories} announcement={announcement} whatsappUrl={wa} />
        <main>{children}</main>
        <Footer store={store} />
        {wa && <WhatsAppFab href={wa} />}
      </MotionProvider>
    </div>
  );
}
