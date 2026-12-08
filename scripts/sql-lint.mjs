// Verificador ESTÁTICO de SQL (não executa nada, não substitui rodar no Postgres). Pega erros comuns antes do deploy:
// parênteses/aspas/dollar-quote desbalanceados, BEGIN/END de plpgsql, placeholders do RAISE, e regras de segurança.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "supabase/migrations");
const problems = [];
const p = (f, m) => problems.push(`[${f}] ${m}`);
if (!existsSync(dir)) { console.log("sem supabase/migrations"); process.exit(0); }

for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  const raw = readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n");

  // Tokeniza: ignora comentários, strings e blocos $tag$...$tag$ ao contar parênteses
  let depth = 0, i = 0, line = 1; const dollar = [];
  const n = raw.length;
  while (i < n) {
    const c = raw[i], two = raw.slice(i, i + 2);
    if (c === "\n") line++;
    if (two === "--") { while (i < n && raw[i] !== "\n") i++; continue; }
    if (two === "/*") { const e = raw.indexOf("*/", i + 2); if (e < 0) { p(f, `comentário /* sem fechar (linha ${line})`); break; } i = e + 2; continue; }
    if (c === "'") { i++; while (i < n) { if (raw[i] === "'" && raw[i + 1] === "'") { i += 2; continue; } if (raw[i] === "'") break; if (raw[i] === "\n") line++; i++; } if (i >= n) { p(f, `aspas simples sem fechar (linha ${line})`); break; } i++; continue; }
    if (c === "$") {
      const m = raw.slice(i).match(/^\$([A-Za-z_]*)\$/);
      if (m) {
        const tag = m[0]; const e = raw.indexOf(tag, i + tag.length);
        if (e < 0) { p(f, `bloco ${tag} sem fechar (linha ${line})`); break; }
        const body = raw.slice(i + tag.length, e); dollar.push({ tag, body, line });
        line += (raw.slice(i, e + tag.length).match(/\n/g) ?? []).length; i = e + tag.length; continue;
      }
    }
    if (c === "(") depth++; if (c === ")") { depth--; if (depth < 0) { p(f, `')' sobrando (linha ${line})`); depth = 0; } }
    i++;
  }
  if (depth !== 0) p(f, `parênteses desbalanceados (saldo ${depth})`);

  // plpgsql: cada BEGIN e cada CASE fecham com END; placeholders do RAISE batem com os argumentos
  for (const d of dollar) {
    const body = d.body.replace(/--[^\n]*/g, "").replace(/'(?:[^']|'')*'/g, "''");
    if (/\bbegin\b/i.test(body)) {
      const begins = (body.match(/\bbegin\b/gi) ?? []).length;
      const cases = (body.match(/\bcase\b/gi) ?? []).length;
      const ends = (body.match(/\bend\b(?!\s+(?:if|loop)\b)/gi) ?? []).length;
      if (begins + cases !== ends) p(f, `bloco $$ (linha ${d.line}): ${begins} BEGIN + ${cases} CASE x ${ends} END`);
    }
    for (const m of d.body.matchAll(/raise\s+exception\s+'((?:[^']|'')*)'\s*(,[^;]*)?;/gi)) {
      const ph = (m[1].replace(/%%/g, "").match(/%/g) ?? []).length;
      let args = 0;
      if (m[2]) { let dd = 0, inS = false; args = 1; for (const ch of m[2].slice(1)) { if (ch === "'") inS = !inS; if (inS) continue; if (ch === "(") dd++; if (ch === ")") dd--; if (ch === "," && dd === 0) args++; } }
      if (ph !== args) p(f, `RAISE com ${ph} "%" e ${args} argumento(s): ${m[0].slice(0, 90)}…`);
    }
  }

  // Segurança
  const defs = [...raw.matchAll(/create (?:or replace )?function public\.(\w+)\s*\(([\s\S]*?)\)\s*([\s\S]*?)\bas \$/gi)];
  for (const m of defs) {
    const name = m[1], head = m[3];
    if (/security definer/i.test(head)) {
      if (!/set search_path/i.test(head)) p(f, `função ${name}: SECURITY DEFINER sem search_path`);
      if (!/returns trigger/i.test(head) && !new RegExp(`revoke[^;]*on function public\\.${name}\\b`, "i").test(raw)) p(f, `função ${name}: sem revoke explícito`);
    }
  }
  const loops = raw.match(/foreach t in array array\[[^\]]*\]/gi)?.join(" ") ?? "";
  for (const m of raw.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)) {
    if (!new RegExp(`alter table public\\.${m[1]}\\s+enable row level security`, "i").test(raw) && !new RegExp(`'${m[1]}'`).test(loops))
      p(f, `tabela ${m[1]} sem RLS no mesmo arquivo`);
  }
  for (const m of raw.replace(/revoke[^;]*;/gi, "").matchAll(/grant ([^;]*?) to ([^;]*anon[^;]*);/gi)) {
    const what = m[1].toLowerCase();
    if (/\b(insert|update|delete|all)\b/.test(what) && !/execute/.test(what)) p(f, `anon com escrita: grant ${m[1].slice(0, 60)}`);
  }
}
if (problems.length) { console.error(`\n✘ sql-lint: ${problems.length} problema(s)\n` + problems.map((x) => "  - " + x).join("\n") + "\n"); process.exit(1); }
console.log("✔ sql-lint: migrations sem problemas estruturais detectáveis.");
