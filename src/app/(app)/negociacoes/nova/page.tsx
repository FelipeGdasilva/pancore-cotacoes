import { exigirPerfil } from "../../../../lib/auth";
import { createClient } from "../../../../lib/supabase/server";
import { FormularioNegociacao } from "./formulario";

export default async function PaginaNovaNegociacao() {
  const perfil = await exigirPerfil();

  if (!perfil.base_id) {
    return (
      <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
        Seu usuário não tem uma base definida. Peça ao administrador para configurar.
      </p>
    );
  }

  const supabase = await createClient();
  const { data: base } = await supabase.from("bases").select("nome").eq("id", perfil.base_id).maybeSingle();
  const { data: regionais } = await supabase
    .from("base_regionais")
    .select("regional_id")
    .eq("base_id", perfil.base_id);

  const ids = (regionais ?? []).map((r) => r.regional_id as string);
  let ufs: string[] = [];
  if (ids.length > 0) {
    const { data } = await supabase.from("regional_ufs").select("uf").in("regional_id", ids).order("uf");
    ufs = (data ?? []).map((u) => String(u.uf).trim());
  }

  return <FormularioNegociacao ufs={ufs} baseNome={base?.nome ?? ""} />;
}