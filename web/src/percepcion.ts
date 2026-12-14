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

export interface Diferencia {
  puntos: number; // actual − anterior, en puntos porcentuales
  significativa: boolean;
}

/**
 * Diferencia entre dos años y si es estadísticamente significativa al 95 %. Aproxima la prueba del INE
 * (t de Student con diseño complejo) con el error estándar que se deduce de cada intervalo de confianza:
 * ee = (superior − inferior) / (2 × 1,96), muestras independientes. null si falta algún intervalo.
 */
export function diferencia(actual: Estimacion | undefined, anterior: Estimacion | undefined): Diferencia | null {
  if (!actual || !anterior) return null;
  const [v1, a1, b1] = actual, [v0, a0, b0] = anterior;
  if (v1 === null || v0 === null || a1 === null || b1 === null || a0 === null || b0 === null) return null;
  if (actual[3] === "c" || anterior[3] === "c") return null;
  const ee = Math.hypot((b1 - a1) / 3.92, (b0 - a0) / 3.92);
  const puntos = v1 - v0;
  return { puntos, significativa: ee > 0 && Math.abs(puntos) / ee > 1.96 };
}

/** Año válido para el indicador: el pedido si existe, si no el más reciente. */
export function anioDe(ind: IndicadorEnusc, anio: number): number {
  return ind.anios.includes(anio) ? anio : ind.anios[ind.anios.length - 1];
}
