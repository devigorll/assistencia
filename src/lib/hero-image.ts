/** Imagem de destaque da página inicial: sorteio entre as fotos reais dos produtos disponíveis. */

export type HeroCandidate = { url: string; alt: string; slug: string };

/** Aceita só endereços http(s) ou caminhos internos (evita "javascript:", vazio, etc.). */
export const isValidImageUrl = (u: unknown): u is string =>
  typeof u === "string" && u.length > 0 && u.length <= 1000 && (/^https?:\/\//i.test(u) || u.startsWith("/"));

/** Escolhe um candidato ao acaso. `rand` é injetável para testes. Lista vazia = null (usa a imagem padrão). */
export function pickHeroImage<T>(list: T[], rand: () => number = Math.random): T | null {
  if (list.length === 0) return null;
  return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
}
