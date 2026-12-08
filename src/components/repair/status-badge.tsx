import { STATUS_LABEL, STATUS_SHORT, STATUS_TONE, type ServiceStatus } from "@/lib/repair/status";

/** Etiqueta de status (cor + texto: o significado nunca depende só da cor). */
export function StatusBadge({ status, short = false, className = "" }: { status: ServiceStatus; short?: boolean; className?: string }) {
  return <span className={`adm-badge whitespace-nowrap ${STATUS_TONE[status]} ${className}`}>{short ? STATUS_SHORT[status] : STATUS_LABEL[status]}</span>;
}
