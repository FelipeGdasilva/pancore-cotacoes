import type { SupabaseClient } from "@supabase/supabase-js";
import type { ComposicaoRegional, Dados, ListaDeVeiculos } from "./tipos";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function ler(consulta: PromiseLike<{ data: any; error: { message: string } | null }>): Promise<any[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(`Falha ao ler o banco: ${error.message}`);
  return data ?? [];
}

export async function carregarDados(
  supabase: SupabaseClient,
  filtro: { base: string; uf?: string | null },
): Promise<Dados> {
  const [
    regionais, ufs, bases, baseRegionais, categorias, servicos, adicionais, conflitos,
    planos, planoRegionais, planoServicos, planoAdicionais, tabelasPreco, faixas,
  ] = await Promise.all([
    ler(supabase.from("regionais").select("id, nome").order("id")),
    ler(supabase.from("regional_ufs").select("uf, regional_id")),
    ler(supabase.from("bases").select("id, nome, publico")),
    ler(supabase.from("base_regionais").select("base_id, regional_id")),
    ler(supabase.from("categorias").select("id, nome, tipo_veiculo, desempate")),
    ler(supabase.from("servicos").select("id, nome, tipo")),
    ler(supabase.from("adicionais").select("id, nome, preco_centavos")),
    ler(supabase.from("adicional_conflitos").select("adicional_id, conflita_com_id")),
    ler(supabase.from("planos").select("id, nome, descricao, tipo_veiculo, ordem").order("ordem")),
    ler(supabase.from("plano_regionais").select("plano_id, regional_id")),
    ler(
      supabase
        .from("plano_servicos")
        .select("plano_id, regional_id, posicao, servico_id, detalhe")
        .order("posicao"),
    ),
    ler(supabase.from("plano_adicionais").select("plano_id, regional_id, adicional_id, preco_centavos")),
    ler(
      supabase
        .from("tabelas_preco")
        .select("id, regional_id, nome, vigente_de, vigente_ate, adesao_padrao_centavos, lista_id, teto_centavos"),
    ),
    ler(
      supabase
        .from("faixas")
        .select(
          "tabela_id, categoria_id, fipe_de_centavos, fipe_ate_centavos, adesao_centavos, participacao_tipo, participacao_centavos, participacao_bps, cobra_rastreador, mensalidades",
        )
        .order("fipe_de_centavos")
        .limit(1000),
    ),
  ]);

  // Só as listas de veículos das regionais que podem ser usadas nesta cotação.
  const uf = (filtro.uf ?? "").trim().toUpperCase();
  const regionalDaUf = uf ? ufs.find((u) => String(u.uf).trim() === uf)?.regional_id : undefined;
  const candidatas: string[] = regionalDaUf
    ? [regionalDaUf]
    : baseRegionais.filter((b) => b.base_id === filtro.base).map((b) => b.regional_id);
  const idsListas = [
    ...new Set(tabelasPreco.filter((t) => candidatas.includes(t.regional_id)).map((t) => t.lista_id as string)),
  ];
  const listas = idsListas.length
    ? await ler(supabase.from("listas_de_veiculos").select("id, dados").in("id", idsListas))
    : [];

  const listasDeVeiculos: Record<string, ListaDeVeiculos> = {};
  for (const l of listas) listasDeVeiculos[l.id] = l.dados;

  return {
    regionais: regionais.map((r) => ({
      id: r.id,
      nome: r.nome,
      ufs: ufs.filter((u) => u.regional_id === r.id).map((u) => String(u.uf).trim()),
    })),
    bases: bases.map((b) => ({
      id: b.id,
      nome: b.nome,
      publico: b.publico,
      regionais: baseRegionais.filter((x) => x.base_id === b.id).map((x) => x.regional_id),
    })),
    categorias,
    servicos,
    adicionais: adicionais.map((a) => ({
      ...a,
      conflita_com: conflitos.filter((c) => c.adicional_id === a.id).map((c) => c.conflita_com_id),
    })),
    planos: planos.map((p) => {
      const daqui = (x: any) => x.plano_id === p.id;
      const regionaisDoPlano = new Set<string>([
        ...planoServicos.filter(daqui).map((x) => x.regional_id),
        ...planoAdicionais.filter(daqui).map((x) => x.regional_id),
      ]);
      const composicao: Record<string, ComposicaoRegional> = {};
      for (const regional of regionaisDoPlano) {
        composicao[regional] = {
          servicos: planoServicos
            .filter((x) => daqui(x) && x.regional_id === regional)
            .map((x) => ({ servico: x.servico_id, detalhe: x.detalhe })),
          adicionais: planoAdicionais
            .filter((x) => daqui(x) && x.regional_id === regional)
            .map((x) => ({ adicional: x.adicional_id, preco_centavos: x.preco_centavos })),
        };
      }
      return {
        id: p.id,
        nome: p.nome,
        descricao: p.descricao,
        tipo_veiculo: p.tipo_veiculo,
        ordem: p.ordem,
        regionais: planoRegionais.filter(daqui).map((x) => x.regional_id),
        composicao,
      };
    }),
    tabelas: tabelasPreco.map((t) => ({
      id: t.id,
      regional: t.regional_id,
      nome: t.nome,
      vigente_de: t.vigente_de,
      vigente_ate: t.vigente_ate ?? null,
      adesao_padrao_centavos: t.adesao_padrao_centavos,
      lista_de_veiculos: t.lista_id,
      teto_centavos: t.teto_centavos,
      faixas: faixas
        .filter((f) => f.tabela_id === t.id)
        .map((f) => ({
          categoria: f.categoria_id,
          fipe_de_centavos: f.fipe_de_centavos,
          fipe_ate_centavos: f.fipe_ate_centavos,
          adesao_centavos: f.adesao_centavos,
          participacao:
            f.participacao_tipo === "fixa"
              ? { tipo: "fixa" as const, centavos: f.participacao_centavos }
              : { tipo: "percentual" as const, bps: f.participacao_bps },
          cobra_rastreador: f.cobra_rastreador,
          mensalidades: f.mensalidades,
        })),
    })),
    listas_de_veiculos: listasDeVeiculos,
  };
}