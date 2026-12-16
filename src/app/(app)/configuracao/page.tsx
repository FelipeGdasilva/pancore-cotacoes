import { exigirAdmin } from "../../../lib/auth";
import { createClient } from "../../../lib/supabase/server";

const TABELAS = [
  ["regionais", "Regionais"],
  ["bases", "Bases"],
  ["planos", "Planos"],
  ["adicionais", "Adicionais"],
  ["tabelas_preco", "Tabelas de preço"],
  ["faixas", "Faixas de preço"],
  ["listas_de_veiculos", "Listas de veículos"],
] as const;

export default async function PaginaConfiguracao() {
  await exigirAdmin(); // vendedor não passa daqui

  const supabase = await createClient();
  const contagens = await Promise.all(
    TABELAS.map(async ([tabela, rotulo]) => {
      const { count } = await supabase.from(tabela).select("*", { count: "exact", head: true });
      return { rotulo, total: count ?? 0 };
    }),
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Configuração</h1>
      <p className="text-slate-600">Dados carregados no banco:</p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {contagens.map((c) => (
          <li key={c.rotulo} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
            <div className="text-2xl font-bold text-slate-900">{c.total}</div>
            <div className="text-sm text-slate-500">{c.rotulo}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
