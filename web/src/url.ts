// Estado compartible en la URL:
// #v=mapa&p=2025-10_2026-09&d=robos&m=tasa&n=comuna&t=13101&capa=enusc&i=PCOS&a=2025&c=13101,13114
import type { Filtro, Mes, Metrica, Nivel } from "./calc";

export type Vista = "mapa" | "ranking" | "comparar" | "percepcion" | "acerca";
export type Capa = "cead" | "enusc";
export const VISTAS: Vista[] = ["mapa", "ranking", "comparar", "percepcion", "acerca"];
export const MAX_COMPARAR = 4;

export interface Estado extends Filtro {
  vista: Vista;
  territorio: number | null; // CUT seleccionado (comuna o región, según nivel)
  capa: Capa; // qué pinta el mapa: casos policiales o percepción
  indicador: string; // indicador ENUSC
  anioEnusc: number;
  comparar: number[]; // CUT de hasta 4 territorios
}

const mes = (s: string): Mes | null => {
  const m = /^(\d{4})-(\d{1,2})$/.exec(s);
  return m && +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
};
const fmt = ([a, m]: Mes) => `${a}-${String(m).padStart(2, "0")}`;

export function leerUrl(hash: string, base: Estado): Estado {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const e = { ...base };
  const v = p.get("v");
  if (v && (VISTAS as string[]).includes(v)) e.vista = v as Vista;
  const [d, h] = (p.get("p") ?? "").split("_").map(mes);
  if (d && h) {
    e.desde = d;
    e.hasta = h;
  }
  const del = p.get("d");
  if (del && /^(robos|todos|[fgd]\d+)$/.test(del)) e.delito = del;
  const m = p.get("m");
  if (m === "tasa" || m === "casos" || m === "variacion") e.metrica = m as Metrica;
  const n = p.get("n");
  if (n === "comuna" || n === "region") e.nivel = n as Nivel;
  const t = Number(p.get("t"));
  e.territorio = p.get("t") && Number.isInteger(t) ? t : null;
  const capa = p.get("capa");
  if (capa === "cead" || capa === "enusc") e.capa = capa;
  const i = p.get("i");
  if (i && /^[A-Z0-9_]+$/.test(i)) e.indicador = i;
  const a = Number(p.get("a"));
  if (Number.isInteger(a) && a > 2000) e.anioEnusc = a;
  const c = p.get("c");
  if (c !== null)
    e.comparar = [...new Set(c.split(",").map(Number).filter((x) => Number.isInteger(x) && x > 0))].slice(0, MAX_COMPARAR);
  return e;
}

export function escribirUrl(e: Estado): string {
  const p = new URLSearchParams({ v: e.vista, p: `${fmt(e.desde)}_${fmt(e.hasta)}`, d: e.delito, m: e.metrica, n: e.nivel });
  if (e.territorio !== null) p.set("t", String(e.territorio));
  if (e.capa !== "cead") p.set("capa", e.capa);
  if (e.capa === "enusc" || e.vista === "percepcion") {
    p.set("i", e.indicador);
    p.set("a", String(e.anioEnusc));
  }
  if (e.comparar.length) p.set("c", e.comparar.join(","));
  return `#${p.toString().replace(/%2C/g, ",")}`;
}
