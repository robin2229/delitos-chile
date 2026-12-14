import { useEffect, useMemo } from "react";
import type { Datos, EntradaBusqueda } from "../data";
import { comunasDe, desglose, mesDeIdx, nombreDelito, ranking, serieMensual, tasaMovil, idxMes, type calcular, type Valor } from "../calc";
import type { Estado } from "../url";
import { MAX_COMPARAR } from "../url";
import { SERIES, type Tema } from "../colores";
import * as fmt from "../formato";
import type { Celda, RefExportador } from "../csv";
import { anioDe, estimacion, indicador, valorUsable } from "../percepcion";
import Buscador from "./Buscador";
import { Lineas, type Serie } from "./graficos";
import Descargable, { FUENTE_CEAD } from "./Descargable";

interface Props {
  datos: Datos;
  estado: Estado;
  r: ReturnType<typeof calcular>;
  nombres: Map<number, { nombre: string; region?: string }>;
  tema: Tema;
  onCambiar: (cuts: number[]) => void;
  onVer: (cut: number) => void;
  exportar: RefExportador;
}

const ENUSC_COMPARADOR = ["PCOS", "VH_DC"];

export default function Comparador({ datos, estado, r, nombres, tema, onCambiar, onVer, exportar }: Props) {
  const { cubo, catalogo } = datos;
  const cuts = estado.comparar;
  const valorDe = (cut: number): Valor | undefined =>
    cut >= 1000 ? r.comunas[cubo.comunas.indexOf(cut)] : r.regiones.find((x) => x.cut === cut);
  const rkComunas = ranking(r.comunas, "tasa");
  const rkRegiones = ranking(r.regiones, "tasa");
  const nombre = (cut: number) => nombres.get(cut)?.nombre ?? String(cut);
  const i0 = Math.max(0, idxMes(cubo, estado.desde));
  const i1 = Math.min(cubo.meses - 1, idxMes(cubo, estado.hasta));
  const desde = Math.max(11, i0 - 48);

  const lineas: Serie[] = useMemo(() => {
    const todas = comunasDe(cubo, 0);
    const neutro = tema === "oscuro" ? "#a3aab2" : "#59616a";
    return [
      ...cuts.map((cut, k) => {
        const idx = comunasDe(cubo, cut);
        return { id: String(cut), nombre: nombres.get(cut)?.nombre ?? String(cut), color: SERIES[tema][k], valores: tasaMovil(cubo, serieMensual(cubo, catalogo, estado.delito, idx), idx) };
      }),
      { id: "pais", nombre: "País", color: neutro, trazo: "guiones" as const, valores: tasaMovil(cubo, serieMensual(cubo, catalogo, estado.delito, todas), todas) },
    ];
  }, [cubo, catalogo, estado.delito, cuts, tema, nombres]);

  const partes = useMemo(
    () => cuts.map((cut) => desglose(cubo, catalogo, estado.delito, comunasDe(cubo, cut), estado)),
    [cubo, catalogo, estado.delito, estado.desde, estado.hasta, cuts],
  );
  // Filas del desglose: las partes del primer territorio (mismo conjunto para todos).
  const filasDesglose = partes[0]?.map((p) => ({ sel: p.sel, nombre: p.nombre })) ?? [];
  const tasaParte = (k: number, sel: string) => {
    const v = valorDe(cuts[k]);
    const casos = partes[k].find((p) => p.sel === sel)?.casos ?? 0;
    return v && v.poblacion > 0 ? (casos / v.poblacion) * 1e5 : null;
  };

  const P = datos.percepcion;
  const enusc = ENUSC_COMPARADOR.map((id) => {
    const ind = indicador(P, id);
    const a = anioDe(ind, estado.anioEnusc);
    return { id, nombre: `${ind.nombre} (${a})`, valores: cuts.map((cut) => valorUsable(estimacion(P, id, a, cut))) };
  });

  type FilaKpi = { nombre: string; valores: (number | null)[]; formato: (v: number) => string };
  const kpis: FilaKpi[] = [
    { nombre: "Casos policiales", valores: cuts.map((c) => valorDe(c)?.casos ?? null), formato: fmt.entero },
    { nombre: "Tasa por 100.000 hab.", valores: cuts.map((c) => valorDe(c)?.tasa ?? null), formato: fmt.tasa },
    { nombre: "Variación respecto del año anterior", valores: cuts.map((c) => valorDe(c)?.variacion ?? null), formato: (v) => fmt.pct(v) },
    { nombre: "Lugar por tasa en el país", valores: cuts.map((c) => (c >= 1000 ? rkComunas.get(c) : rkRegiones.get(c)) ?? null), formato: (v) => `${v}` },
    { nombre: "Población", valores: cuts.map((c) => valorDe(c)?.poblacion ?? null), formato: fmt.entero },
  ];

  useEffect(() => {
    exportar.current = () => ({
      nombre: `comparador-${estado.delito}-${fmt.periodo(estado.desde, estado.hasta)}`,
      encabezados: ["Indicador", ...cuts.map(nombre)],
      filas: [
        ...kpis.map((k): Celda[] => [k.nombre, ...k.valores.map((v) => (v === null ? null : Math.round(v * 1000) / 1000))]),
        ...filasDesglose.map((f): Celda[] => [`Tasa: ${f.nombre}`, ...cuts.map((_, k) => { const t = tasaParte(k, f.sel); return t === null ? null : Math.round(t * 10) / 10; })]),
        ...enusc.map((e): Celda[] => [`Encuesta: ${e.nombre} (%)`, ...e.valores]),
      ],
    });
  });

  const agregar = (e: EntradaBusqueda) => {
    if (!cuts.includes(e.cut) && cuts.length < MAX_COMPARAR) onCambiar([...cuts, e.cut]);
  };

  return (
    <section className="vista vista-comparar" aria-labelledby="comparar-titulo">
      <header className="vista-cabecera">
        <h2 id="comparar-titulo">Comparar territorios</h2>
        <div className="vista-controles">
          {cuts.length < MAX_COMPARAR && <Buscador entradas={datos.busqueda} onElegir={agregar} placeholder="Agregar comuna o región" limpiar />}
        </div>
      </header>
      <p className="vista-nota">
        {nombreDelito(estado.delito, catalogo)}, {fmt.periodo(estado.desde, estado.hasta)}. Hasta {MAX_COMPARAR} comunas o regiones;
        también puede agregarlas desde el ranking o la ficha.
      </p>

      {cuts.length === 0 ? (
        <p className="vacio">Todavía no hay territorios. Busque una comuna o región arriba para empezar.</p>
      ) : (
        <>
          <ul className="fichas-comparar">
            {cuts.map((cut, k) => (
              <li key={cut}>
                <i style={{ background: SERIES[tema][k] }} aria-hidden="true" />
                <button type="button" className="enlace" onClick={() => onVer(cut)}>{nombre(cut)}</button>
                {nombres.get(cut)?.region && <span className="fichas-region">{nombres.get(cut)!.region}</span>}
                <button type="button" className="cerrar" aria-label={`Quitar ${nombre(cut)}`} onClick={() => onCambiar(cuts.filter((c) => c !== cut))}>×</button>
              </li>
            ))}
          </ul>

          <div className="tabla-envoltura">
            <table className="tabla tabla-comparar">
              <thead>
                <tr>
                  <th scope="col"><span className="visualmente-oculto">Indicador</span></th>
                  {cuts.map((cut, k) => (
                    <th key={cut} scope="col" className="num"><i style={{ background: SERIES[tema][k] }} aria-hidden="true" />{nombre(cut)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kpis.map((f) => (
                  <tr key={f.nombre}>
                    <th scope="row">{f.nombre}</th>
                    {f.valores.map((v, k) => <td key={k} className="num">{v === null ? "sin dato" : f.formato(v)}</td>)}
                  </tr>
                ))}
                {filasDesglose.length > 1 && (
                  <tr className="tabla-seccion"><th colSpan={cuts.length + 1} scope="rowgroup">Tasa por tipo de delito (por 100.000 hab.)</th></tr>
                )}
                {filasDesglose.length > 1 && filasDesglose.map((f) => (
                  <tr key={f.sel}>
                    <th scope="row">{f.nombre}</th>
                    {cuts.map((_, k) => { const t = tasaParte(k, f.sel); return <td key={k} className="num">{t === null ? "sin dato" : fmt.tasa(t)}</td>; })}
                  </tr>
                ))}
                <tr className="tabla-seccion"><th colSpan={cuts.length + 1} scope="rowgroup">Encuesta ENUSC (urbana, con margen de error)</th></tr>
                {enusc.map((e) => (
                  <tr key={e.id}>
                    <th scope="row">{e.nombre}</th>
                    {e.valores.map((v, k) => <td key={k} className="num">{v === null ? "fuera de la muestra" : fmt.porcentaje(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="bloque-grafico">
            <h3>Tasa de los últimos 12 meses</h3>
            <p className="vista-nota">Casos de cada 12 meses por 100.000 habitantes. La línea de guiones es el país; el período elegido va sombreado.</p>
            <Descargable titulo={`Tasa de ${nombreDelito(estado.delito, catalogo).toLowerCase()} de los últimos 12 meses: ${cuts.map(nombre).join(", ")} y el país`}
              subtitulo={`Casos de cada 12 meses por 100.000 habitantes. Sombreado: ${fmt.periodo(estado.desde, estado.hasta)}`} fuente={FUENTE_CEAD} tema={tema}>
            <Lineas
              series={lineas} desde={desde} banda={[i0, i1]} leyenda alto={240}
              etiqueta={(i) => fmt.mesCorto(mesDeIdx(cubo, i))} anio={(i) => mesDeIdx(cubo, i)[0]} esEnero={(i) => mesDeIdx(cubo, i)[1] === 1}
              formato={fmt.tasa} titulo={`Tasa móvil de 12 meses de ${cuts.map(nombre).join(", ")} y el país`}
            />
            </Descargable>
          </section>
        </>
      )}
    </section>
  );
}
