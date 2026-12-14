// Estadísticas policiales anuales del INE (ine.json), por región y país.
import type { Ine, MedidaIne } from "./data";

/** Suma por año de varias medidas de una región (0 = país); null si falta alguna, nunca la cuenta a medias. */
export function serieIne(ine: Ine, cut: number, claves: MedidaIne[]): (number | null)[] {
  const r = ine.regiones[String(cut)];
  return ine.anios.map((_, k) => {
    let s = 0;
    for (const c of claves) {
      const v = r?.[c]?.[k];
      if (v === null || v === undefined) return null;
      s += v;
    }
    return s;
  });
}

/** Lo que muestra la ficha, en este orden. "Denuncias y detenciones" es lo comparable con los casos del CEAD. */
export const INDICADORES_INE: { id: string; nombre: string; detalle: string; claves: MedidaIne[] }[] = [
  { id: "den", nombre: "Denuncias", detalle: "Carabineros y PDI", claves: ["den_c", "den_p"] },
  { id: "det", nombre: "Detenciones en flagrancia", detalle: "Carabineros", claves: ["det_c"] },
  { id: "pd", nombre: "Personas detenidas", detalle: "Carabineros y PDI", claves: ["pd_c", "pd_p"] },
  { id: "vic", nombre: "Víctimas registradas", detalle: "en denuncias de Carabineros y PDI", claves: ["vic_c", "vic_p"] },
];
export const COMPARABLE_CEAD: MedidaIne[] = ["den_c", "det_c", "den_p"];
