import { useEffect, useState } from "react";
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

/** Las mismas entradas que muestra la leyenda, para dibujarlas en la imagen descargable del mapa. */
export function entradasLeyenda(escala: Escala, coloresClase: string[], formato: (v: number) => string, extras: Extra[]) {
  const c = escala.cortes;
  const n = c.length + 1;
  const rango = (k: number) => (c.length === 0 ? "todos iguales" : k === 0 ? `menos de ${formato(c[0])}` : k === n - 1 ? `${formato(c[k - 1])} o más` : `${formato(c[k - 1])} a ${formato(c[k])}`);
  return [
    ...Array.from({ length: n }, (_, k) => ({ color: coloresClase[k], texto: rango(k) })),
    ...extras.map((x) => ({ color: x.color, texto: x.texto, rayado: x.rayado, atenuado: x.atenuado })),
  ];
}

const CONSULTA_MOVIL = "(max-width: 860px)";

/** true en pantallas angostas (mismo corte que el CSS móvil); sigue los cambios de tamaño. */
function useMovil(): boolean {
  const [movil, setMovil] = useState(() => typeof matchMedia !== "undefined" && matchMedia(CONSULTA_MOVIL).matches);
  useEffect(() => {
    const mq = matchMedia(CONSULTA_MOVIL);
    const f = () => setMovil(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return movil;
}

/** Leyenda de clases: cada muestra con su rango, más las entradas especiales (sin datos, poco fiable). */
export default function Leyenda({ escala, coloresClase, formato, titulo, subtitulo, extras, nota }: Props) {
  const c = escala.cortes;
  const n = c.length + 1;
  const movil = useMovil();
  const [abierta, setAbierta] = useState(false);
  const plegada = movil && !abierta; // en el celular parte cerrada para no tapar el mapa
  const rango = (k: number) => (k === 0 ? `menos de ${formato(c[0])}` : k === n - 1 ? `${formato(c[k - 1])} o más` : `${formato(c[k - 1])} a ${formato(c[k])}`);

  return (
    <figure className={plegada ? "leyenda plegada" : "leyenda"} aria-label="Leyenda del mapa">
      {movil && (
        <button type="button" className="leyenda-boton" aria-expanded={!plegada} aria-controls="leyenda-contenido"
          onClick={() => setAbierta((a) => !a)}>
          <span className="leyenda-tira" aria-hidden="true">
            {coloresClase.slice(0, n).map((c, k) => <i key={k} style={{ background: c }} />)}
          </span>
          {plegada ? "Leyenda" : "Ocultar leyenda"}
        </button>
      )}
      {!plegada && (
      <div id="leyenda-contenido">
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
      </div>
      )}
    </figure>
  );
}
