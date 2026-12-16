import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { variaveisSupabase } from "./env";

// Páginas que abrem sem login. A proposta é o link que o cliente recebe.
const ROTAS_PUBLICAS = ["/login", "/proposta"];

function ehPublica(caminho: string): boolean {
  return ROTAS_PUBLICAS.some((rota) => caminho === rota || caminho.startsWith(`${rota}/`));
}

/**
 * Roda a cada requisição (chamada pelo src/proxy.ts):
 *  1. renova a sessão do Supabase, se precisar, e grava os cookies novos;
 *  2. sem login, manda para /login (exceto nas rotas públicas);
 *  3. com login, tira da tela de /login.
 */
export async function atualizarSessao(request: NextRequest): Promise<NextResponse> {
  const { url, chave } = variaveisSupabase();
  let resposta = NextResponse.next({ request });

  const supabase = createServerClient(url, chave, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        resposta = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          resposta.cookies.set(name, value, options),
        );
        // Resposta com cookie de login nunca pode ficar em cache (CDN/Vercel).
        Object.entries(headers).forEach(([chaveHeader, valor]) =>
          resposta.headers.set(chaveHeader, valor),
        );
      },
    },
  });

  // Confere a assinatura do token de login (não confia só no cookie).
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);
  const caminho = request.nextUrl.pathname;

  const redirecionar = (destino: string) => {
    const redirecionamento = NextResponse.redirect(new URL(destino, request.url));
    // Leva junto os cookies renovados e os cabeçalhos anti-cache.
    resposta.cookies.getAll().forEach((cookie) => redirecionamento.cookies.set(cookie));
    resposta.headers.forEach((valor, nome) => {
      if (["cache-control", "expires", "pragma"].includes(nome.toLowerCase())) {
        redirecionamento.headers.set(nome, valor);
      }
    });
    return redirecionamento;
  };

  if (!logado && !ehPublica(caminho)) return redirecionar("/login");
  if (logado && caminho === "/login") return redirecionar("/");
  return resposta;
}
