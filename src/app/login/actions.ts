"use server";

import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";

export interface EstadoLogin {
  erro: string | null;
}

export async function entrar(_anterior: EstadoLogin, formData: FormData): Promise<EstadoLogin> {
  const email = String(formData.get("email") ?? "").trim();
  const senha = String(formData.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe o e-mail e a senha." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });

  if (error) {
    const credenciaisErradas = error.code === "invalid_credentials" || error.status === 400;
    return {
      erro: credenciaisErradas
        ? "E-mail ou senha incorretos."
        : "Não foi possível entrar agora. Tente de novo em instantes.",
    };
  }
  redirect("/");
}
