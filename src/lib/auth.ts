import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Papel = "admin" | "vendedor";

export interface Perfil {
  id: string;
  nome: string;
  email: string | null;
  papel: Papel;
  base_id: string | null;
}

export interface Sessao {
  userId: string;
  perfil: Perfil | null; // null = tem login mas ainda não tem perfil no banco
}

/**
 * Quem está logado, confirmado no servidor de autenticação do Supabase.
 * Usa cache() para consultar uma vez só por requisição.
 */
export const obterSessao = cache(async (): Promise<Sessao | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: perfil } = await supabase
    .from("perfis")
    .select("id, nome, email, papel, base_id")
    .eq("id", user.id)
    .maybeSingle();

  return { userId: user.id, perfil: (perfil as Perfil | null) ?? null };
});

/** Para páginas que exigem login. Sem login, vai para /login. */
export async function exigirPerfil(): Promise<Perfil> {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  if (!sessao.perfil) redirect("/?aviso=sem-perfil");
  return sessao.perfil;
}

/** Para a Configuração: só administrador. Vendedor volta para o início com um aviso. */
export async function exigirAdmin(): Promise<Perfil> {
  const perfil = await exigirPerfil();
  if (perfil.papel !== "admin") redirect("/?aviso=sem-permissao");
  return perfil;
}
