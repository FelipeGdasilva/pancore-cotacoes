"use server";

import { revalidatePath } from "next/cache";
import { exigirPerfil, type Perfil } from "../../../lib/auth";
import { carregarDados } from "../../../lib/cotacao/carregar";
import { cotar } from "../../../lib/cotacao/motor";
import type { EntradaCotacao, ResultadoCotacao, TipoVeiculo } from "../../../lib/cotacao/tipos";
import { hojeSP } from "../../../lib/formatacao";
import { ehEtapa } from "../../../lib/negociacao";
import { createClient } from "../../../lib/supabase/server";

export interface Ajustes {
  plano: string | null;
  adicionais: Record<string, string[]>;
  cupomPct: number | null;
  adesoes: Record<string, number>;
}

export interface DadosNegociacao {
  cliente: { nome: string; celular: string; email: string };
  veiculo: {
    placa: string;
    tipo: TipoVeiculo;
    marca: string;
    modelo: string;
    anoModelo: number | null;
    uf: string;
    valorFipeCentavos: number;
  };
  ajustes: Ajustes;
}

export type ResultadoGeracao =
  | { ok: true; numero: number; token: string }
  | { ok: false; erro: string };

function erroEntrada(mensagem: string): ResultadoCotacao {
  return { status: "erro", codigo: "entrada_invalida", mensagem };
}

function validar(dados: DadosNegociacao): string | null {
  const { cliente, veiculo } = dados;
  if (cliente.nome.trim().length < 2) return "Informe o nome do cliente.";
  const celular = cliente.celular.replace(/\D/g, "");
  if (celular.length < 10 || celular.length > 11) return "Informe o celular com DDD.";
  if (cliente.email.trim() && !/^\S+@\S+\.\S+$/.test(cliente.email.trim())) return "E-mail inválido.";
  if (!/^[A-Z0-9]{7}$/.test(veiculo.placa.replace("-", "").toUpperCase())) return "Placa inválida.";
  if (!["carro", "moto", "caminhao"].includes(veiculo.tipo)) return "Tipo de veículo inválido.";
  if (!veiculo.marca.trim() || !veiculo.modelo.trim()) return "Informe a marca e o modelo.";
  if (!veiculo.uf) return "Escolha o estado de circulação.";
  if (!Number.isInteger(veiculo.valorFipeCentavos) || veiculo.valorFipeCentavos <= 0) {
    return "Informe o valor FIPE.";
  }
  const ano = veiculo.anoModelo;
  if (ano !== null && (!Number.isInteger(ano) || ano < 1950 || ano > 2100)) return "Ano do modelo inválido.";
  return null;
}

function montarEntrada(dados: DadosNegociacao, perfil: Perfil): EntradaCotacao | string {
  if (!perfil.base_id) return "Seu usuário não tem uma base definida. Peça ao administrador.";
  const problema = validar(dados);
  if (problema) return problema;
  const { veiculo, ajustes } = dados;
  return {
    data: hojeSP(),
    base: perfil.base_id, // vem do perfil, nunca do navegador
    uf: veiculo.uf,
    tipo: veiculo.tipo,
    marca: veiculo.marca.trim(),
    modelo: veiculo.modelo.trim(),
    ano_modelo: veiculo.anoModelo,
    valor_fipe_centavos: veiculo.valorFipeCentavos,
    plano: ajustes.plano,
    adicionais: ajustes.adicionais,
    adesoes: ajustes.adesoes,
    cupom_pct: ajustes.cupomPct,
  };
}

async function calcular(dados: DadosNegociacao, perfil: Perfil) {
  const entrada = montarEntrada(dados, perfil);
  if (typeof entrada === "string") return { entrada: null, resultado: erroEntrada(entrada) };
  try {
    const supabase = await createClient();
    const tabelas = await carregarDados(supabase, { base: entrada.base, uf: entrada.uf });
    return { entrada, resultado: cotar(tabelas, entrada) };
  } catch (e) {
    console.error("Falha ao carregar as tabelas:", e);
    return { entrada: null, resultado: erroEntrada("Não foi possível consultar as tabelas agora. Tente de novo.") };
  }
}

/** Só calcula (para mostrar os planos na tela). Não grava nada. */
export async function cotarAction(dados: DadosNegociacao): Promise<ResultadoCotacao> {
  const perfil = await exigirPerfil();
  return (await calcular(dados, perfil)).resultado;
}

/** Grava cliente, veículo, negociação e o retrato da cotação. Recalcula tudo no servidor. */
export async function gerarCotacaoAction(dados: DadosNegociacao): Promise<ResultadoGeracao> {
  const perfil = await exigirPerfil();
  const { entrada, resultado } = await calcular(dados, perfil);
  if (resultado.status === "erro" || !entrada) {
    return { ok: false, erro: resultado.status === "erro" ? resultado.mensagem : "Dados inválidos." };
  }

  const falha = (etapa: string, erro: { message: string }) => {
    console.error(`Falha ao gravar (${etapa}):`, erro.message);
    return { ok: false as const, erro: "Não foi possível gravar a cotação. Tente de novo." };
  };

  const supabase = await createClient();
  const { cliente, veiculo } = dados;

  const { data: cli, error: e1 } = await supabase
    .from("clientes")
    .insert({
      nome: cliente.nome.trim(),
      celular: cliente.celular.trim(),
      email: cliente.email.trim() || null,
    })
    .select("id")
    .single();
  if (e1 || !cli) return falha("cliente", e1 ?? { message: "sem retorno" });

  const { data: vei, error: e2 } = await supabase
    .from("veiculos")
    .insert({
      placa: veiculo.placa.replace("-", "").toUpperCase(),
      tipo: veiculo.tipo,
      marca: veiculo.marca.trim(),
      modelo: veiculo.modelo.trim(),
      ano_modelo: veiculo.anoModelo,
      valor_fipe_centavos: veiculo.valorFipeCentavos,
      uf: veiculo.uf,
    })
    .select("id")
    .single();
  if (e2 || !vei) return falha("veículo", e2 ?? { message: "sem retorno" });

  const { data: neg, error: e3 } = await supabase
    .from("negociacoes")
    .insert({ cliente_id: cli.id, veiculo_id: vei.id, etapa: "cotacao" })
    .select("id")
    .single();
  if (e3 || !neg) return falha("negociação", e3 ?? { message: "sem retorno" });

  // O retrato guarda tudo o que a proposta precisa. Nunca mais muda (R26).
  const retrato = {
    versao: 1,
    gerada_em: new Date().toISOString(),
    cotado_por: perfil.nome,
    veiculo: {
      placa: veiculo.placa.replace("-", "").toUpperCase(),
      tipo: veiculo.tipo,
      marca: veiculo.marca.trim(),
      modelo: veiculo.modelo.trim(),
      ano_modelo: veiculo.anoModelo,
      uf: veiculo.uf,
      valor_fipe_centavos: veiculo.valorFipeCentavos,
    },
    entrada,
    resultado,
  };

  const ok = resultado.status === "ok" ? resultado : null;
  const escolhido = ok?.planos.find((p) => p.selecionado) ?? null;

  const { data: cot, error: e4 } = await supabase
    .from("cotacoes")
    .insert({
      negociacao_id: neg.id,
      base_id: entrada.base,
      regional_id:resultado.regional,
      tabela_id:resultado.tabela,
      categoria_id: resultado.categoria,

      status: resultado.status,
      motivo: resultado.status === "fora_da_tabela" ? resultado.motivo : null,
      valor_fipe_centavos: veiculo.valorFipeCentavos,
      valida_ate: ok?.valida_ate ?? null,
      plano_escolhido: escolhido?.plano ?? null,
      adesao_original_centavos: ok?.adesao_original_centavos ?? null,
      adesao_final_centavos: ok?.adesao_final_centavos ?? null,
      participacao_tipo: ok?.participacao.tipo ?? null,
      participacao_bps: ok?.participacao.bps ?? null,
      participacao_centavos: ok?.participacao.valor_centavos ?? null,
      cobra_rastreador: ok?.cobra_rastreador ?? null,
      retrato,
    })
    .select("numero, token_publico")
    .single();
  if (e4 || !cot) return falha("cotação", e4 ?? { message: "sem retorno" });

  revalidatePath("/negociacoes");
  return { ok: true, numero: Number(cot.numero), token: String(cot.token_publico) };
}

/** Move a negociação de etapa no funil. O RLS garante que só mexe no que é seu. */
export async function moverEtapa(formData: FormData): Promise<void> {
  await exigirPerfil();
  const id = String(formData.get("id") ?? "");
  const etapa = String(formData.get("etapa") ?? "");
  if (!id || !ehEtapa(etapa)) return;

  const supabase = await createClient();
  const { error } = await supabase.from("negociacoes").update({ etapa }).eq("id", id);
  if (error) console.error("Falha ao mover etapa:", error.message);
  revalidatePath("/negociacoes");
}