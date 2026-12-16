/**
 * Lê as duas variáveis públicas do Supabase (URL e chave publishable).
 * Importante: os nomes são escritos por extenso de propósito. O Next.js só troca
 * `process.env.NEXT_PUBLIC_...` pelo valor quando o nome aparece literalmente.
 * A chave secret/service_role NUNCA entra aqui nem em nenhum código do app.
 */
export function variaveisSupabase(): { url: string; chave: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chave) {
    throw new Error(
      "Faltam NEXT_PUBLIC_SUPABASE_URL e/ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (veja o .env.example).",
    );
  }
  return { url, chave };
}
