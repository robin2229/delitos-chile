import { useMemo, useState } from "react";
import type { Datos, Estimacion } from "../data";
import { casosAnuales, comunasDe, desglose, poblacionAnio, idxMes, mesDeIdx, nombreDelito, POBLACION_PEQUENA, ranking, serieMensual, tasaMovil, type calcular, type Valor } from "../calc";
import type { Estado } from "../url";
import { ESCALA_RESPUESTA, SERIES, type Tema } from "../colores";
import * as fmt from "../formato";
import { anioDe, diferencia, estimacion, indicador, NOMBRE_CALIDAD, valorUsable } from "../percepcion";
import { COMPARABLE_CEAD, INDICADORES_INE, serieIne } from "../ine";
import { Barras, BarrasDivergentes, Lineas, type Serie } from "./graficos";
import Descargable, { FUENTE_CEAD, fuenteEnusc } from "./Descargable";
import { notasDe } from "../notas";

interface Props {
  datos: Datos;
  estado: Estado;
  r: ReturnType<typeof calcular>;
  cut: number;
  nombre: string;
  tema: Tema;
  enComparador: boolean;
  comparadorLleno: boolean;
  onComparar: () => void;
  onCerrar: (conTeclado: boolean) => void;
}

/** Indicadores ENUSC que la ficha muestra siempre (más el elegido en el mapa, si es otro). */
const CLAVE_ENUSC = ["PCOS", "PCASA_NOCHE", "PADC", "VH_DC"];
const ANIOS_ANTES = 4; // la serie arranca 4 años antes del período elegido

export default function Ficha({ datos, estado, r, cut, nombre, tema, enComparador, comparadorLleno, onComparar, onCerrar }: Props) {
  const { cubo, catalogo } = datos;
  const esComuna = cut >= 1000;
  const ci = esComuna ? cubo.comunas.indexOf(cut) : -1;
  const cutReg = esComuna ? cubo.region_de_comuna[ci] : cut;
  const regionNombre = cubo.regiones.find((x) => x.cut === cutReg)?.nombre;
  const v: Valor | undefined = esComuna ? r.comunas[ci] : r.regiones.find((x) => x.cut === cut);
  const regionValor = esComuna ? r.regiones.find((x) => x.cut === cutReg) : undefined;

  const i0 = Math.max(0, idxMes(cubo, estado.desde));
  const i1 = Math.min(cubo.meses - 1, idxMes(cubo, estado.hasta));
  const desde = Math.max(0, i0 - ANIOS_ANTES * 12);

  const series = useMemo(() => {
    const idx = comunasDe(cubo, cut);
    const mensual = serieMensual(cubo, catalogo, estado.delito, idx);
    const propia = tasaMovil(cubo, mensual, idx);
    const reg = esComuna ? tasaMovil(cubo, serieMensual(cubo, catalogo, estado.delito, comunasDe(cubo, cutReg)), comunasDe(cubo, cutReg)) : null;
    const todas = comunasDe(cubo, 0);
    const pais = tasaMovil(cubo, serieMensual(cubo, catalogo, estado.delito, todas), todas);
    return { mensual, propia, reg, pais };
  }, [cubo, catalogo, estado.delito, cut, cutReg, esComuna]);

  const partes = useMemo(() => desglose(cubo, catalogo, estado.delito, comunasDe(cubo, cut), estado), [cubo, catalogo, estado.delito, estado.desde, estado.hasta, cut]);

  if (!v) return null;
  const rk = ranking(esComuna ? r.comunas : r.regiones, estado.metrica);
  const mismos = esComuna ? r.comunas.filter((_, i) => cubo.region_de_comuna[i] === cutReg) : [];
  const rkReg = esComuna ? ranking(mismos, estado.metrica) : undefined;
  const nombreRanking = estado.metrica === "casos" ? "casos" : estado.metrica === "tasa" ? "tasa" : "variación";
  const delito = nombreDelito(estado.delito, catalogo);
  const etiquetaMes = (i: number) => fmt.mesCorto(mesDeIdx(cubo, i));
  const comparar = (o: Valor | undefined, quien: string) =>
    o && o.tasa > 0 ? (
      <p className="ficha-comp">
        {v.tasa >= o.tasa
          ? `${fmt.entero((v.tasa / o.tasa) * 100 - 100)} % más alta que ${quien}`
          : `${fmt.entero(100 - (v.tasa / o.tasa) * 100)} % más baja que ${quien}`}{" "}
        ({fmt.tasa(o.tasa)})
      </p>
    ) : null;

  const neutro = tema === "oscuro" ? "#a3aab2" : "#59616a";
  const lineasTasa: Serie[] = [
    { id: "t", nombre, valores: series.propia, color: SERIES[tema][0] },
    ...(series.reg ? [{ id: "r", nombre: "Región", valores: series.reg, color: neutro, trazo: "guiones" as const }] : []),
    { id: "p", nombre: "País", valores: series.pais, color: neutro },
  ];
  const totalPartes = partes.reduce((s, x) => s + x.casos, 0);
  const sinPoligono = datos.meta.geo.sin_poligono.includes(cut);
  // Con la capa de percepción en el mapa, ese bloque va primero.
  const percepcion = <BloquePercepcion datos={datos} estado={estado} cut={cut} cutReg={esComuna ? cutReg : 0} esComuna={esComuna} />;

  return (
    <section className="ficha" aria-labelledby="ficha-titulo"
      onKeyDown={(ev) => { if (ev.key === "Escape" && !(ev.target instanceof HTMLSelectElement)) { ev.stopPropagation(); onCerrar(true); } }}>
      <header>
        <div>
          <h2 id="ficha-titulo">{nombre}</h2>
          {esComuna && regionNombre && <p className="ficha-region">{regionNombre}</p>}
        </div>
        <button type="button" className="cerrar" onClick={(ev) => onCerrar(ev.detail === 0)} aria-label="Cerrar ficha (Escape)">×</button>
      </header>
      <p className="ficha-contexto">{delito}, {fmt.periodo(estado.desde, estado.hasta)}</p>
      <button type="button" className="boton-secundario" onClick={onComparar} disabled={!enComparador && comparadorLleno}
        aria-pressed={enComparador}>
        {enComparador ? "Quitar del comparador" : comparadorLleno ? "Comparador lleno (4)" : "Agregar al comparador"}
      </button>

      {estado.capa === "enusc" && percepcion}

      <dl className="ficha-kpi">
        <div>
          <dt>Casos policiales</dt>
          <dd>{fmt.entero(v.casos)}</dd>
        </div>
        <div>
          <dt>Tasa por 100.000 hab.</dt>
          <dd>{fmt.tasa(v.tasa)}</dd>
          {comparar(regionValor, "la región")}
          {comparar(r.pais, "el país")}
        </div>
        <div>
          <dt>Respecto del año anterior</dt>
          <dd className={v.variacion === null ? "" : v.variacion > 0 ? "alza" : "baja"}>{fmt.pct(v.variacion)}</dd>
          {v.casosAnterior !== null && <p className="ficha-comp">{fmt.entero(v.casosAnterior)} casos en el mismo período</p>}
        </div>
        {rk.has(cut) && (
          <div>
            <dt>Lugar por {nombreRanking}</dt>
            <dd>
              {rk.get(cut)} de {rk.size}
              <span className="ficha-sub">{esComuna ? " comunas del país" : " regiones"}</span>
            </dd>
            {rkReg?.has(cut) && <p className="ficha-comp">{rkReg.get(cut)} de {rkReg.size} en su región</p>}
          </div>
        )}
      </dl>

      {v.poblacion < POBLACION_PEQUENA && (
        <p className="aviso">
          Tiene unos {fmt.entero(v.poblacion)} habitantes. Con tan poca población, unos pocos casos mueven mucho la tasa.
        </p>
      )}
      {sinPoligono && <p className="aviso">Esta comuna no tiene límite en el mapa de la BCN, por eso no aparece dibujada.</p>}

      <section className="ficha-bloque">
        <h3>Casos por mes</h3>
        <p className="ficha-nota">El período elegido va sombreado.</p>
        {notasDe(estado.delito, catalogo).map((n) => <p key={n.delito} className="ficha-nota ficha-nota-serie">{n.texto}</p>)}
        <Descargable titulo={`Casos por mes de ${delito.toLowerCase()} en ${nombre}`} subtitulo={`Sombreado: ${fmt.periodo(estado.desde, estado.hasta)}`} fuente={FUENTE_CEAD} tema={tema}>
        <Lineas
          series={[{ id: "c", nombre: "Casos", valores: series.mensual, color: SERIES[tema][0] }]}
          desde={desde} banda={[i0, i1]} etiqueta={etiquetaMes}
          anio={(i) => mesDeIdx(cubo, i)[0]} esEnero={(i) => mesDeIdx(cubo, i)[1] === 1}
          formato={fmt.entero} titulo={`Casos por mes de ${delito} en ${nombre}`}
        />
        </Descargable>
      </section>

      <section className="ficha-bloque">
        <h3>Tasa de los últimos 12 meses</h3>
        <p className="ficha-nota">Casos de cada 12 meses por 100.000 habitantes, comparada con {esComuna ? "la región y " : ""}el país.</p>
        <Descargable titulo={`Tasa de ${delito.toLowerCase()} de los últimos 12 meses: ${nombre}${esComuna ? `, ${regionNombre ?? "su región"}` : ""} y el país`}
          subtitulo="Casos de cada 12 meses por 100.000 habitantes" fuente={FUENTE_CEAD} tema={tema}>
        <Lineas
          series={lineasTasa} desde={Math.max(11, desde)} leyenda etiqueta={etiquetaMes}
          anio={(i) => mesDeIdx(cubo, i)[0]} esEnero={(i) => mesDeIdx(cubo, i)[1] === 1}
          formato={fmt.tasa} titulo={`Tasa móvil de 12 meses de ${delito} en ${nombre}, su región y el país`}
        />
        </Descargable>
      </section>

      {partes.length > 1 && (
        <section className="ficha-bloque">
          <h3>Por tipo de delito</h3>
          <p className="ficha-nota">
            Casos en el período{partes.some((x) => x.actual) ? "; en negrita, el delito elegido entre los de su grupo" : ""}.
          </p>
          <Descargable titulo={`${delito}: casos por tipo de delito en ${nombre}`} subtitulo={fmt.periodo(estado.desde, estado.hasta)} fuente={FUENTE_CEAD} tema={tema}>
          <Barras
            titulo={`Casos por tipo de delito en ${nombre}`}
            items={partes.map((x) => ({
              clave: x.sel, nombre: x.nombre, valor: x.casos, destacada: x.actual,
              texto: `${fmt.entero(x.casos)} (${totalPartes ? fmt.entero((x.casos / totalPartes) * 100) : 0} %)`,
            }))}
          />
          </Descargable>
        </section>
      )}

      {estado.capa !== "enusc" && percepcion}

      <BloqueSerieEnusc datos={datos} cutReg={cutReg} esComuna={esComuna} regionNombre={regionNombre ?? ""} tema={tema} />

      <BloqueCarabineros datos={datos} cut={cut} cutReg={esComuna ? cutReg : cut} esComuna={esComuna} regionNombre={regionNombre ?? ""} nombre={nombre} tema={tema} />

      <BloqueHomicidios datos={datos} cut={cut} cutReg={cutReg} esComuna={esComuna} nombre={nombre} regionNombre={regionNombre ?? ""} tema={tema} />

      <BloqueIne datos={datos} cutReg={cutReg} esComuna={esComuna} regionNombre={regionNombre ?? ""} tema={tema} />

      <p className="ficha-pob">Población estimada: {fmt.entero(v.poblacion)} (INE, base {datos.meta.poblacion.base}).</p>
    </section>
  );
}

function BloquePercepcion({ datos, estado, cut, cutReg, esComuna }: { datos: Datos; estado: Estado; cut: number; cutReg: number; esComuna: boolean }) {
  const P = datos.percepcion;
  const ids = [...CLAVE_ENUSC];
  if (estado.capa === "enusc" && !ids.includes(estado.indicador)) ids.push(estado.indicador);
  const enMuestra = P.indicadores.some((ind) => ind.anios.some((a) => estimacion(P, ind.id, a, cut)));
  // Fuera de la muestra se muestran los valores de su región, rotulados como tales (nunca se imputa).
  const fuente = enMuestra ? cut : cutReg;

  const vic = (a: number) => valorUsable(estimacion(P, "VH_DC", a, fuente));
  const den = (a: number) => valorUsable(estimacion(P, "DEN_VHDC", a, fuente));
  const ultimo = indicador(P, "VH_DC").anios.at(-1)!;
  const sae = esComuna ? P.sae.valores[String(cut)] : undefined;

  return (
    <section className="ficha-bloque">
      <h3>Percepción y victimización</h3>
      <p className="ficha-nota">
        Encuesta ENUSC del INE: es urbana y tiene margen de error.{" "}
        {!enMuestra && esComuna && "Esta comuna no está en la muestra comunal; se muestran los valores de su región."}
      </p>
      <ul className="enusc">
        {ids.map((id) => {
          const ind = indicador(P, id);
          const a = anioDe(ind, estado.anioEnusc);
          const e = estimacion(P, id, a, fuente);
          const val = valorUsable(e);
          const reg = fuente !== cutReg && cutReg ? valorUsable(estimacion(P, id, a, cutReg)) : null;
          const pais = valorUsable(estimacion(P, id, a, 0));
          const previo = ind.anios.filter((x) => x < a).at(-1);
          const ePrev = previo ? estimacion(P, id, previo, fuente) : undefined;
          const vPrev = valorUsable(ePrev);
          const dif = ind.comparable ? diferencia(e, ePrev) : null;
          return (
            <li key={id}>
              <span className="enusc-nombre">{ind.nombre}</span>
              <span className="enusc-valor">{val === null ? "sin dato" : fmt.porcentaje(val)}</span>
              <span className="enusc-detalle">
                {a}{e && e[3] !== "f" ? `, estimación ${NOMBRE_CALIDAD[e[3]]}` : ""}
                {e && val !== null ? `. Intervalo de 95 %: ${fmt.intervalo(e[1], e[2])}` : ""}
                {ind.propio ? ". Cálculo propio con los microdatos del INE" : ""}
              </span>
              <span className="enusc-detalle">
                {reg !== null && `Región ${fmt.porcentaje(reg)}. `}
                {pais !== null && fuente !== 0 && `País ${fmt.porcentaje(pais)}.`}
              </span>
              {previo && vPrev !== null && (
                <span className="enusc-detalle">
                  {!ind.comparable
                    ? `En ${previo}: ${fmt.porcentaje(vPrev)}, con otra pregunta; no es comparable.`
                    : !dif
                      ? `En ${previo}: ${fmt.porcentaje(vPrev)}.`
                      : dif.significativa
                        ? `En ${previo}: ${fmt.porcentaje(vPrev)}. ${dif.puntos > 0 ? "Subió" : "Bajó"} ${fmt.puntos(Math.abs(dif.puntos))}, un cambio estadísticamente significativo.`
                        : `En ${previo}: ${fmt.porcentaje(vPrev)}. La diferencia no es estadísticamente significativa.`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {vic(ultimo) !== null && den(ultimo) !== null && (
        <p className="enusc-frase">
          En {ultimo}, el {fmt.porcentaje(vic(ultimo)!)} de los hogares {enMuestra || !esComuna ? "" : "de la región "}fue víctima de algún
          delito y, de esos hogares, el {fmt.porcentaje(den(ultimo)!)} lo denunció. Los casos policiales solo cuentan lo denunciado.
        </p>
      )}
      {sae && (
        <p className="ficha-nota">
          {P.sae.nombre}, {P.sae.anio}: {fmt.porcentaje(sae[0])} (intervalo {fmt.intervalo(sae[1], sae[2])}).
          Es un dato experimental del INE.
        </p>
      )}
    </section>
  );
}

function BloqueIne({ datos, cutReg, esComuna, regionNombre, tema }: { datos: Datos; cutReg: number; esComuna: boolean; regionNombre: string; tema: Tema }) {
  const { cubo, catalogo, ine } = datos;
  const anios = ine.anios;
  const series = useMemo(() => {
    const reg = comunasDe(cubo, cutReg);
    const todas = comunasDe(cubo, 0);
    return {
      cead: casosAnuales(cubo, serieMensual(cubo, catalogo, "todos", reg), anios),
      ine: serieIne(ine, cutReg, COMPARABLE_CEAD),
      pob: anios.map((a) => poblacionAnio(cubo, reg, a)),
      pobPais: anios.map((a) => poblacionAnio(cubo, todas, a)),
    };
  }, [cubo, catalogo, ine, cutReg, anios]);

  // Último año con denuncias publicadas para esta región.
  const den = serieIne(ine, cutReg, INDICADORES_INE[0].claves);
  let k = anios.length - 1;
  while (k > 0 && den[k] === null) k--;
  const anio = anios[k];
  const c = series.cead[k], i = series.ine[k];
  const neutro = tema === "oscuro" ? "#a3aab2" : "#59616a";
  const faltanAnios = INDICADORES_INE.some((x) => serieIne(ine, cutReg, x.claves).some((v) => v === null));

  return (
    <section className="ficha-bloque">
      <h3>Denuncias y detenciones según el INE</h3>
      <p className="ficha-nota">
        Estadísticas policiales anuales del INE, publicación {ine.publicacion}.{" "}
        {esComuna && `El INE no las publica por comuna: son las de la ${regionNombre}.`}
      </p>
      <dl className="ficha-kpi">
        {INDICADORES_INE.map((x) => {
          const s = serieIne(ine, cutReg, x.claves);
          const pais = serieIne(ine, 0, x.claves);
          const v = s[k], ant = k > 0 ? s[k - 1] : null;
          const tasa = v !== null ? (v / series.pob[k]) * 1e5 : null;
          const tasaPais = pais[k] !== null ? (pais[k]! / series.pobPais[k]) * 1e5 : null;
          return (
            <div key={x.id}>
              <dt>{x.nombre} en {anio}</dt>
              <dd>{v === null ? "sin dato" : fmt.entero(v)}</dd>
              <p className="ficha-comp">{x.detalle}</p>
              {tasa !== null && (
                <p className="ficha-comp">
                  {fmt.tasa(tasa)} por 100.000 hab.{tasaPais !== null ? `; país ${fmt.tasa(tasaPais)}` : ""}
                </p>
              )}
              {v !== null && ant !== null && ant > 0 && <p className="ficha-comp">{fmt.pct(v / ant - 1)} respecto de {anio - 1}</p>}
            </div>
          );
        })}
      </dl>
      <p className="ficha-nota">Casos policiales del CEAD (todos los delitos) y denuncias más detenciones del INE, por año.</p>
      <Descargable titulo={`Casos del CEAD y denuncias más detenciones del INE, ${regionNombre}`} subtitulo="Todos los delitos, por año"
        fuente={`Fuente: estadísticas policiales del INE (publicación ${ine.publicacion}) y casos policiales del CEAD.`} tema={tema}>
      <Lineas
        series={[
          { id: "cead", nombre: "CEAD", valores: series.cead, color: SERIES[tema][0] },
          { id: "ine", nombre: "INE", valores: series.ine, color: neutro, trazo: "guiones" },
        ]}
        desde={0} porAnio={1} leyenda etiqueta={(j) => String(anios[j])} anio={(j) => anios[j]} esEnero={() => true}
        formato={fmt.entero} formatoEje={fmt.corto}
        titulo={`Casos policiales del CEAD y denuncias más detenciones del INE por año, ${regionNombre}`}
      />
      </Descargable>
      {c !== null && i !== null && (
        <p className="enusc-frase">
          En {anio}, el CEAD registra {fmt.entero(c)} casos y el INE {fmt.entero(i)} denuncias y detenciones
          ({c >= i ? `el CEAD cuenta ${fmt.porcentaje((c / i - 1) * 100)} más` : `el INE cuenta ${fmt.porcentaje((i / c - 1) * 100)} más`}). No calzan exacto porque son fuentes con
          definiciones y fechas de registro distintas.
        </p>
      )}
      {faltanAnios && (
        <p className="ficha-nota">Algunos años no tienen dato: antes de 2019 la PDI informaba Ñuble dentro de Biobío.</p>
      )}
    </section>
  );
}

function BloqueCarabineros({ datos, cut, cutReg, esComuna, regionNombre, nombre, tema }: { datos: Datos; cut: number; nombre: string; cutReg: number; esComuna: boolean; regionNombre: string; tema: Tema }) {
  const C = datos.carabineros;
  const enMuestra = Boolean(C.valores[String(cut)]);
  const vals = C.valores[String(enMuestra ? cut : cutReg)];
  if (!vals) return null;
  const nombreCat = (i: number, escala: string[]) => [...escala, ...C.sin_respuesta][i];
  const texto = (e: Estimacion | null, cat: string) =>
    !e || e[0] === null
      ? `${cat}: sin dato`
      : `${cat}: ${fmt.porcentaje(e[0])}${e[1] !== null ? ` (intervalo de 95 %: ${fmt.intervalo(e[1], e[2])})` : ""}${e[3] === "p" || e[3] === "n" ? `, estimación ${NOMBRE_CALIDAD[e[3]]}` : ""}`;
  const n = C.escala.length;
  const filas = C.aspectos.map((a) => {
    const es = vals[a.id] ?? [];
    const buenos = (es[n - 2]?.[0] ?? 0) + (es[n - 1]?.[0] ?? 0);
    return {
      clave: a.id, nombre: a.nombre,
      partes: es.slice(0, n).map((e) => e?.[0] ?? null),
      atenuadas: es.slice(0, n).map((e) => e?.[3] === "p" || e?.[3] === "n"),
      detalle: (i: number) => texto(es[i] ?? null, nombreCat(i, C.escala)),
      resumen: `${fmt.entero(buenos)} % bueno o muy bueno`,
    };
  });
  const pres = vals["PRESENCIA_CARABINEROS"];
  const v = (i: number) => pres?.[i]?.[0];
  const hayAtenuadas = filas.some((f) => f.atenuadas.some(Boolean));

  return (
    <section className="ficha-bloque">
      <h3>Evaluación de Carabineros</h3>
      <p className="ficha-nota">
        Encuesta ENUSC {C.anio}: cómo evalúan las personas el trabajo de Carabineros en su comuna.{" "}
        {!enMuestra && esComuna && `Esta comuna no está en la muestra comunal; se muestran los valores de la ${regionNombre}.`}
      </p>
      <Descargable titulo={`Evaluación del trabajo de Carabineros en ${enMuestra ? nombre : regionNombre}`}
        subtitulo="Porcentaje de personas por respuesta" fuente={fuenteEnusc(C.anio)} tema={tema}>
      <BarrasDivergentes filas={filas} escala={C.escala} colores={ESCALA_RESPUESTA[tema]}
        titulo={`Evaluación del trabajo de Carabineros por aspecto, ENUSC ${C.anio}`} />
      </Descargable>
      <p className="ficha-nota">
        Lo que falta para 100 % es "no sabe" o "no responde". El total "bueno o muy bueno" suma dos estimaciones y no tiene
        intervalo propio.{hayAtenuadas ? " Los tramos atenuados son estimaciones poco fiables." : ""}
      </p>
      {pres && v(0) != null && v(1) != null && v(2) != null && (
        <p className="enusc-frase">
          En el último año, el {fmt.porcentaje(v(2)!)} cree que la presencia de Carabineros en su barrio aumentó, el{" "}
          {fmt.porcentaje(v(1)!)} que se mantuvo y el {fmt.porcentaje(v(0)!)} que disminuyó.
        </p>
      )}
      <details className="ficha-tabla">
        <summary>Ver la tabla con intervalos</summary>
        <table>
          <thead>
            <tr><th scope="col">Aspecto</th>{[...C.escala, ...C.sin_respuesta].map((c) => <th key={c} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {C.aspectos.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.nombre}</th>
                {(vals[a.id] ?? []).map((e, i) => (
                  <td key={i} title={texto(e, nombreCat(i, C.escala))}>
                    {e?.[0] == null ? "—" : fmt.porcentaje(e[0])}
                    {e && e[1] !== null && <small>{fmt.intervalo(e[1], e[2])}</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

const CUT_NUBLE = 16;
/** Nombre de región que cabe como etiqueta al final de una línea (el gráfico corta sobre 12 caracteres). */
const ABREVIATURAS: Record<string, string> = { Metropolitana: "RM", "Arica y Parinacota": "Arica y P." };
const rotuloRegion = (corto: string | undefined) => (corto ? ABREVIATURAS[corto] ?? corto : "Región");
const CUT_BIOBIO = 8;

function BloqueSerieEnusc({ datos, cutReg, esComuna, regionNombre, tema }: { datos: Datos; cutReg: number; esComuna: boolean; regionNombre: string; tema: Tema }) {
  const S = datos.serieEnusc;
  const [id, setId] = useState(S.indicadores[0].id);
  const ind = S.indicadores.find((x) => x.id === id) ?? S.indicadores[0];
  const reg = S.valores[ind.id]?.[String(cutReg)] ?? [];
  const pais = S.valores[ind.id]?.["0"] ?? [];
  const valor = (e: Estimacion | null | undefined) => (e && e[0] !== null ? e[0] : null);
  const neutro = tema === "oscuro" ? "#a3aab2" : "#59616a";
  const iq = S.anios.indexOf(S.quiebre);
  const ultimo = S.anios.length - 1;
  const conDato = S.anios.map((a, i) => ({ a, e: reg[i] })).filter((x) => valor(x.e) !== null);
  const poco = conDato.filter((x) => x.e![3] !== "f").map((x) => x.a);
  if (!conDato.length) return null;
  const min = conDato.reduce((m, x) => (valor(x.e)! < valor(m.e)! ? x : m));
  const max = conDato.reduce((m, x) => (valor(x.e)! > valor(m.e)! ? x : m));
  const fin = reg[ultimo];
  const corto = rotuloRegion(datos.cubo.regiones.find((r) => r.cut === cutReg)?.corto);

  return (
    <section className="ficha-bloque">
      <h3>Serie de la encuesta desde {S.anios[0]}</h3>
      <p className="ficha-nota">
        ENUSC {S.anios[0]}–{S.anios[ultimo]} en la {regionNombre}{esComuna ? " (el INE no tiene una serie larga por comuna)" : ""}.
        Base interanual del INE: zonas urbanas de las 102 comunas que la encuesta mide desde {S.anios[0]}.
      </p>
      <label className="ficha-campo">
        <span>Indicador</span>
        <select value={ind.id} onChange={(e) => setId(e.target.value)}>
          {S.indicadores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
      </label>
      <Descargable titulo={`${ind.nombre}: ${regionNombre} y el país, ${S.anios[0]}–${S.anios[ultimo]}`}
        subtitulo={`Porcentaje de ${ind.unidad === "hogar" ? "hogares" : "personas"}. Sombreado: desde ${S.quiebre}, nuevo diseño de la encuesta (comparar con antes es referencial).`}
        fuente="Fuente: Encuesta Nacional Urbana de Seguridad Ciudadana (ENUSC), base interanual 2008-2025 del INE; zonas urbanas de 102 comunas." tema={tema}>
        <Lineas
          series={[
            { id: "r", nombre: corto, valores: reg.map(valor), color: SERIES[tema][0] },
            { id: "p", nombre: "País", valores: pais.map(valor), color: neutro, trazo: "guiones" },
          ]}
          desde={0} porAnio={1} leyenda banda={[iq, ultimo]} etiqueta={(j) => String(S.anios[j])} anio={(j) => S.anios[j]} esEnero={() => true}
          formato={fmt.porcentaje} formatoEje={(v) => `${fmt.entero(v)} %`}
          titulo={`${ind.nombre} en la ${regionNombre} y el país, ${S.anios[0]} a ${S.anios[ultimo]}`}
        />
      </Descargable>
      <p className="enusc-frase">
        {valor(fin) !== null && `${corto}, ${S.anios[ultimo]}: ${fmt.porcentaje(valor(fin)!)} (intervalo ${fmt.intervalo(fin![1], fin![2])}). `}
        Desde {conDato[0].a}, su valor más bajo fue {fmt.porcentaje(valor(min.e)!)} en {min.a} y el más alto {fmt.porcentaje(valor(max.e)!)} en {max.a}.
      </p>
      <p className="ficha-nota">
        Desde {S.quiebre} (tramo sombreado) la encuesta usa un nuevo diseño muestral: el INE advierte que comparar con años
        anteriores es solo referencial. En 2014 la muestra no alcanzó para regiones.
        {cutReg === CUT_NUBLE && ` Ñuble tiene datos desde 2018; antes se contaba dentro de Biobío.`}
        {cutReg === CUT_BIOBIO && ` Hasta 2017, Biobío incluye a Ñuble.`}
        {poco.length > 0 && ` Estimaciones poco fiables según el INE: ${poco.join(", ")}.`}
        {" "}Los valores de {S.anios[ultimo]} pueden diferir un poco de los de arriba, que cubren 136 comunas.
      </p>
      <details className="ficha-tabla">
        <summary>Ver la tabla con intervalos</summary>
        <table>
          <thead>
            <tr><th scope="col">Año</th><th scope="col">{esComuna ? "Región" : regionNombre}</th><th scope="col">País</th></tr>
          </thead>
          <tbody>
            {S.anios.map((a, i) => (
              <tr key={a}>
                <th scope="row">{a}</th>
                {[reg[i], pais[i]].map((e, k) => (
                  <td key={k}>
                    {valor(e) === null ? "—" : `${fmt.porcentaje(valor(e)!)}${e![3] !== "f" ? " *" : ""}`}
                    {e && e[1] !== null && <small>{fmt.intervalo(e[1], e[2])}</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {poco.length > 0 && <p className="ficha-nota">* Estimación poco fiable.</p>}
      </details>
    </section>
  );
}

function BloqueHomicidios({ datos, cut, cutReg, esComuna, nombre, regionNombre, tema }: { datos: Datos; cut: number; cutReg: number; esComuna: boolean; nombre: string; regionNombre: string; tema: Tema }) {
  const H = datos.homicidios;
  const { cubo, catalogo } = datos;
  const series = useMemo(() => {
    const idxR = comunasDe(cubo, cutReg), idxP = comunasDe(cubo, 0);
    const tasa = (v: number[], idx: number[]) => H.anios.map((a, i) => (v[i] / poblacionAnio(cubo, idx, a)) * 1e5);
    const cead = casosAnuales(cubo, serieMensual(cubo, catalogo, "g101", idxR), H.anios);
    return { reg: tasa(H.regiones[String(cutReg)], idxR), pais: tasa(H.regiones["0"], idxP), cead };
  }, [H, cubo, catalogo, cutReg]);
  const k = H.anios.length - 1;
  const anio = H.anios[k];
  const vReg = H.regiones[String(cutReg)][k];
  const neutro = tema === "oscuro" ? "#a3aab2" : "#59616a";
  const corto = rotuloRegion(cubo.regiones.find((r) => r.cut === cutReg)?.corto);
  // Comuna: víctimas del año del informe comunal (0 si no aparece en la lista).
  const ac = H.anio_comunal;
  const vCom = esComuna ? H.comunas[String(cut)] ?? 0 : null;
  const pobCom = esComuna ? poblacionAnio(cubo, comunasDe(cubo, cut), ac) : 0;
  const tCom = vCom !== null ? (vCom / pobCom) * 1e5 : null;
  const cead = series.cead[k];

  return (
    <section className="ficha-bloque">
      <h3>Víctimas de homicidio</h3>
      <p className="ficha-nota">
        Cifra oficial de víctimas de homicidio consumado (informe del Centro para la Prevención de Homicidios, validado por el
        Ministerio Público). Cuenta personas fallecidas, no casos policiales.
      </p>
      <dl className="ficha-kpi">
        {vCom !== null && (
          <div>
            <dt>{nombre} en {ac}</dt>
            <dd>{fmt.entero(vCom)} {vCom === 1 ? "víctima" : "víctimas"}</dd>
            <p className="ficha-comp">{fmt.tasa(tCom!)} por 100.000 hab.</p>
            {vCom < 10 && vCom > 0 && <p className="ficha-comp">Con tan pocos casos, la tasa cambia mucho de un año a otro.</p>}
          </div>
        )}
        <div>
          <dt>{esComuna ? regionNombre : nombre} en {anio}</dt>
          <dd>{fmt.entero(vReg)} víctimas</dd>
          <p className="ficha-comp">{fmt.tasa(series.reg[k])} por 100.000 hab.; país {fmt.tasa(series.pais[k])}</p>
          {k > 0 && <p className="ficha-comp">{fmt.entero(H.regiones[String(cutReg)][k - 1])} en {anio - 1}</p>}
        </div>
      </dl>
      <Descargable titulo={`Tasa de víctimas de homicidio consumado: ${esComuna ? regionNombre : nombre} y el país, ${H.anios[0]}–${anio}`}
        subtitulo="Víctimas por cada 100.000 habitantes"
        fuente={`Fuente: Informe Nacional de Víctimas de Homicidios Consumados ${anio} (Centro para la Prevención de Homicidios y Delitos Violentos, Observatorio de Homicidios; validado por el Ministerio Público). Población: INE.`} tema={tema}>
        <Lineas
          series={[
            { id: "r", nombre: corto, valores: series.reg, color: SERIES[tema][0] },
            { id: "p", nombre: "País", valores: series.pais, color: neutro, trazo: "guiones" },
          ]}
          desde={0} porAnio={1} leyenda etiqueta={(j) => String(H.anios[j])} anio={(j) => H.anios[j]} esEnero={() => true}
          formato={fmt.tasa}
          titulo={`Tasa de víctimas de homicidio consumado por 100.000 habitantes en la ${regionNombre || nombre} y el país, ${H.anios[0]} a ${anio}`}
        />
      </Descargable>
      {cead !== null && (
        <p className="enusc-frase">
          En {anio}, el CEAD registra {fmt.entero(cead)} casos policiales de homicidio y femicidio en {esComuna ? `la ${regionNombre}` : nombre};
          el informe oficial cuenta {fmt.entero(vReg)} víctimas. No calzan porque un caso puede tener varias víctimas o cambiar de
          calificación durante la investigación.
        </p>
      )}
      {esComuna && <p className="ficha-nota">Por comuna solo hay cifras de {ac}; la serie es regional.</p>}
    </section>
  );
}
