/**
 * R7: tira acento, passa pra maiúscula e apaga tudo que não for letra ou número.
 * "VW - VolksWagen" -> "VWVOLKSWAGEN"
 */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * R17: divisão inteira com arredondamento de meio centavo pra cima.
 * Só funciona com inteiros não negativos (dinheiro em centavos).
 * Evita decimais do JavaScript, que errariam o arredondamento.
 */
export function dividirArredondando(numerador: number, denominador: number): number {
  return Math.floor((2 * numerador + denominador) / (2 * denominador));
}

/** R25: soma dias a uma data AAAA-MM-DD, sem depender de fuso horário. */
export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split("-").map(Number);
  const resultado = new Date(Date.UTC(a, m - 1, d + dias));
  return resultado.toISOString().slice(0, 10);
}

/** Confere se é uma data AAAA-MM-DD que existe de verdade. */
export function dataValida(data: unknown): data is string {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const [a, m, d] = data.split("-").map(Number);
  const x = new Date(Date.UTC(a, m - 1, d));
  return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
}
