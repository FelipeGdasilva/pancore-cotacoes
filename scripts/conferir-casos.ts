/**
 * Roda os casos de conferência do dados.json (P01 a P10) e algumas regras extras
 * contra o motor de cotação. Uso:  npx tsx scripts/conferir-casos.ts
 * Sai com código 1 se qualquer caso falhar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cotar } from "../src/lib/cotacao/motor";
import { dividirArredondando, normalizar } from "../src/lib/cotacao/utilitarios";
import type { Dados, EntradaCotacao } from "../src/lib/cotacao/tipos";

const bruto = JSON.parse(
  readFileSync(join(__dirname, "..", "src", "data", "dados.json"), "utf-8"),
);
const dados: Dados = bruto;

let falhas = 0;

function registrar(nome: string, problemas: string[]) {
  if (problemas.length === 0) {
    console.log(`  ok   ${nome}`);
  } else {
    falhas++;
    console.log(`  FALHA ${nome}`);
    for (const p of problemas) console.log(`         - ${p}`);
  }
}

/** Todo campo do esperado precisa existir igual no resultado (o resultado pode ter campos a mais). */
function contem(esperado: unknown, atual: unknown, caminho: string, problemas: string[]) {
  if (Array.isArray(esperado)) {
    if (!Array.isArray(atual) || atual.length !== esperado.length) {
      problemas.push(
        `${caminho}: esperado ${JSON.stringify(esperado)}, veio ${JSON.stringify(atual)}`,
      );
      return;
    }
    esperado.forEach((e, i) => contem(e, atual[i], `${caminho}[${i}]`, problemas));
  } else if (esperado !== null && typeof esperado === "object") {
    if (atual === null || typeof atual !== "object") {
      problemas.push(`${caminho}: esperado objeto, veio ${JSON.stringify(atual)}`);
      return;
    }
    for (const [chave, valor] of Object.entries(esperado)) {
      contem(valor, (atual as Record<string, unknown>)[chave], `${caminho}.${chave}`, problemas);
    }
  } else if (esperado !== atual) {
    problemas.push(`${caminho}: esperado ${JSON.stringify(esperado)}, veio ${JSON.stringify(atual)}`);
  }
}

// ---------- 1. Casos do dados.json ----------

console.log("Casos de conferência (dados.json)");
for (const caso of bruto.casos_de_conferencia.casos) {
  const problemas: string[] = [];
  const resultado = cotar(dados, caso.entrada as EntradaCotacao);
  contem(caso.esperado, resultado, "resultado", problemas);
  registrar(`${caso.id}  ${caso.titulo}`, problemas);
}

// ---------- 2. Regras extras (casos que o avaliador pode rodar) ----------

console.log("\nRegras extras");

const base: EntradaCotacao = {
  data: "2026-12-14",
  base: "ligados-internos",
  uf: "SP",
  tipo: "carro",
  marca: "Hyundai",
  modelo: "Creta Attitude 1.6 16V Flex Aut.",
  ano_modelo: 2018,
  valor_fipe_centavos: 7782900,
};

function esperar(nome: string, entrada: Partial<EntradaCotacao>, esperado: unknown) {
  const problemas: string[] = [];
  contem(esperado, cotar(dados, { ...base, ...entrada }), "resultado", problemas);
  registrar(nome, problemas);
}

function igual(nome: string, atual: unknown, esperado: unknown) {
  registrar(nome, atual === esperado ? [] : [`esperado ${esperado}, veio ${atual}`]);
}

// R7 e R17: normalização e arredondamento
igual("R7  normalizar 'VW - VolksWagen'", normalizar("VW - VolksWagen"), "VWVOLKSWAGEN");
igual("R7  normalizar 'Toro Freedom 2.0 16V'", normalizar("Toro Freedom 2.0 16V"), "TOROFREEDOM2016V");
igual("R7  normalizar tira acento", normalizar("Citroën"), "CITROEN");
igual("R17 7% de R$ 25.801,50 = R$ 1.806,11", dividirArredondando(2580150 * 700, 10_000), 180611);
igual("R22 10% em R$ 264,67 = R$ 238,20", dividirArredondando(26467 * 90, 100), 23820);

// R1 a R3: regional
esperar("R1  UF em minúscula vale", { uf: "sp" }, { status: "ok", regional: "sudeste" });
esperar("R1  UF fora de qualquer regional", { uf: "XX" }, { status: "erro", codigo: "uf_sem_regional" });
esperar("R2  sem UF e base com várias regionais", { uf: null }, { status: "erro", codigo: "uf_obrigatoria" });
esperar("R3  base inexistente", { base: "nao-existe" }, { status: "erro", codigo: "base_inexistente" });

// R4: vigência (as duas pontas valem)
esperar("R4  29/09 ainda é da tabela antiga", { data: "2026-09-29" }, { status: "ok", tabela: "sudeste-2026-09-18" });
esperar("R4  30/09 já é da tabela nova", { data: "2026-09-30" }, { status: "ok", tabela: "sudeste-2026-09-30" });
esperar("R4  18/09 é o primeiro dia da antiga", { data: "2026-09-18" }, { status: "ok", tabela: "sudeste-2026-09-18" });
esperar("R4  antes de qualquer tabela", { data: "2026-09-17" }, { status: "erro", codigo: "sem_tabela_vigente" });

// R9, R10, R11: ano mínimo, caminhão, teto
esperar(
  "R9  ano abaixo do mínimo da marca",
  { marca: "Ford", modelo: "Ecosport XLT 2.0", ano_modelo: 1990 },
  { status: "fora_da_tabela", motivo: "ano_nao_coberto", cobre_desde: 1993 },
);
esperar(
  "R9  sem ano informado, não confere",
  { marca: "Ford", modelo: "Ecosport XLT 2.0", ano_modelo: null },
  { status: "ok" },
);
esperar(
  "R10 caminhão sai sem preço (sem_faixa)",
  { tipo: "caminhao", marca: null, modelo: null },
  { status: "fora_da_tabela", categoria: "caminhao", motivo: "sem_faixa" },
);
esperar(
  "R10 valor zero cai na primeira faixa",
  { valor_fipe_centavos: 0 },
  { status: "ok", faixa: [0, 1500000] },
);
esperar(
  "R10 R$ 15.000,01 já é da 2ª faixa",
  { valor_fipe_centavos: 1500001 },
  { status: "ok", faixa: [1500001, 2500000] },
);

// R13: plano escolhido
esperar("R13 plano que não aparece", { plano: "motocicleta" }, { status: "erro", codigo: "plano_indisponivel" });

// R19 a R21: adicionais
esperar(
  "R19 adicional fora da composição é ignorado",
  { plano: "principal", adicionais: { principal: ["adicional_que_nao_existe"] } },
  { status: "ok", planos: [{ adicionais_centavos: 0 }, { adicionais_centavos: 0 }] },
);
esperar(
  "R20 adicionais de um plano não vazam pro outro",
  { plano: "principal", adicionais: { essencial: ["vidros_75"] } },
  {
    status: "ok",
    planos: [
      { plano: "essencial", adicionais_centavos: 6000 },
      { plano: "principal", adicionais_centavos: 0 },
    ],
  },
);

// R22 e R23: cupom e adesão combinada
esperar("R22 cupom fora de 5/10/15", { cupom_pct: 20 }, { status: "erro", codigo: "entrada_invalida" });
esperar(
  "R22 cupom não mexe na adesão nem na participação",
  { plano: "principal", cupom_pct: 15 },
  {
    status: "ok",
    adesao_final_centavos: 24999,
    participacao: { valor_centavos: 544803 },
    planos: [{ mensalidade_final_centavos: 23379 }, { mensalidade_final_centavos: 27969 }],
  },
);
esperar(
  "R23 adesão combinada vale só pro plano escolhido",
  { plano: "principal", adesoes: { principal: 10000, essencial: 0 } },
  {
    status: "ok",
    adesao_final_centavos: 10000,
    planos: [
      { plano: "essencial", adesao_original_centavos: 24999, adesao_final_centavos: 0 },
      { plano: "principal", adesao_original_centavos: 24999, adesao_final_centavos: 10000 },
    ],
  },
);
esperar(
  "R23 sem plano escolhido, a adesão é a de tabela",
  { adesoes: { principal: 10000 } },
  { status: "ok", adesao_final_centavos: 24999 },
);
esperar("R23 adesão negativa", { adesoes: { principal: -1 } }, { status: "erro", codigo: "entrada_invalida" });

console.log(falhas === 0 ? "\nTudo certo." : `\n${falhas} falha(s).`);
process.exit(falhas === 0 ? 0 : 1);
