import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { authCookieOptions } from "@/lib/supabase/cookie-options";
import { storeHeaders } from "@/lib/supabase/store-headers";

type CookieToSet = { name: string; value: string; options: CookieOptions };

export async function createClient() {
  const cookieStore = await cookies();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: authCookieOptions,
      // Empresa deste deploy: o banco confere se o usuário é membro dela (um mesmo login pode estar em várias empresas)
      global: { headers: storeHeaders(process.env.STORE_SLUG, host) },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Component: o middleware já renova a sessão.
          }
        },
      },
    }
  );
}