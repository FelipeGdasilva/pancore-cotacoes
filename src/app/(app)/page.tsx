import { obterSessao } from "../../lib/auth";

const AVISOS: Record<string, string> = {
  "sem-permissao": "Você não tem permissão para acessar a Configuração.",
  "sem-perfil": "Seu usuário ainda não tem perfil neste sistema.",
};

export default async function PaginaInicio({
  searchParams,
}: {
  searchParams: Promise<{ aviso?: string }>;
}) {
  const { aviso } = await searchParams;
  const sessao = await obterSessao();
  const nome = sessao?.perfil?.nome ?? "";

  return (
    <div className="space-y-4">
      {aviso && AVISOS[aviso] && (
        <p role="alert" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          {AVISOS[aviso]}
        </p>
      )}
      <h1 className="text-2xl font-bold text-slate-900">Olá, {nome}</h1>
      <p className="text-slate-600">Você entrou no sistema.</p>
    </div>
  );
}
