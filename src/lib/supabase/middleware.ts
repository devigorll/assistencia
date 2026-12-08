import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions } from "@/lib/supabase/cookie-options";

type CookieToSet = { name: string; value: string; options: CookieOptions };

function redirectTo(request: NextRequest, session: NextResponse, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  const res = NextResponse.redirect(url);
  // Preserva cookies de sessão renovados durante o redirecionamento.
  session.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: authCookieOptions,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isLogin = path === "/admin/login";
  const isMfa = path === "/admin/login/verificacao";

  // Sem sessão válida: só a tela de login. (O usuário é validado no servidor do Auth, não apenas lido do cookie.)
  if (!user) return isLogin ? response : redirectTo(request, response, "/admin/login");

  // Quem ativou a verificação em duas etapas precisa concluí-la (AAL2) antes de qualquer outra rota do painel
  // Os fatores vêm do servidor de autenticação (getUser) e o nível atual vem do JWT assinado. NÃO usar "nextLevel":
  // ele é calculado a partir do usuário guardado no cookie, que o próprio cliente consegue editar.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasVerifiedFactor = (user.factors ?? []).some((f) => f.status === "verified");
  const needsMfa = hasVerifiedFactor && aal?.currentLevel !== "aal2";
  if (needsMfa) return isMfa ? response : redirectTo(request, response, "/admin/login/verificacao");
  if (isLogin || isMfa) return redirectTo(request, response, "/admin");
  return response;
}