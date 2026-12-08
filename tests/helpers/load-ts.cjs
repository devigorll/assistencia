// Carrega módulos TypeScript do projeto (com o alias "@/") direto no Node, sem build. Usa o "typescript" do próprio projeto.
const Module = require("node:module");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "../..");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith("@/")) {
    const base = path.join(root, "src", request.slice(2));
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
      const f = base + ext;
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
    }
  }
  try {
    return origResolve.call(this, request, parent, ...rest);
  } catch (e) {
    // Sem node_modules (ex.: antes do npm install): módulos de runtime viram substitutos inertes.
    // Os testes cobrem só lógica pura; nada aqui chama a rede nem renderiza React.
    if (STUBS[request]) return `stub:${request}`;
    throw e;
  }
};
const STUBS = {
  react: { cache: (fn) => fn },
  "@supabase/supabase-js": { createClient: () => { throw new Error("cliente Supabase não disponível nos testes"); } },
};
for (const [name, exp] of Object.entries(STUBS)) {
  const m = new Module(`stub:${name}`); m.exports = exp; m.loaded = true; Module._cache[`stub:${name}`] = m;
}
Module._extensions[".ts"] = function (module, filename) {
  const out = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  module._compile(out, filename);
};

module.exports = { load: (rel) => require(path.join(root, rel)), root };
