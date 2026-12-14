import { useEffect, useMemo } from "react";
import type { Datos } from "../data";
import { nombreDelito, type calcular, type Mes } from "../calc";
import type { Estado } from "../url";
import { SECUENCIAL_PERCEPCION, type Tema } from "../colores";
import * as fmt from "../formato";
import type { RefExportador } from "../csv";
import { anioDe, estimacion, indicador, NOMBRE_CALIDAD } from "../percepcion";
import { Dispersion, type Punto } from "./graficos";
import Descargable, { FUENTE_CEAD, fuenteEnusc } from "./Descargable";

interface Props {
  datos: Datos;
  estado: Estado;
  r: ReturnType<typeof calcular>;
  nombres: Map<number, { nombre: string; region?: string }>;
  tema: Tema;
  onCambio: (c: Partial<Estado>) => void;
  onVer: (cut: number) => void;
  exportar: RefExportador;
}

/** Dispersión por comuna: tasa de casos policiales (CEAD) contra un indicador de la ENUSC. */
export default function PercepcionVsCasos({ datos, estado, r, nombres, tema, onCambio, onVer, exportar }: Props) {
  const { cubo, catalogo, percepcion: P } = datos;
  const ind = indicador(P, estado.indicador);
  const anio = anioDe(ind, estado.anioEnusc);
  const delito = nombreDelito(estado.delito, catalogo);
  const periodo = fmt.periodo(estado.desde, estado.hasta);

  const { puntos, excluidas } = useMemo(() => {
    const out: (Punto & { calidad: string; region: string; casos: number })[] = [];
    let excluidas = 0;
    cubo.comunas.forEach((cut, ci) => {
      const e = estimacion(P, ind.id, anio, cut);
      if (!e) return; // fuera de la muestra: no se dibuja ni se imputa
      const v = r.comunas[ci];
      if (e[0] === null || e[3] === "c" || !(v.tasa > 0)) { excluidas++; return; }
      out.push({
        id: cut, x: v.tasa, y: e[0], yInf: e[1], ySup: e[2], hueco: e[3] !== "f",
        nombre: nombres.get(cut)?.nombre ?? String(cut), calidad: NOMBRE_CALIDAD[e[3]],
        region: nombres.get(cut)?.region ?? "", casos: v.casos,
      });
    });
    return { puntos: out, excluidas };
  }, [cubo.comunas, P, ind.id, anio, r.comunas, nombres]);

  const pais = estimacion(P, ind.id, anio, 0);
  const huecos = puntos.filter((q) => q.hueco).length;
  const finAnio: Mes = anio < cubo.fin[0] ? [anio, 12] : (cubo.fin as Mes);
  const mismoAnio = estado.desde[0] === anio && estado.desde[1] === 1 && estado.hasta[0] === finAnio[0] && estado.hasta[1] === finAnio[1];

  useEffect(() => {
    exportar.current = () => ({
      nombre: `percepcion-vs-casos-${ind.id}-${anio}-${estado.delito}-${periodo}`,
      encabezados: ["Comuna", "Región", "Casos", "Tasa por 100.000 hab.", `${ind.nombre} (%)`, "IC 95 % inferior", "IC 95 % superior", "Calidad INE"],
      filas: puntos.map((q) => [q.nombre, q.region, q.casos, Math.round(q.x * 10) / 10, q.y, q.yInf, q.ySup, q.calidad]),
    });
  });

  return (
    <section className="vista vista-percepcion" aria-labelledby="percepcion-titulo">
      <header className="vista-cabecera">
        <h2 id="percepcion-titulo">Percepción vs. casos policiales</h2>
        {!mismoAnio && (
          <div className="vista-controles">
            <button type="button" className="boton-secundario" onClick={() => onCambio({ desde: [anio, 1], hasta: finAnio })}>
              Usar los casos de {anio}, el año de la encuesta
            </button>
          </div>
        )}
      </header>
      <p className="vista-nota">
        Cada punto es una de las {puntos.length} comunas de la muestra ENUSC {anio}. Horizontal: tasa de {delito.toLowerCase()} por
        100.000 habitantes ({periodo}), en escala logarítmica. Vertical: {ind.nombre.toLowerCase()}. Las líneas marcan el valor del
        país. Los puntos huecos son estimaciones poco o no fiables según el INE{huecos ? ` (${huecos})` : ""}
        {excluidas ? `; ${excluidas} comunas sin estimación no se dibujan` : ""}. Pulse un punto para abrir su ficha.
      </p>

      {pais && pais[0] !== null && (
        <Descargable titulo={`${ind.nombre} contra la tasa de ${delito.toLowerCase()}`}
          subtitulo={`${puntos.length} comunas de la muestra ENUSC ${anio}; casos ${periodo}. Las líneas marcan el valor del país; puntos huecos: estimaciones poco fiables.`}
          fuente={`${fuenteEnusc(anio)} ${FUENTE_CEAD.replace("Fuente: c", "C")}`} tema={tema}>
        <Dispersion
          puntos={puntos}
          xRef={r.pais.tasa}
          yRef={pais[0]}
          color={SECUENCIAL_PERCEPCION[tema][4]}
          ejeX={`Tasa de ${delito.toLowerCase()} →`}
          ejeY={`↑ ${ind.nombre} (%)`}
          formatoX={fmt.tasa}
          formatoY={(v) => `${fmt.entero(v)} %`}
          cuadrantes={["Menos casos, más percepción", "Más casos y más percepción", "Menos casos y menos percepción", "Más casos, menos percepción"]}
          seleccion={estado.territorio}
          onElegir={onVer}
          titulo={`Dispersión de ${puntos.length} comunas: tasa de ${delito} contra ${ind.nombre}, ENUSC ${anio}`}
          tip={(q) => {
            const x = puntos.find((p) => p.id === q.id)!;
            return (
              <>
                <strong>{x.nombre}</strong>
                <span className="tip-region">{x.region}</span>
                <dl>
                  <dt>Tasa</dt><dd>{fmt.tasa(x.x)}</dd>
                  <dt>Encuesta</dt><dd>{fmt.porcentaje(x.y)}</dd>
                  <dt>Intervalo</dt><dd>{fmt.intervalo(x.yInf, x.ySup)}</dd>
                </dl>
                {x.hueco && <span className="tip-nota">Estimación {x.calidad} según el INE.</span>}
              </>
            );
          }}
        />
        </Descargable>
      )}
      <p className="vista-nota">
        Leer con cuidado: la encuesta es urbana y mide lo que la gente siente y vive, incluidos delitos que no se denuncian; los casos
        policiales solo cuentan lo denunciado o detectado por las policías. Que dos comunas estén en el mismo cuadrante no significa
        que una cosa cause la otra.
      </p>
      <details className="tabla-detalle">
        <summary>Ver los datos como tabla</summary>
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Comuna</th><th scope="col">Región</th><th scope="col" className="num">Tasa</th>
                <th scope="col" className="num">Encuesta</th><th scope="col" className="num">Intervalo de 95 %</th><th scope="col">Calidad</th>
              </tr>
            </thead>
            <tbody>
              {[...puntos].sort((a, b) => b.y - a.y).map((q) => (
                <tr key={q.id}>
                  <th scope="row"><button type="button" className="enlace" onClick={() => onVer(q.id)}>{q.nombre}</button></th>
                  <td>{q.region}</td>
                  <td className="num">{fmt.tasa(q.x)}</td>
                  <td className="num">{fmt.porcentaje(q.y)}</td>
                  <td className="num">{fmt.intervalo(q.yInf, q.ySup)}</td>
                  <td>{q.calidad}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
