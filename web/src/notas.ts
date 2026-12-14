// Notas sobre cambios en las series del CEAD: delitos creados por ley, categorías que dejaron de usarse y
// cifras que se suelen confundir. Se muestran en la ficha cuando el delito elegido las incluye.
import { delitosDe } from "./calc";
import type { Familia } from "./data";

export interface NotaSerie {
  delito: number;
  texto: string;
  /** Se muestra también cuando el delito va dentro de una selección grande (familia o "todos"). */
  siempre?: boolean;
}

export const NOTAS_SERIE: NotaSerie[] = [
  { delito: 10101, texto: "Homicidios: son casos policiales (denuncias y detenciones), no víctimas. La cifra oficial de víctimas de homicidio consumado viene de otro informe, de la Subsecretaría de Prevención del Delito y la Fiscalía (1.091 víctimas en 2025)." },
  { delito: 10102, texto: "Femicidios: es un delito desde fines de 2010 (Ley 20.480); no hay casos antes de 2011." },
  { delito: 10203, texto: "Acosos sexuales: el acoso sexual en espacios públicos es delito desde 2019 (Ley 21.153); no hay casos antes." },
  { delito: 20102, texto: "Robo violento de vehículo motorizado: es delito desde 2019 (Ley 21.170) y el CEAD lo registra desde 2020; antes esos casos se contaban como otros robos con violencia, así que no se compara con años anteriores." },
  { delito: 30104, texto: "Amenazas en contexto de violencia intrafamiliar: el CEAD solo usó esta categoría en 2017." },
  { delito: 30105, texto: "Violencia intrafamiliar no clasificada: el CEAD solo usó esta categoría en 2010 y 2011." },
  { delito: 50101, texto: "Disparo injustificado: se registra desde 2015 (Ley 20.813)." },
  { delito: 99903, siempre: true, texto: "Otros delitos o faltas: es una categoría residual que junta muchos delitos y faltas distintos. Creció fuerte desde 2024 y en algunas comunas fronterizas del norte es la mayoría de los casos, por eso pesa mucho en «Todos los delitos»." },
];

/** Notas que corresponden a una selección de delito. En selecciones grandes, solo las marcadas "siempre". */
export function notasDe(sel: string, catalogo: Familia[]): NotaSerie[] {
  const ds = delitosDe(sel, catalogo);
  const grande = ds.length > 6;
  return NOTAS_SERIE.filter((n) => ds.includes(n.delito) && (!grande || n.siempre));
}
