import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { PlanoCotado, ResultadoCotacao } from "../../../lib/cotacao/tipos";
import { dataBR, dataHoraBR, hojeSP, reais } from "../../../lib/formatacao";
import { MARCA } from "../../../lib/marca";
import { createClient } from "../../../lib/supabase/server";
export const instant = false;


export const metadata: Metadata = {
  title: `Proposta · ${MARCA.nome}`,
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Proposta {
  numero: number;
  criada_em: string;
  valida_ate: string | null;
  status: "ok" | "fora_da_tabela";
  cliente_nome: string;
  vendedor_nome: string | null;
  retrato: {
    veiculo: {
      placa: string;
      marca: string;
      modelo: string;
      ano_modelo: number | null;
      uf: string;
      valor_fipe_centavos: number;
    };
    resultado: ResultadoCotacao;
  };
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-600">{rotulo}</dt>
      <dd className="text-right font-medium text-slate-900">{valor}</dd>
    </div>
  );
}

function BlocoPlano({ p, participacao, rastreador }: {
  p: PlanoCotado;
  participacao: string;
  rastreador: boolean;
}) {
  const marcados = p.adicionais.filter((a) => a.marcado);
  return (
    <section className="rounded-xl border border-slate-300 p-5">
      <h3 className="text-lg font-bold text-slate-900">Plano {p.nome}</h3>
      <p className="mt-1 text-4xl font-bold text-blue-800">
        {reais(p.mensalidade_final_centavos)}
        <span className="text-base font-normal text-slate-500"> por mês</span>
      </p>

      <dl className="mt-4 divide-y divide-slate-100">
        <Linha rotulo="Mensalidade de tabela" valor={reais(p.mensalidade_original_centavos)} />
        {p.adicionais_centavos > 0 && <Linha rotulo="Adicionais" valor={`+ ${reais(p.adicionais_centavos)}`} />}
        {p.cupom_pct !== null && <Linha rotulo="Desconto" valor={`${p.cupom_pct}%`} />}
        <Linha rotulo="Adesão (paga uma vez)" valor={reais(p.adesao_final_centavos)} />
        <Linha rotulo="Participação em caso de evento" valor={participacao} />
      </dl>
      {rastreador && <p className="mt-2 text-sm text-slate-600">Este veículo exige rastreador.</p>}

      {marcados.length > 0 && (
        <div className="mt-4">
          <h4 className="text-sm font-semibold text-slate-900">Adicionais incluídos</h4>
          <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
            {marcados.map((a) => (
              <li key={a.id}>{a.nome}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        <h4 className="text-sm font-semibold text-slate-900">O que o plano cobre</h4>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
          {p.servicos.map((s) => (
            <li key={s.id + s.texto}>{s.texto}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default async function PaginaProposta({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!UUID.test(token)) notFound();

  const supabase = await createClient();
  const { data } = await supabase.rpc("proposta_publica", { p_token: token });
  if (!data) notFound();

  const proposta = data as Proposta;
  const { veiculo, resultado } = proposta.retrato;
  const vencida = proposta.valida_ate !== null && proposta.valida_ate < hojeSP();

  let planos: PlanoCotado[] = [];
  let participacao = "";
  let rastreador = false;
  if (resultado.status === "ok") {
    const escolhido = resultado.planos.find((p) => p.selecionado);
    planos = escolhido ? [escolhido] : resultado.planos;
    participacao =
      resultado.participacao.tipo === "percentual" && resultado.participacao.bps !== null
        ? `${(resultado.participacao.bps / 100).toLocaleString("pt-BR")}% do valor FIPE (${reais(resultado.participacao.valor_centavos)})`
        : reais(resultado.participacao.valor_centavos);
    rastreador = resultado.cobra_rastreador;
  }

  return (
    <main className="min-h-dvh bg-slate-100 px-3 py-6 print:bg-white print:p-0">
      <article className="mx-auto max-w-3xl bg-white shadow-sm ring-1 ring-slate-200 print:shadow-none print:ring-0">
        <header className="flex items-center justify-between gap-4 border-b-4 border-blue-700 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-2xl font-bold text-white">
              {MARCA.nome.charAt(0)}
            </span>
            <div>
              <div className="text-xl font-bold text-slate-900">{MARCA.nome}</div>
              <div className="text-sm text-slate-500">{MARCA.assinatura}</div>
            </div>
          </div>
          <div className="text-right text-sm">
            <div className="text-slate-500">Proposta nº</div>
            <div className="text-xl font-bold text-slate-900">{proposta.numero}</div>
          </div>
        </header>

        <div className="space-y-6 px-6 py-6">
          {vencida && (
            <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
              Esta proposta venceu em {dataBR(proposta.valida_ate!)}. Fale com o seu consultor para atualizar os valores.
            </p>
          )}

          <section className="grid gap-6 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cliente</h2>
              <p className="mt-1 text-lg font-semibold text-slate-900">{proposta.cliente_nome}</p>
              {proposta.vendedor_nome && <p className="text-sm text-slate-600">Consultor: {proposta.vendedor_nome}</p>}
            </div>
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Veículo</h2>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                {veiculo.marca} {veiculo.modelo}
              </p>
              <p className="text-sm text-slate-600">
                Placa {veiculo.placa}
                {veiculo.ano_modelo ? ` · ${veiculo.ano_modelo}` : ""} · {veiculo.uf}
                <br />
                Valor FIPE {reais(veiculo.valor_fipe_centavos)}
              </p>
            </div>
          </section>

          {resultado.status === "ok" ? (
            <div className="space-y-4">
              {planos.map((p) => (
                <BlocoPlano key={p.plano} p={p} participacao={participacao} rastreador={rastreador} />
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-slate-50 px-5 py-4 text-slate-700 ring-1 ring-slate-200">
              No momento não temos plano disponível para este veículo
              {resultado.status === "fora_da_tabela" ? `. ${resultado.mensagem}.` : "."}
            </p>
          )}
        </div>

        <footer className="border-t border-slate-200 px-6 py-4 text-xs text-slate-500">
          Emitida em {dataHoraBR(proposta.criada_em)}
          {proposta.valida_ate && ` · Válida até ${dataBR(proposta.valida_ate)}`} · Valores em reais.
        </footer>
      </article>
    </main>
  );
}