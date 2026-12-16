import { createBrowserClient } from "@supabase/ssr";
import { variaveisSupabase } from "./env";

/** Cliente para componentes que rodam no navegador ("use client"). */
export function createClient() {
  const { url, chave } = variaveisSupabase();
  return createBrowserClient(url, chave);
}
