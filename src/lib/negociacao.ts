export const ETAPAS = [
  { id: "novo_lead", rotulo: "Novo lead" },
  { id: "cotacao", rotulo: "Cotação" },
  { id: "em_negociacao", rotulo: "Em negociação" },
  { id: "venda", rotulo: "Venda" },
  { id: "perdida", rotulo: "Perdida" },
] as const;

export type EtapaId = (typeof ETAPAS)[number]["id"];

export function ehEtapa(valor: string): valor is EtapaId {
  return ETAPAS.some((etapa) => etapa.id === valor);
}