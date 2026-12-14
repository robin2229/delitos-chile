// Acceso a las estimaciones ENUSC del sitio (percepcion.json).
import type { Calidad, Estimacion, IndicadorEnusc, Percepcion } from "./data";

export const NOMBRE_CALIDAD: Record<Calidad, string> = {
  f: "fiable",
  p: "poco fiable",
  n: "no fiable",
  c: "sin casos en la muestra",
};

export function indicador(p: Percepcion, id: string): IndicadorEnusc {
  return p.indicadores.find((i) => i.id === id) ?? p.indicadores[0];
}

/** Estimación de un territorio (cut 0 = país). undefined: la comuna no está en la muestra de ese año. */
export function estimacion(p: Percepcion, id: string, anio: number, cut: number): Estimacion | undefined {
  return p.valores[String(anio)]?.[id]?.[String(cut)];
}

/** Valor usable para pintar o graficar: con valor y con casos en la muestra. */
export function valorUsable(e: Estimacion | undefined): number | null {
  return e && e[0] !== null && e[3] !== "c" ? e[0] : null;
}

/** Año válido para el indicador: el pedido si existe, si no el más reciente. */
export function anioDe(ind: IndicadorEnusc, anio: number): number {
  return ind.anios.includes(anio) ? anio : ind.anios[ind.anios.length - 1];
}
