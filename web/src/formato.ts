import type { Mes, Metrica } from "./calc";

const nf0 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const entero = (n: number) => nf0.format(n);
export const tasa = (n: number) => (n >= 100 || n === 0 ? nf0.format(n) : nf1.format(n));
export const pct = (p: number | null) => (p === null ? "sin base" : `${p > 0 ? "+" : p < 0 ? "−" : ""}${nf1.format(Math.abs(p * 100))} %`);

export const pctEntero = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : ""}${nf0.format(Math.abs(p * 100))} %`;

export function valor(m: Metrica, v: number | null): string {
  if (v === null) return "sin base";
  return m === "casos" ? entero(v) : m === "tasa" ? tasa(v) : pct(v);
}

export const mesCorto = ([a, m]: Mes) => `${MESES_CORTOS[m - 1]} ${a}`;

export function periodo(d: Mes, h: Mes): string {
  if (d[1] === 1 && h[1] === 12 && d[0] === h[0]) return `${d[0]}`;
  if (d[0] === h[0]) return `${MESES_CORTOS[d[1] - 1]}–${MESES_CORTOS[h[1] - 1]} ${d[0]}`;
  return `${mesCorto(d)} – ${mesCorto(h)}`;
}

export const NOMBRE_METRICA: Record<Metrica, string> = {
  tasa: "Tasa por 100.000 habitantes",
  casos: "Casos policiales",
  variacion: "Variación respecto del mismo período del año anterior",
};

/** Porcentaje ya expresado en 0–100 (ENUSC), con un decimal. */
export const puntos = (v: number) => `${nf1.format(v)} ${v === 1 ? "punto" : "puntos"}`;
export const porcentaje = (v: number) => `${nf1.format(v)} %`;
export const intervalo = (a: number | null, b: number | null) => (a === null || b === null ? "sin intervalo" : `${nf1.format(a)} a ${nf1.format(b)} %`);
/** Para ejes: 1,8 M, 600 mil (sin depender del ICU de cada navegador). */
export const corto = (n: number) =>
  Math.abs(n) >= 1e6 ? `${nf1.format(n / 1e6).replace(/,0$/, "")} M` : Math.abs(n) >= 1e4 ? `${nf0.format(n / 1e3)} mil` : nf0.format(n);
