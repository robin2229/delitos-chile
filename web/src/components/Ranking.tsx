import { useEffect, useMemo, useState } from "react";
import type { Datos } from "../data";
import { POBLACION_PEQUENA, type calcular, type Valor } from "../calc";
import type { Estado } from "../url";
import { MAX_COMPARAR } from "../url";
import * as fmt from "../formato";
import type { Celda, RefExportador } from "../csv";

type Columna = "nombre" | "region" | "casos" | "tasa" | "variacion" | "poblacion";

export interface Fila extends Valor {
  nombre: string;
  region: string;
  cutRegion: number;
}

interface Props {
  datos: Datos;
  estado: Estado;
  r: ReturnType<typeof calcular>;
  nombres: Map<number, { nombre: string }>;
  onVer: (cut: number) => void;
  onComparar: (cut: number) => void;
  exportar: RefExportador; // el CSV exporta las mismas filas que se ven
  periodo: string;
}

const POBLACIONES = [0, POBLACION_PEQUENA, 20000, 50000, 100000];

export default function Ranking({ datos, estado, r, nombres, onVer, onComparar, exportar, periodo }: Props) {
  const esComuna = estado.nivel === "comuna";
  const [region, setRegion] = useState(0);
  const [minPob, setMinPob] = useState(esComuna ? POBLACION_PEQUENA : 0);
  const [orden, setOrden] = useState<{ col: Columna; desc: boolean } | null>(null);
  const col: Columna = orden?.col ?? estado.metrica;
  const desc = orden?.desc ?? true;

  const regionDe = useMemo(() => new Map(datos.cubo.regiones.map((x) => [x.cut, x.nombre])), [datos.cubo.regiones]);
  const filas: Fila[] = useMemo(() => {
    const base = esComuna ? r.comunas : r.regiones;
    return base
      .map((v, i) => {
        const cutRegion = esComuna ? datos.cubo.region_de_comuna[i] : v.cut;
        return { ...v, nombre: nombres.get(v.cut)?.nombre ?? String(v.cut), region: regionDe.get(cutRegion) ?? "", cutRegion };
      })
      .filter((f) => (!esComuna || !region || f.cutRegion === region) && f.poblacion >= (esComuna ? minPob : 0));
  }, [r, esComuna, region, minPob, nombres, regionDe, datos.cubo.region_de_comuna]);

  const ordenadas = useMemo(() => {
    const clave = (f: Fila): number | string | null => (col === "nombre" ? f.nombre : col === "region" ? f.region : f[col]);
    return [...filas].sort((a, b) => {
      const x = clave(a), y = clave(b);
      if (x === null) return 1; // sin valor siempre al final
      if (y === null) return -1;
      const c = typeof x === "string" ? x.localeCompare(y as string, "es") : x - (y as number);
      return desc ? -c : c;
    });
  }, [filas, col, desc]);

  const encabezados = ["Lugar", esComuna ? "Comuna" : "Región", ...(esComuna ? ["Región"] : []), "Casos", "Tasa por 100.000 hab.", "Variación anual (%)", "Población"];
  const csv = (): Celda[][] => ordenadas.map((f, k) => [
    k + 1, f.nombre, ...(esComuna ? [f.region] : []), f.casos, Math.round(f.tasa * 10) / 10,
    f.variacion === null ? null : Math.round(f.variacion * 1000) / 10, Math.round(f.poblacion),
  ]);
  useEffect(() => {
    exportar.current = () => ({ nombre: `ranking-${esComuna ? "comunas" : "regiones"}-${estado.delito}-${periodo}`, encabezados, filas: csv() });
  });

  const cab = (c: Columna, texto: string, num = false) => (
    <th scope="col" className={num ? "num" : undefined}
      aria-sort={col === c ? (desc ? "descending" : "ascending") : undefined}>
      <button type="button" onClick={() => setOrden({ col: c, desc: col === c ? !desc : num })}>
        {texto}{col === c ? (desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  return (
    <section className="vista vista-ranking" aria-labelledby="ranking-titulo">
      <header className="vista-cabecera">
        <h2 id="ranking-titulo">Ranking de {esComuna ? "comunas" : "regiones"}</h2>
        <div className="vista-controles">
          {esComuna && (
            <label className="campo">
              <span>Región</span>
              <select value={region} onChange={(e) => setRegion(+e.target.value)}>
                <option value={0}>Todo Chile</option>
                {datos.cubo.regiones.map((x) => <option key={x.cut} value={x.cut}>{x.nombre}</option>)}
              </select>
            </label>
          )}
          {esComuna && (
            <label className="campo">
              <span>Población mínima</span>
              <select value={minPob} onChange={(e) => setMinPob(+e.target.value)}>
                {POBLACIONES.map((p) => <option key={p} value={p}>{p === 0 ? "Todas las comunas" : `${fmt.entero(p)} habitantes`}</option>)}
              </select>
            </label>
          )}
        </div>
      </header>
      <p className="vista-nota">
        {ordenadas.length} {esComuna ? "comunas" : "regiones"}.
        {esComuna && minPob > 0 && ` Se excluyen las de menos de ${fmt.entero(minPob)} habitantes, donde pocos casos mueven mucho la tasa.`}
        {" "}Pulse un encabezado para ordenar; el nombre abre la ficha en el mapa.
      </p>
      <div className="tabla-envoltura">
        <table className="tabla">
          <thead>
            <tr>
              <th scope="col" className="num">Lugar</th>
              {cab("nombre", esComuna ? "Comuna" : "Región")}
              {esComuna && cab("region", "Región")}
              {cab("casos", "Casos", true)}
              {cab("tasa", "Tasa", true)}
              {cab("variacion", "Variación", true)}
              {cab("poblacion", "Población", true)}
              <th scope="col"><span className="visualmente-oculto">Comparar</span></th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((f, k) => {
              const en = estado.comparar.includes(f.cut);
              return (
                <tr key={f.cut} aria-current={estado.territorio === f.cut ? "true" : undefined}>
                  <td className="num">{k + 1}</td>
                  <th scope="row"><button type="button" className="enlace" onClick={() => onVer(f.cut)}>{f.nombre}</button></th>
                  {esComuna && <td>{f.region}</td>}
                  <td className="num">{fmt.entero(f.casos)}</td>
                  <td className="num">{fmt.tasa(f.tasa)}</td>
                  <td className={`num ${f.variacion === null ? "" : f.variacion > 0 ? "alza" : "baja"}`}>{fmt.pct(f.variacion)}</td>
                  <td className="num">{fmt.entero(f.poblacion)}</td>
                  <td>
                    <button type="button" className="boton-mini" aria-pressed={en}
                      disabled={!en && estado.comparar.length >= MAX_COMPARAR} onClick={() => onComparar(f.cut)}
                      aria-label={`${en ? "Quitar" : "Agregar"} ${f.nombre} ${en ? "del" : "al"} comparador`}>
                      {en ? "En comparador" : "Comparar"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
