import { redirect } from "next/navigation";
import { getStaffStatus } from "@/lib/auth/require-staff";
import { SignOutButton } from "@/components/admin/sign-out-button";

export const dynamic = "force-dynamic";

export default async function AccessDeniedPage() {
  const status = await getStaffStatus();
  if (status.state === "anonymous") redirect("/admin/login");
  if (status.state === "mfa-required") redirect("/admin/login/verificacao");
  if (status.state === "ok") redirect("/admin");

  const reasons = {
    "no-profile": "Seu login existe, mas não é membro da equipe desta empresa. Peça ao responsável pela plataforma para incluí-lo (platform_add_member).",
    inactive: "Seu usuário está desativado. Peça a um administrador para reativá-lo.",
    "store-suspended": "A loja associada a esta conta está suspensa. Entre em contato com o suporte da plataforma.",
    "wrong-app": "Esta conta pertence a outro aplicativo da plataforma e não tem acesso a este painel.",
    error: "Não foi possível verificar suas permissões. Tente novamente em instantes.",
  } as const;

  return (
    <main className="adm-bg flex min-h-dvh items-center justify-center p-4">
      <div className="adm-card w-full max-w-md space-y-4 p-6 sm:p-8">
        <h1 className="text-2xl font-black tracking-tight text-ink">Acesso negado</h1>
        <p className="text-muted">{reasons[status.state]}</p>
        <p className="text-sm text-muted">Conta: <strong className="text-ink">{status.user.email}</strong></p>
        <SignOutButton className="w-full" />
      </div>
    </main>
  );
}
