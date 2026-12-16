import type { NextRequest } from "next/server";
import { atualizarSessao } from "./lib/supabase/sessao";

// Next.js 16: o antigo "middleware" agora se chama "proxy".
export async function proxy(request: NextRequest) {
  return atualizarSessao(request);
}

export const config = {
  // Tudo, menos arquivos estáticos e imagens.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
