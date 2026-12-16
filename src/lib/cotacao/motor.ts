import type {
  AdicionalCotado,
  CodigoErro,
  Dados,
  EntradaCotacao,
  Faixa,
  ListaDeVeiculos,
  MotivoForaDaTabela,
  PlanoCotado,
  ResultadoCotacao,
  ResultadoErro,
  ResultadoForaDaTabela,
  ServicoCotado,
  Tabela,
} from "./tipos";
import { dataValida, dividirArredondando, normalizar, somarDias } from "./utilitarios";

const CUPONS_VALIDOS = [5, 10, 15];
const DIAS_DE_VALIDADE = 7;

// R5: em quais categorias cada tipo de veículo pode cair.
const CATEGORIAS_POR_TIPO: Record<string, string[]> = {
  carro: ["carro", "importado", "caminhonete_especial", "van"],
  moto: ["moto"],
};

const MENSAGENS_ERRO: Record<CodigoErro, string> = {
  entrada_invalida: "Dados da cotação inválidos",
  base_inexistente: "Base inexistente",
  uf_sem_regional: "Estado sem regional",
  uf_obrigatoria: "Escolha o estado de circulação",
  regional_fora_da_base: "A base não atende essa regional",
  sem_tabela_vigente: "Não há tabela de preços vigente nessa data",
  sem_plano_na_faixa: "Nenhum plano disponível nessa faixa",
  plano_indisponivel: "O plano escolhido não está disponível para esse veículo",
  adicionais_conflitantes: "Os adicionais marcados não podem ser combinados",
};

const MENSAGENS_FORA: Record<MotivoForaDaTabela, string> = {
  nao_coberto: "Sem plano disponível para esse veículo",
  ano_nao_coberto: "Ano do veículo não coberto",
  sem_faixa: "Sem plano disponível para essa categoria",
  acima_do_teto: "Valor FIPE acima do teto da categoria",
};

function erro(codigo: CodigoErro, mensagem?: string): ResultadoErro {
  return { status: "erro", codigo, mensagem: mensagem ?? MENSAGENS_ERRO[codigo] };
}

// ---------- Índice da lista de veículos (R6 a R8) ----------
// Normalizar ~16 mil modelos a cada cotação seria lento: monta uma vez por lista.

interface MarcaIndexada {
  anoMinimo: number | null;
  versoes: Set<string>;
  familias: string[]; // já normalizadas
}

type IndiceLista = Map<string, Map<string, MarcaIndexada>>; // categoria -> marca -> dados

const cacheDeIndices = new WeakMap<ListaDeVeiculos, IndiceLista>();

function indexar(lista: ListaDeVeiculos): IndiceLista {
  const emCache = cacheDeIndices.get(lista);
  if (emCache) return emCache;

  const indice: IndiceLista = new Map();
  for (const [categoria, marcas] of Object.entries(lista)) {
    const porMarca = new Map<string, MarcaIndexada>();
    for (const m of marcas) {
      porMarca.set(normalizar(m.marca), {
        anoMinimo: m.ano_minimo ?? null,
        versoes: new Set(m.versoes.map(normalizar).filter((v) => v !== "")),
        familias: m.familias.map(normalizar).filter((f) => f !== ""),
      });
    }
    indice.set(categoria, porMarca);
  }
  cacheDeIndices.set(lista, indice);
  return indice;
}

interface Achado {
  categoria: string;
  anoMinimo: number | null;
}

/** R8: acha a categoria do veículo. Devolve null se não estiver coberto. */
function acharCategoria(
  dados: Dados,
  lista: ListaDeVeiculos,
  tipo: string,
  marca: string,
  modelo: string,
): Achado | null {
  const indice = indexar(lista);
  const marcaNorm = normalizar(marca);
  const modeloNorm = normalizar(modelo);
  const desempate = (categoria: string) =>
    dados.categorias.find((c) => c.id === categoria)?.desempate ?? Number.MAX_SAFE_INTEGER;

  const porVersao: Achado[] = [];
  const porFamilia: (Achado & { tamanho: number })[] = [];

  for (const categoria of CATEGORIAS_POR_TIPO[tipo] ?? []) {
    const dadosMarca = indice.get(categoria)?.get(marcaNorm);
    if (!dadosMarca) continue;

    // 1. uma versão igual ao modelo vence qualquer família
    if (dadosMarca.versoes.has(modeloNorm)) {
      porVersao.push({ categoria, anoMinimo: dadosMarca.anoMinimo });
      continue;
    }

    // 2. senão, a família mais longa pela qual o modelo começa
    let maior = 0;
    for (const familia of dadosMarca.familias) {
      if (modeloNorm.startsWith(familia) && familia.length > maior) maior = familia.length;
    }
    if (maior > 0) {
      porFamilia.push({ categoria, anoMinimo: dadosMarca.anoMinimo, tamanho: maior });
    }
  }

  // 3. empate entre categorias: vence a de menor `desempate`
  if (porVersao.length > 0) {
    return porVersao.sort((a, b) => desempate(a.categoria) - desempate(b.categoria))[0];
  }
  if (porFamilia.length > 0) {
    return porFamilia.sort(
      (a, b) => b.tamanho - a.tamanho || desempate(a.categoria) - desempate(b.categoria),
    )[0];
  }
  return null;
}

// ---------- Regional e tabela (R1 a R4) ----------

type ResolucaoRegional = { regional: string } | { erro: ResultadoErro };

function resolverRegional(dados: Dados, entrada: EntradaCotacao): ResolucaoRegional {
  const base = dados.bases.find((b) => b.id === entrada.base);
  if (!base) return { erro: erro("base_inexistente") };

  const uf = (entrada.uf ?? "").trim().toUpperCase();
  let regional: string;

  if (uf !== "") {
    // R1
    const achada = dados.regionais.find((r) => r.ufs.includes(uf));
    if (!achada) return { erro: erro("uf_sem_regional") };
    regional = achada.id;
  } else {
    // R2
    if (base.regionais.length !== 1) return { erro: erro("uf_obrigatoria") };
    regional = base.regionais[0];
  }

  // R3
  if (!base.regionais.includes(regional)) return { erro: erro("regional_fora_da_base") };
  return { regional };
}

function acharTabela(dados: Dados, regional: string, data: string): Tabela | null {
  const candidatas = dados.tabelas.filter(
    (t) =>
      t.regional === regional &&
      t.vigente_de <= data &&
      (t.vigente_ate === null || t.vigente_ate === undefined || data <= t.vigente_ate),
  );
  if (candidatas.length === 0) return null;
  // se mais de uma servir, vale a de vigente_de mais recente
  return candidatas.sort((a, b) => (a.vigente_de < b.vigente_de ? 1 : -1))[0];
}

// ---------- Validação da entrada ----------

function validarEntrada(entrada: EntradaCotacao): ResultadoErro | null {
  const invalida = (motivo: string) => erro("entrada_invalida", `Entrada inválida: ${motivo}`);

  if (!dataValida(entrada.data)) return invalida("data");
  if (typeof entrada.base !== "string" || entrada.base === "") return invalida("base");
  if (!["carro", "moto", "caminhao"].includes(entrada.tipo)) return invalida("tipo");
  if (!Number.isInteger(entrada.valor_fipe_centavos) || entrada.valor_fipe_centavos < 0) {
    return invalida("valor FIPE");
  }
  if (entrada.tipo !== "caminhao") {
    if (!entrada.marca?.trim()) return invalida("marca");
    if (!entrada.modelo?.trim()) return invalida("modelo");
  }
  if (
    entrada.ano_modelo !== undefined &&
    entrada.ano_modelo !== null &&
    !Number.isInteger(entrada.ano_modelo)
  ) {
    return invalida("ano do modelo");
  }
  // R22
  if (
    entrada.cupom_pct !== undefined &&
    entrada.cupom_pct !== null &&
    !CUPONS_VALIDOS.includes(entrada.cupom_pct)
  ) {
    return invalida("cupom");
  }
  // R23
  for (const valor of Object.values(entrada.adesoes ?? {})) {
    if (!Number.isInteger(valor) || valor < 0) return invalida("adesão combinada");
  }
  return null;
}

// ---------- Cotação ----------

export function cotar(dados: Dados, entrada: EntradaCotacao): ResultadoCotacao {
  const problema = validarEntrada(entrada);
  if (problema) return problema;

  const resolucao = resolverRegional(dados, entrada);
  if ("erro" in resolucao) return resolucao.erro;
  const { regional } = resolucao;

  const tabela = acharTabela(dados, regional, entrada.data);
  if (!tabela) return erro("sem_tabela_vigente");

  const foraDaTabela = (
    motivo: MotivoForaDaTabela,
    extra: { categoria: string | null; teto?: number | null; cobreDesde?: number | null },
  ): ResultadoForaDaTabela => ({
    status: "fora_da_tabela",
    regional,
    tabela: tabela.id,
    categoria: extra.categoria,
    motivo,
    mensagem: MENSAGENS_FORA[motivo],
    teto_centavos: extra.teto ?? null,
    cobre_desde: extra.cobreDesde ?? null,
  });

  // R5 a R9: categoria do veículo
  let categoria: string;
  if (entrada.tipo === "caminhao") {
    categoria = "caminhao";
  } else {
    const lista = dados.listas_de_veiculos[tabela.lista_de_veiculos];
    const achado = lista
      ? acharCategoria(dados, lista, entrada.tipo, entrada.marca!, entrada.modelo!)
      : null;
    if (!achado) return foraDaTabela("nao_coberto", { categoria: null });

    // R9
    const ano = entrada.ano_modelo;
    if (achado.anoMinimo !== null && typeof ano === "number" && ano < achado.anoMinimo) {
      return foraDaTabela("ano_nao_coberto", {
        categoria: achado.categoria,
        cobreDesde: achado.anoMinimo,
      });
    }
    categoria = achado.categoria;
  }

  // R10 e R11: faixa e teto
  const faixasDaCategoria = tabela.faixas.filter((f) => f.categoria === categoria);
  if (faixasDaCategoria.length === 0) return foraDaTabela("sem_faixa", { categoria });

  const valor = entrada.valor_fipe_centavos;
  const teto =
    tabela.teto_centavos?.[categoria] ??
    Math.max(...faixasDaCategoria.map((f) => f.fipe_ate_centavos));
  if (valor > teto) return foraDaTabela("acima_do_teto", { categoria, teto });

  const faixa: Faixa | undefined = faixasDaCategoria.find(
    (f) => f.fipe_de_centavos <= valor && valor <= f.fipe_ate_centavos,
  );
  if (!faixa) return foraDaTabela("sem_faixa", { categoria });

  // R12 e R13: planos que aparecem
  const planosDisponiveis = dados.planos
    .filter(
      (p) =>
        typeof faixa.mensalidades[p.id] === "number" && p.regionais.includes(regional),
    )
    .sort((a, b) => a.ordem - b.ordem);

  if (planosDisponiveis.length === 0) return erro("sem_plano_na_faixa");
  const planoEscolhido = entrada.plano ?? null;
  if (planoEscolhido && !planosDisponiveis.some((p) => p.id === planoEscolhido)) {
    return erro("plano_indisponivel");
  }

  // R14: adesão de tabela
  const adesaoTabela = faixa.adesao_centavos ?? tabela.adesao_padrao_centavos;

  // R15 e R17: participação
  const participacao =
    faixa.participacao.tipo === "fixa"
      ? { tipo: "fixa" as const, bps: null, valor_centavos: faixa.participacao.centavos }
      : {
          tipo: "percentual" as const,
          bps: faixa.participacao.bps,
          valor_centavos: dividirArredondando(valor * faixa.participacao.bps, 10_000),
        };

  const cupom = entrada.cupom_pct ?? null;
  const planos: PlanoCotado[] = [];

  for (const plano of planosDisponiveis) {
    const composicao = plano.composicao[regional];

    // R18: serviços na ordem da lista
    const servicos: ServicoCotado[] = (composicao?.servicos ?? []).map((s) => {
      const nome = dados.servicos.find((x) => x.id === s.servico)?.nome ?? s.servico;
      const detalhe = s.detalhe ? s.detalhe : null;
      return { id: s.servico, nome, detalhe, texto: detalhe ? `${nome} — ${detalhe}` : nome };
    });

    // R19: só os adicionais da composição; marcar um que não existe é ignorado
    const marcadosNaEntrada = new Set(entrada.adicionais?.[plano.id] ?? []);
    const adicionais: AdicionalCotado[] = (composicao?.adicionais ?? []).map((a) => ({
      id: a.adicional,
      nome: dados.adicionais.find((x) => x.id === a.adicional)?.nome ?? a.adicional,
      preco_centavos: a.preco_centavos,
      marcado: marcadosNaEntrada.has(a.adicional),
    }));
    const marcados = adicionais.filter((a) => a.marcado);

    // R21: adicionais que se excluem
    for (const a of marcados) {
      const conflitos = dados.adicionais.find((x) => x.id === a.id)?.conflita_com ?? [];
      if (conflitos.some((c) => marcados.some((m) => m.id === c))) {
        return erro("adicionais_conflitantes");
      }
    }

    // R20 e R22: mensalidade
    const mensalidadeOriginal = faixa.mensalidades[plano.id];
    const somaAdicionais = marcados.reduce((soma, a) => soma + a.preco_centavos, 0);
    const mensalidadeFinal =
      cupom === null
        ? mensalidadeOriginal + somaAdicionais
        : dividirArredondando((mensalidadeOriginal + somaAdicionais) * (100 - cupom), 100);

    // R23: adesão combinada
    const adesaoFinal = entrada.adesoes?.[plano.id] ?? adesaoTabela;

    planos.push({
      plano: plano.id,
      nome: plano.nome,
      selecionado: plano.id === planoEscolhido,
      servicos,
      qtd_servicos: servicos.length,
      adicionais,
      adicionais_marcados: marcados.map((a) => a.id),
      mensalidade_original_centavos: mensalidadeOriginal,
      adicionais_centavos: somaAdicionais,
      cupom_pct: cupom,
      mensalidade_final_centavos: mensalidadeFinal,
      adesao_original_centavos: adesaoTabela,
      adesao_final_centavos: adesaoFinal,
    });
  }

  // R23: a adesão da cotação é a do plano escolhido; sem plano, a de tabela
  const selecionado = planos.find((p) => p.selecionado);

  return {
    status: "ok",
    regional,
    tabela: tabela.id,
    categoria,
    faixa: [faixa.fipe_de_centavos, faixa.fipe_ate_centavos],
    participacao,
    cobra_rastreador: faixa.cobra_rastreador,
    adesao_original_centavos: adesaoTabela,
    adesao_final_centavos: selecionado ? selecionado.adesao_final_centavos : adesaoTabela,
    planos,
    valida_ate: somarDias(entrada.data, DIAS_DE_VALIDADE), // R25
  };
}
