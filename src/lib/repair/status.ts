// Status da ordem de serviço: rótulos, cores e regras de transição.
// IMPORTANTE: as transições espelham a função SQL public.repair_allowed_transitions (migration 0019).
// O banco é quem decide; isto serve para mostrar só os botões possíveis. O teste tests/repair-status.test.mjs
// compara este mapa com o SQL e falha se divergirem.

export const STATUSES = [
  "awaiting_evaluation", "in_analysis", "awaiting_approval", "awaiting_parts", "in_repair",
  "completed", "delivered", "cancelled", "budget_rejected",
] as const;
export type ServiceStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<ServiceStatus, string> = {
  awaiting_evaluation: "Aguardando avaliação",
  in_analysis: "Em análise técnica",
  awaiting_approval: "Aguardando aprovação do orçamento",
  awaiting_parts: "Aguardando peças",
  in_repair: "Em manutenção",
  completed: "Serviço concluído",
  delivered: "Entregue",
  cancelled: "Cancelado",
  budget_rejected: "Orçamento reprovado",
};

/** Versão curta para etiquetas e gráficos. */
export const STATUS_SHORT: Record<ServiceStatus, string> = {
  awaiting_evaluation: "Avaliação",
  in_analysis: "Análise",
  awaiting_approval: "Orçamento",
  awaiting_parts: "Peças",
  in_repair: "Manutenção",
  completed: "Concluído",
  delivered: "Entregue",
  cancelled: "Cancelado",
  budget_rejected: "Reprovado",
};

/** Mensagem padrão ao cliente para cada status (aparece no acompanhamento). */
export const STATUS_CUSTOMER_TEXT: Record<ServiceStatus, string> = {
  awaiting_evaluation: "Recebemos o seu aparelho e ele aguarda avaliação.",
  in_analysis: "Nosso técnico está analisando o aparelho.",
  awaiting_approval: "O orçamento está pronto e aguarda a sua aprovação.",
  awaiting_parts: "Estamos aguardando a chegada das peças.",
  in_repair: "O reparo está em andamento.",
  completed: "O serviço foi concluído. Seu aparelho está pronto para retirada!",
  delivered: "Aparelho entregue. Obrigado pela confiança!",
  cancelled: "Esta ordem de serviço foi cancelada.",
  budget_rejected: "O orçamento foi recusado. O aparelho está disponível para retirada.",
};

export type StatusKind = "open" | "waiting" | "done" | "closed";
export const STATUS_KIND: Record<ServiceStatus, StatusKind> = {
  awaiting_evaluation: "open", in_analysis: "open", in_repair: "open",
  awaiting_approval: "waiting", awaiting_parts: "waiting",
  completed: "done", delivered: "closed", cancelled: "closed", budget_rejected: "waiting",
};

/** Classes (tokens do tema) por status — cor + texto, nunca só cor. */
export const STATUS_TONE: Record<ServiceStatus, string> = {
  awaiting_evaluation: "bg-surface-2 text-ink",
  in_analysis: "bg-accent/15 text-accent",
  awaiting_approval: "bg-warn/15 text-warn",
  awaiting_parts: "bg-warn/15 text-warn",
  in_repair: "bg-accent/15 text-accent",
  completed: "bg-good/15 text-good",
  delivered: "bg-good/15 text-good",
  cancelled: "bg-bad/15 text-bad",
  budget_rejected: "bg-bad/15 text-bad",
};

export const TRANSITIONS: Record<ServiceStatus, readonly ServiceStatus[]> = {
  awaiting_evaluation: ["in_analysis", "cancelled"],
  in_analysis: ["awaiting_approval", "cancelled"],
  awaiting_approval: ["awaiting_parts", "in_repair", "budget_rejected", "cancelled"],
  awaiting_parts: ["in_repair", "cancelled"],
  in_repair: ["awaiting_parts", "completed", "cancelled"],
  completed: ["delivered", "in_repair"],
  budget_rejected: ["delivered", "awaiting_approval"],
  delivered: [],
  cancelled: [],
};

/** O técnico só executa estas mudanças (o banco confere de novo). */
export const TECHNICIAN_TARGETS: readonly ServiceStatus[] = ["in_analysis", "awaiting_approval", "awaiting_parts", "in_repair", "completed"];

/** OS "em aberto" (ainda não encerrada). */
export const isOpen = (s: ServiceStatus) => s !== "delivered" && s !== "cancelled";
/** Itens do orçamento só podem ser editados até aqui. */
export const itemsEditable = (s: ServiceStatus) => ["awaiting_evaluation", "in_analysis", "awaiting_approval", "awaiting_parts", "in_repair"].includes(s);
/** Para sair de "aguardando orçamento" para o reparo é preciso aprovação registrada. */
export const needsApproval = (from: ServiceStatus, to: ServiceStatus) => from === "awaiting_approval" && (to === "in_repair" || to === "awaiting_parts");

export function nextStatuses(from: ServiceStatus, role: string): ServiceStatus[] {
  const all = [...TRANSITIONS[from]];
  return role === "technician" ? all.filter((s) => TECHNICIAN_TARGETS.includes(s)) : all;
}

export const isServiceStatus = (v: unknown): v is ServiceStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);

/** Linha do tempo "feliz" mostrada ao cliente (as etapas até a entrega). */
export const PROGRESS_STEPS: ServiceStatus[] = ["awaiting_evaluation", "in_analysis", "awaiting_approval", "in_repair", "completed", "delivered"];
export function progressIndex(s: ServiceStatus): number {
  if (s === "awaiting_parts") return PROGRESS_STEPS.indexOf("in_repair");
  if (s === "budget_rejected") return PROGRESS_STEPS.indexOf("awaiting_approval");
  if (s === "cancelled") return -1;
  return PROGRESS_STEPS.indexOf(s);
}
