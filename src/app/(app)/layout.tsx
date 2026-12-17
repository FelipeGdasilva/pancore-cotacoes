import Link from "next/link";
import { redirect } from "next/navigation";
import { MARCA } from "../../lib/marca";
import { obterSessao } from "../../lib/auth";
import { sair } from "./actions";
export const instant = false;


function BotaoSair() {
  return (
    <form action={sair}>
      <button
        type="submit"
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
      >
        Sair
      </button>
    </form>
  );
}

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");

  // Tem login, mas o perfil não existe no banco: não deixa usar e permite sair.
  if (!sessao.perfil) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-100 px-4 text-center">
        <p className="max-w-sm text-slate-700">
          Seu usuário ainda não tem perfil neste sistema. Peça ao administrador para liberar o acesso.
        </p>
        <BotaoSair />
      </main>
    );
  }

  const { perfil } = sessao;
  const itens = [
  { href: "/", rotulo: "Início" },
  { href: "/negociacoes", rotulo: "Funil" },
  { href: "/negociacoes/nova", rotulo: "Nova negociação" },
  ...(perfil.papel === "admin" ? [{ href: "/configuracao", rotulo: "Configuração" }] : []),
];

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 font-bold text-white">
              {MARCA.nome.charAt(0)}
            </span>
            <span className="font-bold text-slate-900">{MARCA.nome}</span>
          </Link>

          <nav className="flex flex-1 gap-1">
            {itens.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.rotulo}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <div className="text-right text-sm leading-tight">
              <div className="font-medium text-slate-900">{perfil.nome}</div>
              <div className="text-xs text-slate-500">
                {perfil.papel === "admin" ? "Administrador" : "Vendedor"}
              </div>
            </div>
            <BotaoSair />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
