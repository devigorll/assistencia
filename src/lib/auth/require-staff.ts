import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type StaffRole = "admin" | "manager" | "staff" | "technician";
export type StaffProfile = { id: string; full_name: string; role: StaffRole; store_id: string };

/** Segmento que este aplicativo atende (as contas de outro segmento não entram aqui). */
const APP_SEGMENT = "phone_repair";

export type StaffStatus =
  | { state: "anonymous" }
  | { state: "mfa-required"; user: User }
  | { state: "no-profile"; user: User }
  | { state: "inactive"; user: User }
  | { state: "store-suspended"; user: User }
  | { state: "wrong-app"; user: User }
  | { state: "error"; user: User }
  | { state: "ok"; user: User; profile: StaffProfile };

/**
 * Descobre, NO SERVIDOR, se o usuário logado é da equipe. Nunca confia só no middleware nem em nada vindo do navegador:
 * o usuário é validado no Auth (getUser) e o papel vem da tabela profiles (RLS), não de user_metadata.
 * Cacheado por requisição: layout e página compartilham o mesmo resultado sem repetir consultas.
 */
export const getStaffStatus = cache(async (): Promise<StaffStatus> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { state: "anonymous" };

  // Verificação em duas etapas: quem ativou o MFA só entra com o 2º fator concluído (AAL2)
  // Fatores: do servidor de autenticação (getUser). Nível atual: do JWT assinado. (nextLevel vem do cookie e é editável: não usar.)
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const hasVerifiedFactor = (user.factors ?? []).some((f) => f.status === "verified");
  if (hasVerifiedFactor && aal?.currentLevel !== "aal2") return { state: "mfa-required", user };

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, store_id, stores(is_active, segment)")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[auth] falha ao ler o perfil:", error.code, error.message); // detalhe só no log do servidor
    return { state: "error", user };
  }
  if (!profile) return { state: "no-profile", user };
  if (!profile.is_active) return { state: "inactive", user };
  // A loja do usuário foi suspensa pela plataforma: o painel fica bloqueado (os dados continuam guardados)
  const store = (profile as unknown as { stores: { is_active: boolean; segment: string } | null }).stores;
  if (store && store.is_active === false) return { state: "store-suspended", user };
  // Conta de uma empresa de outro segmento (ex.: loja de roupas) tentando entrar neste aplicativo
  if (store && store.segment !== APP_SEGMENT) return { state: "wrong-app", user };
  return { state: "ok", user, profile: { id: profile.id, full_name: profile.full_name, role: profile.role, store_id: profile.store_id } as StaffProfile };
});

/** Use no começo de TODA página/ação do painel (o layout sozinho não é reexecutado em navegações internas). */
export async function requireStaff(): Promise<StaffProfile> {
  const status = await getStaffStatus();
  if (status.state === "anonymous") redirect("/admin/login");
  if (status.state === "mfa-required") redirect("/admin/login/verificacao");
  if (status.state !== "ok") redirect("/admin/acesso-negado");
  return status.profile;
}

/** Papéis do atendimento/administração (tudo menos o técnico). */
export const OFFICE_ROLES: StaffRole[] = ["admin", "manager", "staff"];

/** Páginas restritas a certos papéis (ex.: técnico não vê financeiro). O banco também confere nas funções do módulo. */
export async function requireRole(roles: StaffRole[]): Promise<StaffProfile> {
  const profile = await requireStaff();
  if (!roles.includes(profile.role)) redirect(profile.role === "technician" ? "/admin/os" : "/admin");
  return profile;
}

/** Páginas e ações exclusivas de administrador (o banco também confere; isto evita sequer mostrar a tela). */
export async function requireAdmin(): Promise<StaffProfile> {
  const profile = await requireStaff();
  if (profile.role !== "admin") redirect("/admin");
  return profile;
}
