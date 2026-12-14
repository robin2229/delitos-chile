import type { Escala, Metrica } from "../calc";
import * as fmt from "../formato";

interface Props {
  escala: Escala;
  coloresClase: string[]; // un color por clase, el mismo arreglo que usa el mapa
  sinDato: string;
  metrica: Metrica;
  titulo: string;
  subtitulo: string;
  haySinDato: boolean;
}

/** Colores por clase: con menos de 7 clases se reparten a lo largo de toda la rampa. */
export function coloresPorClase(escala: Escala, rampa: string[]): string[] {
  const n = escala.cortes.length + 1;
  if (escala.tipo === "divergente") return rampa;
  return Array.from({ length: n }, (_, k) => rampa[Math.round((k * (rampa.length - 1)) / Math.max(1, n - 1))]);
}

/** Leyenda de clases: cada muestra con su rango. Cuantiles para casos y tasa; cortes fijos para la variación. */
export default function Leyenda({ escala, coloresClase, sinDato, metrica, titulo, subtitulo, haySinDato }: Props) {
  const c = escala.cortes;
  const n = c.length + 1;
  const f = (v: number) => (metrica === "variacion" ? fmt.pctEntero(v) : fmt.valor(metrica, v));
  const rango = (k: number) => (k === 0 ? `menos de ${f(c[0])}` : k === n - 1 ? `${f(c[k - 1])} o más` : `${f(c[k - 1])} a ${f(c[k])}`);

  return (
    <figure className="leyenda" aria-label="Leyenda del mapa">
      <figcaption>
        <strong>{titulo}</strong>
        <span>{subtitulo}</span>
      </figcaption>
      <ol>
        {Array.from({ length: n }, (_, k) => (
          <li key={k}>
            <i style={{ background: coloresClase[k] }} />
            {c.length === 0 ? "todos iguales" : rango(k)}
          </li>
        ))}
        {haySinDato && (
          <li>
            <i style={{ background: sinDato }} />
            {metrica === "variacion" ? "sin casos el año anterior" : "sin datos"}
          </li>
        )}
      </ol>
    </figure>
  );
}
