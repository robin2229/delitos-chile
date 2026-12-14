import type { Escala } from "../calc";

export interface Extra {
  color: string;
  texto: string;
  atenuado?: boolean; // muestra el color con la misma opacidad baja que usa el mapa
  rayado?: boolean; // muestra el rayado de poca población sobre el color
}

interface Props {
  escala: Escala;
  coloresClase: string[]; // un color por clase, el mismo arreglo que usa el mapa
  formato: (v: number) => string;
  titulo: string;
  subtitulo: string;
  extras: Extra[];
  nota?: string;
}

/** Colores por clase: con menos de 7 clases se reparten a lo largo de toda la rampa. */
export function coloresPorClase(escala: Escala, rampa: string[]): string[] {
  const n = escala.cortes.length + 1;
  if (escala.tipo === "divergente") return rampa;
  return Array.from({ length: n }, (_, k) => rampa[Math.round((k * (rampa.length - 1)) / Math.max(1, n - 1))]);
}

export const OPACIDAD_ATENUADA = 0.4;

/** Leyenda de clases: cada muestra con su rango, más las entradas especiales (sin datos, poco fiable). */
export default function Leyenda({ escala, coloresClase, formato, titulo, subtitulo, extras, nota }: Props) {
  const c = escala.cortes;
  const n = c.length + 1;
  const rango = (k: number) => (k === 0 ? `menos de ${formato(c[0])}` : k === n - 1 ? `${formato(c[k - 1])} o más` : `${formato(c[k - 1])} a ${formato(c[k])}`);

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
        {extras.map((x) => (
          <li key={x.texto}>
            <i className={x.rayado ? "rayado" : undefined} style={{ backgroundColor: x.color, opacity: x.atenuado ? OPACIDAD_ATENUADA : 1 }} />
            {x.texto}
          </li>
        ))}
      </ol>
      {nota && <p className="leyenda-nota">{nota}</p>}
    </figure>
  );
}
