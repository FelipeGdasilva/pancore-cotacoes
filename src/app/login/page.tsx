import type { Metadata } from "next";
import { MARCA } from "../../lib/marca";
import { FormularioLogin } from "./formulario";

export const metadata: Metadata = { title: `Entrar · ${MARCA.nome}` };

export default function PaginaLogin() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-sm ring-1 ring-slate-200">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-xl font-bold text-white">
            {MARCA.nome.charAt(0)}
          </div>
          <h1 className="text-xl font-bold text-slate-900">{MARCA.nome}</h1>
          <p className="text-sm text-slate-500">{MARCA.assinatura}</p>
        </div>
        <FormularioLogin />
      </div>
    </main>
  );
}
