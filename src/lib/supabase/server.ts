import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { variaveisSupabase } from "./env";

/**
 * Cliente para o servidor (páginas, server actions, rotas).
 * Usa a sessão do usuário que fez a requisição, então o RLS do banco vale
 * exatamente como foi escrito: o app nunca fala com o banco "como administrador".
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, chave } = variaveisSupabase();

  return createServerClient(url, chave, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Chamado de um Server Component, que não pode gravar cookie.
          // Sem problema: o proxy (src/proxy.ts) já renova a sessão a cada requisição.
        }
      },
    },
  });
}
