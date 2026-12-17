const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 24999 -> "R$ 249,99" */
export function reais(centavos: number): string {
  return moeda.format(centavos / 100);
}

/** 24999 -> "249,99" (para preencher campos de digitação) */
export function centavosParaTexto(centavos: number): string {
  return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, "0")}`;
}

/** "77.829,00" ou "77829,5" -> centavos inteiros. Devolve null se o formato for inválido. */
export function reaisParaCentavos(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, "");
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, fracao = ""] = limpo.replace(/\./g, "").split(",");
  return Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
}

/** "2026-12-21" -> "21/12/2026" (sem passar por Date, para o fuso não mudar o dia) */
export function dataBR(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split("-");
  return `${dia}/${mes}/${ano}`;
}

export function dataHoraBR(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Hoje no horário de Brasília, AAAA-MM-DD. A Vercel roda em UTC, então não dá para usar new Date() puro. */
export function hojeSP(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}