/**
 * Seções da página Configurações. Para ADICIONAR uma configuração nova:
 *  1) acrescente um item aqui (com os papéis que podem vê-la); 2) crie a página em
 *  app/admin/(panel)/configuracoes/<slug>/page.tsx usando <SettingsSection slug="<slug>">.
 * O menu de abas e os links se atualizam sozinhos.
 */
export type SettingsSectionDef = { slug: string; label: string; description: string; roles: readonly string[] };

const OFFICE = ["admin", "manager", "staff"] as const;

export const SETTINGS_SECTIONS: readonly SettingsSectionDef[] = [
  {
    slug: "servicos",
    label: "Serviços e preços",
    description: "Catálogo de serviços da assistência: aparece no site para os clientes e agiliza o orçamento das ordens de serviço.",
    roles: ["admin", "manager"],
  },
  {
    slug: "personalizacao",
    label: "Personalização do site",
    description: "Controle o que seus clientes veem no site, sem mexer no código.",
    roles: OFFICE,
  },
  {
    slug: "seguranca",
    label: "Segurança",
    description: "Verificação em duas etapas da sua conta e o código de 4 dígitos que autoriza estornos e alterações sensíveis. O código é guardado criptografado e conferido pelo banco de dados. Após 5 erros seguidos, fica bloqueado por 15 minutos.",
    roles: [...OFFICE, "technician"],
  },
  {
    slug: "auditoria",
    label: "Auditoria",
    description: "Histórico de quem criou, alterou ou excluiu produtos, variações, categorias, clientes, ordens de serviço, serviços, usuários e configurações. Só administradores veem esta tela.",
    roles: ["admin"],
  },
];

export type SettingsSlug = "servicos" | "personalizacao" | "seguranca" | "auditoria";
export const settingsHref = (slug: string) => `/admin/configuracoes/${slug}`;
export const sectionsFor = (role: string) => SETTINGS_SECTIONS.filter((s) => s.roles.includes(role));
