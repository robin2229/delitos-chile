import { Fragment, useEffect, useRef } from "react";
import type { Region } from "../data";
import type { Nivel } from "../calc";
import type { Enfoque } from "./Mapa";

interface Props {
  motivo: "webgl" | "error";
  titulo: string;
  nota?: string;
  nivel: Nivel;
  regiones: Region[]; // orden norte → sur
  comunas: number[];
  regionDeComuna: number[]; // paralelo a comunas
  nombre: (cut: number) => string;
  columnas: string[];
  celdas: (cut: number) => string[]; // una por columna
  marca: (cut: number) => string | null; // advertencia junto al nombre (poca población)
  seleccion: number | null;
  enfoque: Enfoque | null;
  visible: boolean;
  onSeleccionar: (cut: number) => void;
}

/** Reemplazo del mapa cuando no se puede dibujar: los mismos territorios y valores, de norte a sur. */
export default function TablaMapa(p: Props) {
  const caja = useRef<HTMLDivElement>(null);

  // Donde el mapa se acercaría a un territorio, la tabla se desplaza hasta él (0 = todo Chile, al inicio).
  // Mientras está oculta (otra vista) no se puede desplazar: se hace al mostrarse.
  useEffect(() => {
    const c = caja.current;
    if (!c || !p.visible || !p.enfoque) return;
    const fila = c.querySelector<HTMLElement>(`[data-cut="${p.enfoque.cut}"]`);
    if (p.enfoque.cut === 0) c.scrollTop = 0;
    else if (fila) {
      const cabecera = c.querySelector("thead")!.getBoundingClientRect().height;
      c.scrollTop += fila.getBoundingClientRect().top - c.getBoundingClientRect().top - cabecera;
    }
  }, [p.enfoque, p.visible, p.nivel]);

  const fila = (cut: number) => {
    const marca = p.marca(cut);
    return (
      <tr key={cut} data-cut={cut} aria-current={p.seleccion === cut ? "true" : undefined}>
        <th scope="row">
          <button type="button" className="enlace" onClick={() => p.onSeleccionar(cut)}>{p.nombre(cut)}</button>
          {marca && <small>{marca}</small>}
        </th>
        {p.celdas(cut).map((x, i) => <td key={i} className="num">{x}</td>)}
      </tr>
    );
  };

  return (
    <section className="tabla-mapa" aria-label="Datos del mapa en tabla">
      <p className="aviso" role="status">
        {p.motivo === "webgl"
          ? "Este navegador no puede dibujar el mapa porque no tiene WebGL disponible."
          : "No se pudo dibujar el mapa."}{" "}
        Estos son los mismos datos en una tabla.
      </p>
      <p className="tabla-mapa-titulo"><strong>{p.titulo}</strong>{p.nota && <span>{p.nota}</span>}</p>
      <div className="tabla-envoltura" ref={caja} tabIndex={0} role="region" aria-label={p.titulo}>
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col">{p.nivel === "comuna" ? "Comuna" : "Región"}</th>
              {p.columnas.map((c) => <th key={c} scope="col" className="num">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {p.nivel === "region" ? p.regiones.map((r) => fila(r.cut)) : p.regiones.map((r) => (
              <Fragment key={r.cut}>
                <tr className="tabla-seccion" data-cut={r.cut}><th scope="rowgroup" colSpan={p.columnas.length + 1}>{r.nombre}</th></tr>
                {p.comunas.filter((_, i) => p.regionDeComuna[i] === r.cut)
                  .sort((a, b) => p.nombre(a).localeCompare(p.nombre(b), "es")).map(fila)}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
