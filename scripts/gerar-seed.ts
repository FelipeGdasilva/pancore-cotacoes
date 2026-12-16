/**
 * Gera os arquivos SQL que carregam o dados.json no banco:
 *   supabase/seed/01..06_veiculos_<lista>.sql   (uma lista de veículos por arquivo)
 *   supabase/seed/07_configuracao.sql            (regionais, bases, planos, tabelas, faixas...)
 *
 * Uso:  npx tsx scripts/gerar-seed.ts
 * Rode os arquivos no SQL Editor do Supabase na ordem dos números: a tabela de
 * preços aponta para a lista de veículos, então as listas entram primeiro.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Dados, Faixa } from "../src/lib/cotacao/tipos";

const raiz = join(__dirname, "..");
const dados: Dados = JSON.parse(
  readFileSync(join(raiz, "src", "data", "dados.json"), "utf-8"),
);
const saida = join(raiz, "supabase", "seed");
mkdirSync(saida, { recursive: true });

/** Marca um valor que vai para uma coluna jsonb. */
class Json {
  constructor(public readonly valor: unknown) {}
}
type Valor = string | number | boolean | null | undefined | Json;

/** Texto SQL entre aspas simples, com aspas duplicadas; null vira NULL. */
function q(valor: Valor): string {
  if (valor === null || valor === undefined) return "NULL";
  if (valor instanceof Json) return `'${JSON.stringify(valor.valor).replace(/'/g, "''")}'::jsonb`;
  if (typeof valor === "number") return String(valor);
  if (typeof valor === "boolean") return valor ? "true" : "false";
  return `'${valor.replace(/'/g, "''")}'`;
}

/** Vários registros num INSERT só, com ON CONFLICT para poder rodar de novo. */
function inserir(tabela: string, colunas: string[], linhas: Valor[][], conflito: string): string {
  if (linhas.length === 0) return "";
  const valores = linhas.map((l) => `  (${l.map(q).join(", ")})`).join(",\n");
  return `insert into public.${tabela} (${colunas.join(", ")}) values\n${valores}\n${conflito};\n\n`;
}

const aviso = "-- Gerado por scripts/gerar-seed.ts a partir de src/data/dados.json. Não edite à mão.\n\n";

// ---------- 01 a 06: listas de veículos ----------

let numero = 1;
for (const [id, lista] of Object.entries(dados.listas_de_veiculos)) {
  const json = JSON.stringify(lista);
  if (json.includes("$j$")) throw new Error(`A lista ${id} contém o delimitador $j$`);
  const nome = `${String(numero).padStart(2, "0")}_veiculos_${id.replace(/[^a-z0-9]+/gi, "_")}.sql`;
  const sql =
    aviso +
    `insert into public.listas_de_veiculos (id, dados) values\n  (${q(id)}, $j$${json}$j$::jsonb)\n` +
    `on conflict (id) do update set dados = excluded.dados;\n`;
  writeFileSync(join(saida, nome), sql);
  console.log(`${nome}  ${Math.round(sql.length / 1024)} KB`);
  numero++;
}

// ---------- 07: configuração ----------

let sql = aviso;

sql += inserir("regionais", ["id", "nome"], dados.regionais.map((r) => [r.id, r.nome]),
  "on conflict (id) do update set nome = excluded.nome");

sql += inserir("regional_ufs", ["uf", "regional_id"],
  dados.regionais.flatMap((r) => r.ufs.map((uf) => [uf, r.id])),
  "on conflict (uf) do update set regional_id = excluded.regional_id");

sql += inserir("bases", ["id", "nome", "publico"], dados.bases.map((b) => [b.id, b.nome, b.publico]),
  "on conflict (id) do update set nome = excluded.nome, publico = excluded.publico");

sql += inserir("base_regionais", ["base_id", "regional_id"],
  dados.bases.flatMap((b) => b.regionais.map((r) => [b.id, r])),
  "on conflict do nothing");

sql += inserir("categorias", ["id", "nome", "tipo_veiculo", "desempate"],
  dados.categorias.map((c) => [c.id, c.nome, c.tipo_veiculo, c.desempate]),
  "on conflict (id) do update set nome = excluded.nome, tipo_veiculo = excluded.tipo_veiculo, desempate = excluded.desempate");

sql += inserir("servicos", ["id", "nome", "tipo"], dados.servicos.map((s) => [s.id, s.nome, s.tipo]),
  "on conflict (id) do update set nome = excluded.nome, tipo = excluded.tipo");

sql += inserir("adicionais", ["id", "nome", "preco_centavos"],
  dados.adicionais.map((a) => [a.id, a.nome, a.preco_centavos]),
  "on conflict (id) do update set nome = excluded.nome, preco_centavos = excluded.preco_centavos");

sql += inserir("adicional_conflitos", ["adicional_id", "conflita_com_id"],
  dados.adicionais.flatMap((a) => a.conflita_com.map((c) => [a.id, c])),
  "on conflict do nothing");

sql += inserir("planos", ["id", "nome", "descricao", "tipo_veiculo", "ordem"],
  dados.planos.map((p) => [p.id, p.nome, p.descricao ?? "", p.tipo_veiculo, p.ordem]),
  "on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, tipo_veiculo = excluded.tipo_veiculo, ordem = excluded.ordem");

sql += inserir("plano_regionais", ["plano_id", "regional_id"],
  dados.planos.flatMap((p) => p.regionais.map((r) => [p.id, r])),
  "on conflict do nothing");

sql += inserir("plano_servicos", ["plano_id", "regional_id", "posicao", "servico_id", "detalhe"],
  dados.planos.flatMap((p) =>
    Object.entries(p.composicao).flatMap(([regional, c]) =>
      c.servicos.map((s, i) => [p.id, regional, i + 1, s.servico, s.detalhe ?? null]),
    ),
  ),
  "on conflict (plano_id, regional_id, posicao) do update set servico_id = excluded.servico_id, detalhe = excluded.detalhe");

sql += inserir("plano_adicionais", ["plano_id", "regional_id", "adicional_id", "preco_centavos"],
  dados.planos.flatMap((p) =>
    Object.entries(p.composicao).flatMap(([regional, c]) =>
      c.adicionais.map((a) => [p.id, regional, a.adicional, a.preco_centavos]),
    ),
  ),
  "on conflict (plano_id, regional_id, adicional_id) do update set preco_centavos = excluded.preco_centavos");

sql += inserir("tabelas_preco",
  ["id", "regional_id", "nome", "vigente_de", "vigente_ate", "adesao_padrao_centavos", "lista_id", "teto_centavos"],
  dados.tabelas.map((t) => [
    t.id, t.regional, t.nome, t.vigente_de, t.vigente_ate, t.adesao_padrao_centavos,
    t.lista_de_veiculos, new Json(t.teto_centavos),
  ]),
  "on conflict (id) do update set regional_id = excluded.regional_id, nome = excluded.nome, vigente_de = excluded.vigente_de, vigente_ate = excluded.vigente_ate, adesao_padrao_centavos = excluded.adesao_padrao_centavos, lista_id = excluded.lista_id, teto_centavos = excluded.teto_centavos");

// Faixas: um INSERT por tabela de preços, para cada arquivo ficar de bom tamanho.
for (const t of dados.tabelas) {
  const linhas = t.faixas.map((f: Faixa) => [
    t.id,
    f.categoria,
    f.fipe_de_centavos,
    f.fipe_ate_centavos,
    f.adesao_centavos,
    f.participacao.tipo,
    f.participacao.tipo === "fixa" ? f.participacao.centavos : null,
    f.participacao.tipo === "percentual" ? f.participacao.bps : null,
    f.cobra_rastreador,
    new Json(f.mensalidades),
  ]);
  const colunas = [
    "tabela_id", "categoria_id", "fipe_de_centavos", "fipe_ate_centavos", "adesao_centavos",
    "participacao_tipo", "participacao_centavos", "participacao_bps", "cobra_rastreador", "mensalidades",
  ];
  const corpo = linhas.map((l) => `  (${l.map(q).join(", ")})`).join(",\n");
  sql +=
    `insert into public.faixas (${colunas.join(", ")}) values\n${corpo}\n` +
    "on conflict (tabela_id, categoria_id, fipe_de_centavos) do update set " +
    "fipe_ate_centavos = excluded.fipe_ate_centavos, adesao_centavos = excluded.adesao_centavos, " +
    "participacao_tipo = excluded.participacao_tipo, participacao_centavos = excluded.participacao_centavos, " +
    "participacao_bps = excluded.participacao_bps, cobra_rastreador = excluded.cobra_rastreador, " +
    "mensalidades = excluded.mensalidades;\n\n";
}

const arquivoConfig = `${String(numero).padStart(2, "0")}_configuracao.sql`;
writeFileSync(join(saida, arquivoConfig), sql);
console.log(`${arquivoConfig}  ${Math.round(sql.length / 1024)} KB`);
