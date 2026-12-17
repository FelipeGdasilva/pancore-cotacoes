"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { PlanoCotado, ResultadoCotacao, TipoVeiculo } from "../../../../lib/cotacao/tipos";
import { centavosParaTexto, dataBR, reais, reaisParaCentavos } from "../../../../lib/formatacao";
import { cotarAction, gerarCotacaoAction, type Ajustes, type DadosNegociacao } from "../actions";

const AJUSTES_INICIAIS: Ajustes = { plano: null, adicionais: {}, cupomPct: null, adesoes: {} };

const CAMPO =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20";
const BOTAO_PRIMARIO =
  "rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white transition hover:bg-blue-800 disabled:opacity-60";
const BOTAO_SECUNDARIO =
  "rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60";

interface Gerada {
  numero: number;
  token: string;
  celular: string;
  nome: string;
}

function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{rotulo}</span>
      {children}
      {dica && <span className="mt-1 block text-xs text-slate-500">{dica}</span>}
    </label>
  );
}

export function FormularioNegociacao({ ufs, baseNome }: { ufs: string[]; baseNome: string }) {
  const [cliente, setCliente] = useState({ nome: "", celular: "", email: "" });
  const [veiculo, setVeiculo] = useState({
    placa: "",
    tipo: "carro" as TipoVeiculo,
    marca: "",
    modelo: "",
    ano: "",
    uf: ufs.length === 1 ? ufs[0] : "",
    valor: "",
  });
  const [ajustes, setAjustes] = useState<Ajustes>(AJUSTES_INICIAIS);
  const [resultado, setResultado] = useState<ResultadoCotacao | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [gerada, setGerada] = useState<Gerada | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, iniciar] = useTransition();

  const ok = resultado && resultado.status === "ok" ? resultado : null;
  const fora = resultado && resultado.status === "fora_da_tabela" ? resultado : null;
  const erro = resultado && resultado.status === "erro" ? resultado : null;

  /** Mudou o veículo: a cotação mostrada deixou de valer. */
  function editarVeiculo(parcial: Partial<typeof veiculo>) {
    setVeiculo((v) => ({ ...v, ...parcial }));
    setResultado(null);
    setAjustes(AJUSTES_INICIAIS);
  }

  function montar(a: Ajustes): DadosNegociacao | string {
    const valorFipeCentavos = reaisParaCentavos(veiculo.valor);
    if (valorFipeCentavos === null) return "Valor FIPE inválido. Use o formato 77.829,00.";
    const ano = veiculo.ano.trim() === "" ? null : Number(veiculo.ano);
    if (ano !== null && !Number.isInteger(ano)) return "Ano do modelo inválido.";
    return {
      cliente: { ...cliente },
      veiculo: {
        placa: veiculo.placa,
        tipo: veiculo.tipo,
        marca: veiculo.marca,
        modelo: veiculo.modelo,
        anoModelo: ano,
        uf: veiculo.uf,
        valorFipeCentavos,
      },
      ajustes: a,
    };
  }

  function cotar(novos: Ajustes) {
    const dados = montar(novos);
    if (typeof dados === "string") {
      setMensagem(dados);
      return;
    }
    setMensagem(null);
    iniciar(async () => {
      const r = await cotarAction(dados);
      setResultado(r);
      setAjustes(novos);
    });
  }

  function gerar() {
    const dados = montar(ajustes);
    if (typeof dados === "string") {
      setMensagem(dados);
      return;
    }
    setMensagem(null);
    iniciar(async () => {
      const r = await gerarCotacaoAction(dados);
      if (r.ok) {
        setGerada({
          numero: r.numero,
          token: r.token,
          celular: cliente.celular.replace(/\D/g, ""),
          nome: cliente.nome.trim(),
        });
      } else {
        setMensagem(r.erro);
      }
    });
  }

  function alternarAdicional(p: PlanoCotado, id: string) {
    const atuais = p.adicionais_marcados;
    const novos = atuais.includes(id) ? atuais.filter((x) => x !== id) : [...atuais, id];
    cotar({ ...ajustes, adicionais: { ...ajustes.adicionais, [p.plano]: novos } });
  }

  function mudarAdesao(p: PlanoCotado, texto: string) {
    const centavos = reaisParaCentavos(texto);
    if (centavos === null) {
      setMensagem("Adesão inválida. Use o formato 249,99.");
      return;
    }
    if (centavos === p.adesao_final_centavos) return;
    cotar({ ...ajustes, adesoes: { ...ajustes.adesoes, [p.plano]: centavos } });
  }

  function reiniciar() {
    setCliente({ nome: "", celular: "", email: "" });
    setVeiculo({ placa: "", tipo: "carro", marca: "", modelo: "", ano: "", uf: ufs.length === 1 ? ufs[0] : "", valor: "" });
    setAjustes(AJUSTES_INICIAIS);
    setResultado(null);
    setMensagem(null);
    setGerada(null);
    setCopiado(false);
  }

  async function copiar(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setMensagem("Não consegui copiar. Selecione o link e copie manualmente.");
    }
  }

  // ---------- Depois de gerar: link da proposta ----------
  if (gerada) {
    const link = `${window.location.origin}/proposta/${gerada.token}`;
    const telefone = gerada.celular.length <= 11 ? `55${gerada.celular}` : gerada.celular;
    const primeiroNome = gerada.nome.split(" ")[0];
    const texto = `Olá, ${primeiroNome}! Segue a sua proposta de proteção veicular nº ${gerada.numero}: ${link}`;
    const whatsapp = `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;

    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
        <h1 className="text-xl font-bold text-slate-900">Cotação nº {gerada.numero} gerada</h1>
        <p className="text-sm text-slate-600">
          A cotação foi gravada e a negociação já está no funil. Envie a proposta ao cliente:
        </p>
        <input readOnly value={link} onFocus={(e) => e.target.select()} className={CAMPO} aria-label="Link da proposta" />
        {mensagem && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{mensagem}</p>}
        <div className="flex flex-wrap gap-2">
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={BOTAO_PRIMARIO}>
            Enviar pelo WhatsApp
          </a>
          <button type="button" onClick={() => copiar(link)} className={BOTAO_SECUNDARIO}>
            {copiado ? "Copiado!" : "Copiar link"}
          </button>
          <a href={link} target="_blank" rel="noopener noreferrer" className={BOTAO_SECUNDARIO}>
            Abrir proposta
          </a>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
          <Link href="/negociacoes" className={BOTAO_SECUNDARIO}>
            Ir para o funil
          </Link>
          <button type="button" onClick={reiniciar} className={BOTAO_SECUNDARIO}>
            Nova negociação
          </button>
        </div>
      </div>
    );
  }

  // ---------- Formulário e cotação ----------
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Nova negociação</h1>
        {baseNome && <p className="text-sm text-slate-500">Base: {baseNome}</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          cotar(AJUSTES_INICIAIS);
        }}
        className="space-y-6"
      >
        <fieldset className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <legend className="px-1 text-sm font-semibold text-slate-900">Cliente</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="Nome">
              <input required className={CAMPO} value={cliente.nome} onChange={(e) => setCliente({ ...cliente, nome: e.target.value })} />
            </Campo>
            <Campo rotulo="Celular (com DDD)">
              <input required inputMode="tel" placeholder="(11) 99999-0000" className={CAMPO} value={cliente.celular} onChange={(e) => setCliente({ ...cliente, celular: e.target.value })} />
            </Campo>
            <Campo rotulo="E-mail (opcional)">
              <input type="email" className={CAMPO} value={cliente.email} onChange={(e) => setCliente({ ...cliente, email: e.target.value })} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <legend className="px-1 text-sm font-semibold text-slate-900">Veículo</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="Placa">
              <input required maxLength={8} placeholder="ABC1D23" className={`${CAMPO} uppercase`} value={veiculo.placa} onChange={(e) => editarVeiculo({ placa: e.target.value })} />
            </Campo>
            <Campo rotulo="Tipo">
              <select className={CAMPO} value={veiculo.tipo} onChange={(e) => editarVeiculo({ tipo: e.target.value as TipoVeiculo })}>
                <option value="carro">Carro</option>
                <option value="moto">Moto</option>
                <option value="caminhao">Caminhão</option>
              </select>
            </Campo>
            <Campo rotulo="Estado onde circula">
              <select required className={CAMPO} value={veiculo.uf} onChange={(e) => editarVeiculo({ uf: e.target.value })}>
                <option value="">Escolha…</option>
                {ufs.map((uf) => (
                  <option key={uf} value={uf}>{uf}</option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Marca">
              <input required placeholder="Ex.: Hyundai" className={CAMPO} value={veiculo.marca} onChange={(e) => editarVeiculo({ marca: e.target.value })} />
            </Campo>
            <div className="sm:col-span-2">
              <Campo rotulo="Modelo" dica="Escreva como a tabela FIPE escreve: o sistema compara com a lista de veículos cobertos.">
                <input required placeholder="Ex.: Creta Attitude 1.6 16V Flex Aut." className={CAMPO} value={veiculo.modelo} onChange={(e) => editarVeiculo({ modelo: e.target.value })} />
              </Campo>
            </div>
            <Campo rotulo="Ano do modelo">
              <input inputMode="numeric" maxLength={4} placeholder="2018" className={CAMPO} value={veiculo.ano} onChange={(e) => editarVeiculo({ ano: e.target.value })} />
            </Campo>
            <Campo rotulo="Valor FIPE (R$)" dica="Formato 77.829,00">
              <input required inputMode="decimal" placeholder="77.829,00" className={CAMPO} value={veiculo.valor} onChange={(e) => editarVeiculo({ valor: e.target.value })} />
            </Campo>
          </div>
        </fieldset>

        <button type="submit" disabled={ocupado} className={BOTAO_PRIMARIO}>
          {ocupado && !resultado ? "Cotando…" : "Cotar planos"}
        </button>
      </form>

      {mensagem && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{mensagem}</p>}
      {erro && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{erro.mensagem}</p>}

      {fora && (
        <div className="space-y-3 rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-200">
          <h2 className="font-semibold text-amber-900">Veículo fora da tabela</h2>
          <p className="text-sm text-amber-900">
            {fora.mensagem}
            {fora.teto_centavos !== null && ` Teto da categoria: ${reais(fora.teto_centavos)}.`}
            {fora.cobre_desde !== null && ` A cobertura começa no ano ${fora.cobre_desde}.`}
          </p>
          <button type="button" onClick={gerar} disabled={ocupado} className={BOTAO_SECUNDARIO}>
            {ocupado ? "Gravando…" : "Registrar como fora da tabela"}
          </button>
        </div>
      )}

      {ok && (
        <section className="space-y-4" aria-busy={ocupado}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Planos disponíveis</h2>
              <p className="text-sm text-slate-600">
                Adesão de tabela {reais(ok.adesao_original_centavos)} · Participação{" "}
                {ok.participacao.tipo === "percentual" && ok.participacao.bps !== null
                  ? `${(ok.participacao.bps / 100).toLocaleString("pt-BR")}% do valor FIPE (${reais(ok.participacao.valor_centavos)})`
                  : reais(ok.participacao.valor_centavos)}
                {ok.cobra_rastreador && " · Rastreador obrigatório"}
              </p>
              <p className="text-xs text-slate-500">Válida até {dataBR(ok.valida_ate)}</p>
            </div>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Cupom de desconto</span>
              <select
                disabled={ocupado}
                className={CAMPO}
                value={ajustes.cupomPct ?? ""}
                onChange={(e) => cotar({ ...ajustes, cupomPct: e.target.value === "" ? null : Number(e.target.value) })}
              >
                <option value="">Sem cupom</option>
                <option value="5">5%</option>
                <option value="10">10%</option>
                <option value="15">15%</option>
              </select>
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {ok.planos.map((p) => (
              <article key={p.plano} className={`rounded-2xl bg-white p-5 ring-2 ${p.selecionado ? "ring-blue-700" : "ring-slate-200"}`}>
                <h3 className="text-lg font-bold text-slate-900">{p.nome}</h3>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {reais(p.mensalidade_final_centavos)}
                  <span className="text-sm font-normal text-slate-500"> /mês</span>
                </p>
                {p.mensalidade_final_centavos !== p.mensalidade_original_centavos && (
                  <p className="text-sm text-slate-500">
                    Tabela {reais(p.mensalidade_original_centavos)}
                    {p.adicionais_centavos > 0 && ` + adicionais ${reais(p.adicionais_centavos)}`}
                    {p.cupom_pct !== null && ` − cupom ${p.cupom_pct}%`}
                  </p>
                )}

                <label className="mt-4 block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Adesão (tabela {reais(p.adesao_original_centavos)})</span>
                  <input
                    key={`${p.plano}-${p.adesao_final_centavos}`}
                    defaultValue={centavosParaTexto(p.adesao_final_centavos)}
                    onBlur={(e) => mudarAdesao(p, e.target.value)}
                    disabled={ocupado}
                    inputMode="decimal"
                    className={CAMPO}
                  />
                </label>

                {p.adicionais.length > 0 && (
                  <fieldset className="mt-4 space-y-2">
                    <legend className="text-sm font-medium text-slate-700">Adicionais</legend>
                    {p.adicionais.map((a) => (
                      <label key={a.id} className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={a.marcado}
                          disabled={ocupado}
                          onChange={() => alternarAdicional(p, a.id)}
                          className="mt-1"
                        />
                        <span>
                          {a.nome} <span className="text-slate-500">+ {reais(a.preco_centavos)}</span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}

                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer font-medium text-blue-700">Ver serviços ({p.qtd_servicos})</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">
                    {p.servicos.map((s) => (
                      <li key={s.id + s.texto}>{s.texto}</li>
                    ))}
                  </ul>
                </details>

                <button
                  type="button"
                  disabled={ocupado}
                  aria-pressed={p.selecionado}
                  onClick={() => cotar({ ...ajustes, plano: p.selecionado ? null : p.plano })}
                  className={`mt-5 w-full ${p.selecionado ? BOTAO_PRIMARIO : BOTAO_SECUNDARIO}`}
                >
                  {p.selecionado ? "Plano escolhido ✓" : "Escolher este plano"}
                </button>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <button type="button" onClick={gerar} disabled={ocupado} className={BOTAO_PRIMARIO}>
              {ocupado ? "Aguarde…" : "Gerar cotação"}
            </button>
            <p className="text-sm text-slate-500">
              {ajustes.plano ? "A cotação gravada não muda mais." : "Dica: escolha um plano para a proposta destacá-lo. A cotação gravada não muda mais."}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}