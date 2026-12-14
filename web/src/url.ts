// Estado compartible en la URL: #p=2025-10_2026-09&d=robos&m=tasa&n=comuna&t=13101
import type { Filtro, Mes, Metrica, Nivel } from "./calc";

export interface Estado extends Filtro {
  territorio: number | null; // CUT seleccionado (comuna o región, según nivel)
}

const mes = (s: string): Mes | null => {
  const m = /^(\d{4})-(\d{1,2})$/.exec(s);
  return m && +m[2] >= 1 && +m[2] <= 12 ? [+m[1], +m[2]] : null;
};
const fmt = ([a, m]: Mes) => `${a}-${String(m).padStart(2, "0")}`;

export function leerUrl(hash: string, base: Estado): Estado {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const e = { ...base };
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
  return e;
}

export function escribirUrl(e: Estado): string {
  const p = new URLSearchParams({ p: `${fmt(e.desde)}_${fmt(e.hasta)}`, d: e.delito, m: e.metrica, n: e.nivel });
  if (e.territorio !== null) p.set("t", String(e.territorio));
  return `#${p.toString()}`;
}
