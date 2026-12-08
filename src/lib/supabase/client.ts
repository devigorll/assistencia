import { createBrowserClient } from "@supabase/ssr";
import { authCookieOptions } from "@/lib/supabase/cookie-options";
import { storeHeaders } from "@/lib/supabase/store-headers";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: authCookieOptions,
      // Mesma empresa do servidor (o layout grava o STORE_SLUG em <html data-store-slug>). O banco confere o vínculo.
      global: {
        headers: typeof document === "undefined"
          ? {}
          : storeHeaders(document.documentElement.dataset.storeSlug, window.location.hostname),
      },
    }
  );
}
