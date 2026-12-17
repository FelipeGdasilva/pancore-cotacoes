import Link from "next/link";
import { headers } from "next/headers";
import { exigirPerfil } from "../../../lib/auth";
import { dataHoraBR, reais } from "../../../lib/formatacao";
import { ETAPAS } from "../../../lib/negociacao";
import { createClient } from "../../../lib/supabase/server";
import { moverEtapa } from "./actions";

interface CotacaoResumo {
  numero: number;
  token_publico: string;
  status: string;
  motivo: string | null;
  plano_escolhido: string | null;
  criada_em: string;
}

interface NegociacaoFunil {
  id: string;
  etapa: string;
  atualizado_em: string;
  cliente: { nome: string; celular: string } | null;
  veiculo: { placa: string; marca: string; modelo: string; valor_fipe_centavos: number } | null;
  cotacoes: CotacaoResumo[];
}

export default async function PaginaFunil() {
  await exigirPerfil();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("negociacoes")
    .select(
      "id, etapa, atualizado_em, cliente:clientes(nome, celular), veiculo:veiculos(placa, marca, modelo, valor_fipe_centavos), cotacoes(numero, token_publico, status, motivo, plano_escolhido, criada_em)",
    )
    .order("atualizado_em", { ascending: false });

  const { data: planos } = await supabase.from("planos").select("id, nome");
  const nomeDoPlano = new Map((planos ?? []).map((p) => [String(p.id), String(p.nome)]));

  const negociacoes = (data ?? []) as unknown as NegociacaoFunil[];

  const h = await headers();
  const origem = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Funil de negociações</h1>
        <Link href="/negociacoes/nova" className="rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800">
          Nova negociação
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          Não foi possível carregar as negociações. Recarregue a página.
        </p>
      )}

      {!error && negociacoes.length === 0 && (
        <p className="rounded-2xl bg-white p-6 text-slate-600 ring-1 ring-slate-200">
          Nenhuma negociação ainda. Clique em <strong>Nova negociação</strong> para começar.
        </p>
      )}

      <div className="flex gap-4 overflow-x-auto pb-4">
        {ETAPAS.map((etapa) => {
          const daEtapa = negociacoes.filter((n) => n.etapa === etapa.id);
          return (
            <section key={etapa.id} className="w-72 shrink-0 rounded-2xl bg-slate-100 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
                {etapa.rotulo}
                <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-600">{daEtapa.length}</span>
              </h2>
              <div className="space-y-3">
                {daEtapa.map((n) => {
                  const ultima = [...(n.cotacoes ?? [])].sort((a, b) => (a.criada_em < b.criada_em ? 1 : -1))[0];
                  const digitos = (n.cliente?.celular ?? "").replace(/\D/g, "");
                  const telefone = digitos.length <= 11 ? `55${digitos}` : digitos;
                  const link = ultima ? `${origem}/proposta/${ultima.token_publico}` : null;
                  const texto = `Olá, ${(n.cliente?.nome ?? "").split(" ")[0]}! Segue a sua proposta de proteção veicular nº ${ultima?.numero}: ${link}`;

                  return (
                    <article key={n.id} className="rounded-xl bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
                      <div className="font-semibold text-slate-900">{n.cliente?.nome ?? "Cliente"}</div>
                      {n.veiculo && (
                        <div className="text-slate-600">
                          {n.veiculo.marca} {n.veiculo.modelo}
                          <div className="text-xs text-slate-500">
                            {n.veiculo.placa} · FIPE {reais(n.veiculo.valor_fipe_centavos)}
                          </div>
                        </div>
                      )}

                      {ultima && (
                        <div className="mt-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-600">
                          Cotação nº {ultima.numero} · {dataHoraBR(ultima.criada_em)}
                          <br />
                          {ultima.status === "ok"
                            ? ultima.plano_escolhido
                              ? `Plano ${nomeDoPlano.get(ultima.plano_escolhido) ?? ultima.plano_escolhido}`
                              : "Sem plano escolhido"
                            : "Fora da tabela"}
                        </div>
                      )}

                      {link && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <a href={link} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                            Ver proposta
                          </a>
                          {ultima?.status === "ok" && (
                            <a
                              href={`https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg bg-green-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-green-700"
                            >
                              WhatsApp
                            </a>
                          )}
                        </div>
                      )}

                      <form action={moverEtapa} className="mt-3 flex gap-2">
                        <input type="hidden" name="id" value={n.id} />
                        <select
                          name="etapa"
                          defaultValue={n.etapa}
                          aria-label="Mover para a etapa"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          {ETAPAS.map((e) => (
                            <option key={e.id} value={e.id}>{e.rotulo}</option>
                          ))}
                        </select>
                        <button type="submit" className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-900">
                          Mover
                        </button>
                      </form>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}