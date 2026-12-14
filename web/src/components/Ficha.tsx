import type { Metrica, Valor } from "../calc";
import { POBLACION_PEQUENA } from "../calc";
import * as fmt from "../formato";

interface Props {
  nombre: string;
  region?: string;
  esComuna: boolean;
  valor: Valor;
  regionValor?: Valor;
  pais: Valor;
  rankNacional?: number;
  totalNacional: number;
  rankRegional?: number;
  totalRegional?: number;
  metrica: Metrica;
  delito: string;
  periodo: string;
  sinPoligono: boolean;
  onCerrar: () => void;
}

/** Ficha básica del territorio. El desglose, la serie mensual y las comparaciones llegan en la fase 4. */
export default function Ficha(p: Props) {
  const v = p.valor;
  const comparar = (o: Valor | undefined, quien: string) =>
    o && o.tasa > 0 ? (
      <p className="ficha-comp">
        {v.tasa >= o.tasa
          ? `${fmt.entero((v.tasa / o.tasa) * 100 - 100)} % más alta que ${quien}`
          : `${fmt.entero(100 - (v.tasa / o.tasa) * 100)} % más baja que ${quien}`}{" "}
        ({fmt.tasa(o.tasa)})
      </p>
    ) : null;
  const nombreRanking = p.metrica === "casos" ? "casos" : p.metrica === "tasa" ? "tasa" : "variación";

  return (
    <section className="ficha" aria-labelledby="ficha-titulo">
      <header>
        <div>
          <h2 id="ficha-titulo">{p.nombre}</h2>
          {p.region && <p className="ficha-region">{p.region}</p>}
        </div>
        <button type="button" className="cerrar" onClick={p.onCerrar} aria-label="Cerrar ficha">×</button>
      </header>
      <p className="ficha-contexto">{p.delito}, {p.periodo}</p>

      <dl className="ficha-kpi">
        <div>
          <dt>Casos policiales</dt>
          <dd>{fmt.entero(v.casos)}</dd>
        </div>
        <div>
          <dt>Tasa por 100.000 hab.</dt>
          <dd>{fmt.tasa(v.tasa)}</dd>
          {comparar(p.regionValor, "la región")}
          {comparar(p.pais, "el país")}
        </div>
        <div>
          <dt>Respecto del año anterior</dt>
          <dd className={v.variacion === null ? "" : v.variacion > 0 ? "alza" : "baja"}>{fmt.pct(v.variacion)}</dd>
          {v.casosAnterior !== null && <p className="ficha-comp">{fmt.entero(v.casosAnterior)} casos en el mismo período</p>}
        </div>
        {p.rankNacional !== undefined && (
          <div>
            <dt>Lugar por {nombreRanking}</dt>
            <dd>
              {p.rankNacional} de {p.totalNacional}
              <span className="ficha-sub">{p.esComuna ? " comunas del país" : " regiones"}</span>
            </dd>
            {p.rankRegional !== undefined && (
              <p className="ficha-comp">{p.rankRegional} de {p.totalRegional} en su región</p>
            )}
          </div>
        )}
      </dl>

      {v.poblacion < POBLACION_PEQUENA && (
        <p className="aviso">
          Tiene unos {fmt.entero(v.poblacion)} habitantes. Con tan poca población, unos pocos casos mueven mucho la tasa.
        </p>
      )}
      {p.sinPoligono && <p className="aviso">Esta comuna no tiene límite en el mapa de la BCN, por eso no aparece dibujada.</p>}
      <p className="ficha-pob">Población estimada: {fmt.entero(v.poblacion)} (INE, base 2017).</p>
    </section>
  );
}
