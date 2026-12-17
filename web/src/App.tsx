import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { autoria, LICENCIA, MARCA, MARCA_URL, SITIO, WHATSAPP } from "./credito";
import { cargarDatos, type Datos, type EntradaBusqueda } from "./data";
import { calcular, escala as crearEscala, nombreDelito, POBLACION_PEQUENA, valorMetrica, type Mes } from "./calc";
import { DIVERGENTE, MAPA, SECUENCIAL, SECUENCIAL_PERCEPCION, type Tema } from "./colores";
import { escribirUrl, leerUrl, MAX_COMPARAR, type Estado, type Vista } from "./url";
import * as fmt from "./formato";
import { descargarCsv, type Celda, type Exportador } from "./csv";
import { anioDe, estimacion, indicador, NOMBRE_CALIDAD, valorUsable } from "./percepcion";
import Mapa, { type Enfoque } from "./components/Mapa";
import LimiteMapa from "./components/LimiteMapa";
import TablaMapa from "./components/TablaMapa";
import { hayWebGL } from "./webgl";
import Buscador from "./components/Buscador";
import Filtros from "./components/Filtros";
import Leyenda, { coloresPorClase, entradasLeyenda, type Extra } from "./components/Leyenda";
import { capturarNodo, descargarImagen, nombreArchivo, type EntradaLeyenda } from "./imagen";
import Franja from "./components/Franja";
import Ficha from "./components/Ficha";
import Ranking from "./components/Ranking";
import Comparador from "./components/Comparador";
import PercepcionVsCasos from "./components/PercepcionVsCasos";
import Acerca from "./components/Acerca";
import Compartir from "./components/Compartir";
import { FUENTE_CEAD, fuenteEnusc } from "./components/Descargable";
import { crearHistoria } from "./historia";

const REGION_INICIAL = 13; // Metropolitana

const PESTANAS: [Vista, string][] = [
  ["mapa", "Mapa"],
  ["ranking", "Ranking"],
  ["comparar", "Comparar"],
  ["percepcion", "Percepción vs. casos"],
  ["acerca", "Acerca de los datos"],
];

function temaInicial(): Tema {
  const t = document.documentElement.dataset.theme;
  if (t === "dark") return "oscuro";
  if (t === "light") return "claro";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

export default function App() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    cargarDatos().then(setDatos).catch((e: Error) => setError(e.message));
  }, []);

  if (error)
    return (
      <main className="estado">
        <h1>No se pudieron cargar los datos</h1>
        <p>{error}. Recargue la página; si sigue fallando, los archivos de datos no están publicados.</p>
      </main>
    );
  if (!datos)
    return (
      <main className="estado" aria-busy="true">
        <p>Cargando casos policiales de las 346 comunas…</p>
      </main>
    );
  return <Tablero datos={datos} />;
}

function Tablero({ datos }: { datos: Datos }) {
  const { cubo, catalogo, percepcion: P } = datos;
  const fin = cubo.fin as Mes;
  const base: Estado = useMemo(() => {
    const t = fin[0] * 12 + fin[1] - 1 - 11;
    const pcos = indicador(P, "PCOS");
    return {
      vista: "mapa", desde: [Math.floor(t / 12), (t % 12) + 1], hasta: fin, delito: "robos", metrica: "tasa", nivel: "comuna",
      territorio: null, capa: "cead", indicador: pcos.id, anioEnusc: pcos.anios[pcos.anios.length - 1], comparar: [],
    };
  }, [fin, P]);

  const [estado, setEstado] = useState<Estado>(() => leerUrl(location.hash, base));
  const [enfoque, setEnfoque] = useState<Enfoque | null>(() =>
    // El mapa abre en la Región Metropolitana, salvo que el enlace traiga un territorio o la vista por regiones.
    estado.territorio ? { cut: estado.territorio, n: 0 } : estado.nivel === "comuna" ? { cut: REGION_INICIAL, n: 0 } : null);
  const [tema, setTema] = useState<Tema>(temaInicial);
  const exportar = useRef<Exportador | null>(null);
  const capturaMapa = useRef<(() => Promise<HTMLCanvasElement>) | null>(null);
  const [generando, setGenerando] = useState(false);
  // Por qué no hay mapa (null: lo hay). Se revisa antes de crearlo; si falla después, avisa LimiteMapa.
  const [sinMapa, setSinMapa] = useState<"webgl" | "error" | null>(() => (hayWebGL() ? null : "webgl"));

  // Estado ↔ URL (compartible). replaceState para no llenar el historial con cada filtro.
  useEffect(() => {
    history.replaceState(null, "", escribirUrl(estado));
  }, [estado]);
  useEffect(() => {
    const f = () => setEstado(leerUrl(location.hash, base));
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, [base]);

  useEffect(() => {
    const v = tema === "oscuro" ? "dark" : "light";
    document.documentElement.dataset.theme = v;
    try {
      localStorage.setItem("tema", v);
    } catch {
      /* sin almacenamiento (modo privado): el tema dura solo esta visita */
    }
  }, [tema]);

  const r = useMemo(() => calcular(cubo, catalogo, estado), [cubo, catalogo, estado.desde, estado.hasta, estado.delito]);
  const valores = useMemo(() => new Map([...r.comunas, ...r.regiones].map((v) => [v.cut, v])), [r]);
  const nombres = useMemo(() => {
    const m = new Map<number, { nombre: string; region?: string }>();
    for (const e of datos.busqueda) m.set(e.cut, { nombre: e.nombre, region: e.region });
    return m;
  }, [datos.busqueda]);

  // ---- Capa del mapa: casos policiales (CEAD) o percepción (ENUSC)
  const enusc = estado.capa === "enusc";
  const ind = indicador(P, estado.indicador);
  const anioE = anioDe(ind, estado.anioEnusc);
  const est = useCallback((cut: number) => estimacion(P, ind.id, anioE, cut), [P, ind.id, anioE]);
  const cutsNivel = useMemo(() => (estado.nivel === "comuna" ? cubo.comunas : cubo.regiones.map((x) => x.cut)), [estado.nivel, cubo]);
  const lista = estado.nivel === "comuna" ? r.comunas : r.regiones;
  const esc = useMemo(
    () => (enusc
      ? crearEscala(cutsNivel.map((c) => valorUsable(est(c))), "tasa")
      : crearEscala(lista.map((v) => valorMetrica(v, estado.metrica)), estado.metrica)),
    [enusc, cutsNivel, est, lista, estado.metrica],
  );
  const rampa = enusc ? SECUENCIAL_PERCEPCION[tema] : (esc.tipo === "divergente" ? DIVERGENTE : SECUENCIAL)[tema];
  const coloresClase = useMemo(() => coloresPorClase(esc, rampa), [esc, rampa]);
  const claseDe = useCallback((cut: number) => {
    if (enusc) return esc.clase(valorUsable(est(cut)));
    const v = valores.get(cut);
    return v ? esc.clase(valorMetrica(v, estado.metrica)) : null;
  }, [enusc, est, valores, esc, estado.metrica]);
  const atenuado = useCallback((cut: number) => {
    if (!enusc) return false;
    const e = est(cut);
    return !!e && (e[3] === "p" || e[3] === "n");
  }, [enusc, est]);

  // Poca población: la tasa y la variación se mueven mucho con pocos casos. Se marca con rayado (solo casos policiales).
  const marcaPequenas = !enusc && estado.nivel === "comuna" && estado.metrica !== "casos";
  const rayado = useCallback((cut: number) => {
    if (!marcaPequenas) return false;
    const v = valores.get(cut);
    return !!v && v.poblacion < POBLACION_PEQUENA;
  }, [marcaPequenas, valores]);

  const cambiar = (c: Partial<Estado>) => {
    // Por regiones no sirve quedarse encuadrado en una sola: se muestra el país.
    if (c.nivel === "region" && estado.nivel !== "region") setEnfoque((f) => ({ cut: 0, n: (f?.n ?? 0) + 1 }));
    aplicar(c);
  };
  const aplicar = (c: Partial<Estado>) => setEstado((e) => {
    const n = { ...e, ...c };
    // Si cambia el nivel, una selección del otro nivel deja de tener sentido en el mapa.
    if (c.nivel && c.nivel !== e.nivel && e.territorio !== null) {
      const esRegion = e.territorio < 100;
      if ((c.nivel === "comuna") === esRegion) n.territorio = null;
    }
    return n;
  });
  const seleccionar = (cut: number | null, enfocar = false) => {
    setEstado((e) => ({ ...e, territorio: cut }));
    if (enfocar && cut !== null) setEnfoque((f) => ({ cut, n: (f?.n ?? 0) + 1 }));
  };
  // Con teclado, el foco vuelve al buscador (el botón que lo tenía desaparece con la ficha).
  const cerrarFicha = (conTeclado: boolean) => {
    seleccionar(null);
    if (conTeclado) document.querySelector<HTMLInputElement>(".buscador input")?.focus();
  };
  // Escape también cierra la ficha cuando el foco está en el mapa o en ninguna parte.
  useEffect(() => {
    if (estado.territorio === null) return;
    const alTeclado = (ev: KeyboardEvent) => {
      const a = document.activeElement;
      if (ev.key === "Escape" && (!a || a === document.body || a.closest(".zona-mapa"))) setEstado((e) => ({ ...e, territorio: null }));
    };
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
  }, [estado.territorio]);
  const verEnMapa = (cut: number) => {
    setEstado((e) => ({ ...e, vista: "mapa", territorio: cut, nivel: cut < 100 ? "region" : e.nivel === "region" ? "comuna" : e.nivel }));
    setEnfoque((f) => ({ cut, n: (f?.n ?? 0) + 1 }));
  };
  const alternarComparar = (cut: number) => setEstado((e) => ({
    ...e,
    comparar: e.comparar.includes(cut) ? e.comparar.filter((x) => x !== cut) : [...e.comparar, cut].slice(0, MAX_COMPARAR),
  }));
  const elegirBusqueda = (e: EntradaBusqueda) => {
    // Buscar desde otra vista lleva al mapa. Una región en vista comunal se muestra igual (resaltada y con su ficha).
    if (estado.vista !== "mapa") verEnMapa(e.cut);
    else seleccionar(e.cut, true);
  };

  const delitoNombre = nombreDelito(estado.delito, catalogo);
  const periodoTxt = fmt.periodo(estado.desde, estado.hasta);
  const t = MAPA[tema];

  // ---- Leyenda, franja y tooltip según la capa
  let leyenda;
  let leyendaImagen: { titulo: string; entradas: EntradaLeyenda[] };
  let fuenteMapa: string;
  let valorFranja: (cut: number) => number | null;
  let formatoFranja: (v: number | null) => string;
  if (enusc) {
    const enMuestra = cutsNivel.filter((c) => valorUsable(est(c)) !== null).length;
    const extras: Extra[] = [];
    if (cutsNivel.some((c) => atenuado(c))) extras.push({ color: coloresClase[Math.floor(coloresClase.length / 2)], texto: "estimación poco o no fiable", atenuado: true });
    if (enMuestra < cutsNivel.length) extras.push({ color: t.sinDato, texto: "sin datos de encuesta" });
    leyenda = (
      <Leyenda escala={esc} coloresClase={coloresClase} formato={(v) => fmt.porcentaje(v)} extras={extras}
        titulo={`${ind.nombre}, ${anioE}`} subtitulo={ind.unidad === "hogar" ? "Porcentaje de hogares" : "Porcentaje de personas"}
        nota={`Encuesta ENUSC del INE, solo zonas urbanas.${estado.nivel === "comuna" ? ` ${enMuestra} comunas en la muestra.` : ""}`} />
    );
    leyendaImagen = { titulo: `${ind.unidad === "hogar" ? "% de hogares" : "% de personas"}`, entradas: entradasLeyenda(esc, coloresClase, (v) => fmt.porcentaje(v), extras) };
    fuenteMapa = `Fuente: Encuesta Nacional Urbana de Seguridad Ciudadana (ENUSC) ${anioE}, INE; solo zonas urbanas. Límites: BCN.`;
    valorFranja = (cut) => valorUsable(est(cut));
    formatoFranja = (v) => (v === null ? "sin dato" : fmt.porcentaje(v));
  } else {
    const haySinDato = lista.some((v) => valorMetrica(v, estado.metrica) === null);
    const formatoLeyenda = (v: number) => (estado.metrica === "variacion" ? fmt.pctEntero(v) : fmt.valor(estado.metrica, v));
    const extras: Extra[] = [
      ...(marcaPequenas ? [{ color: coloresClase[Math.floor(coloresClase.length / 2)], texto: `menos de ${fmt.entero(POBLACION_PEQUENA)} habitantes`, rayado: true }] : []),
      ...(haySinDato ? [{ color: t.sinDato, texto: estado.metrica === "variacion" ? "sin casos el año anterior" : "sin datos" }] : []),
    ];
    leyenda = (
      <Leyenda escala={esc} coloresClase={coloresClase} formato={formatoLeyenda}
        titulo={`${delitoNombre}, ${periodoTxt}`} subtitulo={fmt.NOMBRE_METRICA[estado.metrica]} extras={extras} />
    );
    leyendaImagen = { titulo: fmt.NOMBRE_METRICA[estado.metrica], entradas: entradasLeyenda(esc, coloresClase, formatoLeyenda, extras) };
    fuenteMapa = `Fuente: casos policiales del CEAD (Subsecretaría de Prevención del Delito); población proyectada por el INE. Límites: BCN.`;
    valorFranja = (cut) => { const v = valores.get(cut); return v ? valorMetrica(v, estado.metrica) : null; };
    formatoFranja = (v) => fmt.valor(estado.metrica, v);
  }

  const tip = (cut: number) => {
    const n = nombres.get(cut);
    if (!n) return null;
    const cab = <><strong>{n.nombre}</strong>{n.region && <span className="tip-region">{n.region}</span>}</>;
    if (enusc) {
      const e = est(cut);
      const v = valorUsable(e);
      if (!e || v === null) return <>{cab}<span className="tip-nota">Sin datos de encuesta: no está en la muestra de {anioE}.</span></>;
      return (
        <>
          {cab}
          <dl>
            <dt>{anioE}</dt><dd>{fmt.porcentaje(v)}</dd>
            <dt>Intervalo</dt><dd>{fmt.intervalo(e[1], e[2])}</dd>
          </dl>
          {e[3] !== "f" && <span className="tip-nota">Estimación {NOMBRE_CALIDAD[e[3]]} según el INE.</span>}
        </>
      );
    }
    const v = valores.get(cut);
    if (!v) return null;
    return (
      <>
        {cab}
        <dl>
          <dt>Casos</dt><dd>{fmt.entero(v.casos)}</dd>
          <dt>Tasa</dt><dd>{fmt.tasa(v.tasa)}</dd>
          <dt>Variación</dt><dd>{fmt.pct(v.variacion)}</dd>
        </dl>
        {v.poblacion < POBLACION_PEQUENA && estado.metrica !== "casos" && (
          <span className="tip-nota">
            Menos de {fmt.entero(POBLACION_PEQUENA)} habitantes: la {estado.metrica === "tasa" ? "tasa" : "variación"} cambia mucho con pocos casos.
          </span>
        )}
      </>
    );
  };

  // ---- Sin mapa: los mismos valores en una tabla
  const tablaMapa = () => (
    <TablaMapa
      motivo={sinMapa!}
      titulo={enusc ? `${ind.nombre}, ${anioE}` : `${delitoNombre}, ${periodoTxt}`}
      nota={enusc ? `Porcentaje de ${ind.unidad === "hogar" ? "hogares" : "personas"}. Encuesta ENUSC del INE, solo zonas urbanas.`
        : "Tasa por 100.000 habitantes; variación respecto del mismo período del año anterior."}
      nivel={estado.nivel}
      regiones={cubo.regiones}
      comunas={cubo.comunas}
      regionDeComuna={cubo.region_de_comuna}
      nombre={(cut) => nombres.get(cut)?.nombre ?? String(cut)}
      columnas={enusc ? ["Porcentaje", "Intervalo", "Calidad"] : ["Casos", "Tasa", "Variación"]}
      celdas={(cut) => {
        if (enusc) {
          const e = est(cut);
          const v = valorUsable(e);
          return !e || v === null ? ["sin datos", "", ""] : [fmt.porcentaje(v), fmt.intervalo(e[1], e[2]), NOMBRE_CALIDAD[e[3]]];
        }
        const v = valores.get(cut);
        return v ? [fmt.entero(v.casos), fmt.tasa(v.tasa), fmt.pct(v.variacion)] : ["sin datos", "", ""];
      }}
      marca={(cut) => (rayado(cut) ? `menos de ${fmt.entero(POBLACION_PEQUENA)} habitantes` : null)}
      seleccion={sel}
      enfoque={enfoque}
      visible={estado.vista === "mapa"}
      onSeleccionar={(cut) => seleccionar(cut)}
    />
  );

  // ---- Descarga: en el mapa, la tabla de territorios del nivel visible; en las otras vistas, lo que registra cada una.
  const descargar = () => {
    let x: ReturnType<Exportador> | null = null;
    if (estado.vista === "mapa") {
      const esComuna = estado.nivel === "comuna";
      const reg = (cut: number) => nombres.get(cut)?.region ?? "";
      const filasCead: Celda[][] = lista.map((v) => [v.cut, nombres.get(v.cut)?.nombre ?? "", ...(esComuna ? [reg(v.cut)] : []), v.casos,
        Math.round(v.tasa * 10) / 10, v.variacion === null ? null : Math.round(v.variacion * 1000) / 10, Math.round(v.poblacion)]);
      const filasEnusc: Celda[][] = cutsNivel.map((c) => { const e = est(c); return [c, nombres.get(c)?.nombre ?? "", ...(esComuna ? [reg(c)] : []),
        e?.[0] ?? null, e?.[1] ?? null, e?.[2] ?? null, e ? NOMBRE_CALIDAD[e[3]] : "fuera de la muestra"]; });
      x = enusc
        ? { nombre: `enusc-${ind.id}-${anioE}-${estado.nivel}`, filas: filasEnusc,
            encabezados: ["CUT", esComuna ? "Comuna" : "Región", ...(esComuna ? ["Región"] : []), `${ind.nombre} (%)`, "IC 95 % inferior", "IC 95 % superior", "Calidad INE"] }
        : { nombre: `casos-${estado.delito}-${periodoTxt}-${estado.nivel}`, filas: filasCead,
            encabezados: ["CUT", esComuna ? "Comuna" : "Región", ...(esComuna ? ["Región"] : []), "Casos", "Tasa por 100.000 hab.", "Variación anual (%)", "Población"] };
    } else x = exportar.current?.() ?? null;
    if (x) descargarCsv(nombreArchivo(x.nombre), x.encabezados, x.filas);
  };

  // ---- Imagen del mapa con título, leyenda, fuente y crédito.
  const descargarMapa = async () => {
    if (!capturaMapa.current || generando) return;
    setGenerando(true);
    try {
      const nivelTxt = estado.nivel === "comuna" ? "por comuna" : "por región";
      await descargarImagen(await capturaMapa.current(), enusc
        ? { titulo: `${ind.nombre}, ${nivelTxt}`, subtitulo: `Encuesta ENUSC ${anioE}`, fuente: fuenteMapa, tema,
            archivo: nombreArchivo(`mapa-enusc-${ind.id}-${anioE}-${estado.nivel}`), leyenda: leyendaImagen }
        : { titulo: `${delitoNombre}: ${fmt.NOMBRE_METRICA[estado.metrica].toLowerCase()} ${nivelTxt}`, subtitulo: periodoTxt, fuente: fuenteMapa, tema,
            archivo: nombreArchivo(`mapa-${estado.delito}-${estado.metrica}-${periodoTxt}-${estado.nivel}`), leyenda: leyendaImagen });
    } finally {
      setGenerando(false);
    }
  };

  const sel = estado.territorio;
  const ficha = estado.vista === "mapa" && sel !== null && valores.has(sel) ? (
    <Ficha datos={datos} estado={estado} r={r} cut={sel} nombre={nombres.get(sel)?.nombre ?? String(sel)} tema={tema}
      enComparador={estado.comparar.includes(sel)} comparadorLleno={estado.comparar.length >= MAX_COMPARAR}
      onComparar={() => alternarComparar(sel)} onCerrar={cerrarFicha} />
  ) : null;

  const lugar = sel !== null ? nombres.get(sel)?.nombre : undefined;
  const textoCompartir = estado.vista === "acerca" ? "Delitos en Chile por comuna"
    : estado.vista === "comparar" && estado.comparar.length > 0
      ? `${delitoNombre} en ${estado.comparar.map((c) => nombres.get(c)?.nombre ?? c).join(", ")}, ${periodoTxt}`
      : estado.vista === "percepcion" ? "Percepción de inseguridad y casos policiales por comuna en Chile"
        : estado.vista === "mapa" && enusc ? `${ind.nombre}${lugar ? ` en ${lugar}` : ", por comuna"}, ENUSC ${anioE}`
          : `${delitoNombre} en ${estado.vista === "mapa" && lugar ? lugar : "Chile"}, ${periodoTxt}`;

  // Historia de Instagram: el mapa, o el gráfico de la vista. El ranking y "Acerca" no tienen una imagen que mostrar.
  const conHistoria = (estado.vista === "mapa" && !sinMapa) || estado.vista === "percepcion" || (estado.vista === "comparar" && estado.comparar.length > 0);
  const historia = async () => {
    if (estado.vista !== "mapa") {
      const nodo = document.querySelector<HTMLElement>(".cuerpo-vista .descargable > div");
      if (!nodo) throw new Error("La vista no tiene gráfico");
      const comparar = estado.vista === "comparar";
      return crearHistoria({
        titulo: comparar ? `${delitoNombre}: ${estado.comparar.map((c) => nombres.get(c)?.nombre ?? c).join(", ")}` : `${ind.nombre} y tasa de ${delitoNombre.toLowerCase()}`,
        subtitulo: comparar ? "Tasa de los últimos 12 meses por 100.000 habitantes" : `Por comuna. Encuesta ${anioE}; casos ${periodoTxt}`,
        fuente: comparar ? FUENTE_CEAD : `${FUENTE_CEAD} ${fuenteEnusc(anioE).replace(/^Fuente: e/i, "E")}`,
        tema, archivo: nombreArchivo(`historia-${textoCompartir}`), esMapa: false, grafico: await capturarNodo(nodo, tema, 480),
      });
    }
    if (!capturaMapa.current) throw new Error("El mapa no está listo");
    const nivelTxt = estado.nivel === "comuna" ? "por comuna" : "por región";
    const v = sel !== null ? valores.get(sel) : undefined;
    const e = sel !== null && enusc ? est(sel) : undefined;
    const pct = valorUsable(e);
    const chica = !!v && v.poblacion < POBLACION_PEQUENA; // con poca población la tasa engaña: se muestran los casos
    const destacado = enusc
      ? e && pct !== null ? { valor: fmt.porcentaje(pct), detalle: [`intervalo: ${fmt.intervalo(e[1], e[2])}`, ...(e[3] !== "f" ? [`estimación ${NOMBRE_CALIDAD[e[3]]}`] : [])] } : undefined
      : v ? { valor: chica ? fmt.entero(v.casos) : fmt.tasa(v.tasa),
          detalle: [chica ? "casos" : "casos por 100.000 habitantes", ...(v.variacion !== null && !chica ? [`${fmt.pct(v.variacion)} en un año`] : [])] } : undefined;
    return crearHistoria({
      titulo: enusc ? `${ind.nombre}${lugar ? `: ${lugar}` : ""}` : `${delitoNombre} ${lugar ? `en ${lugar}` : nivelTxt}`,
      subtitulo: enusc ? `Encuesta ENUSC ${anioE}` : periodoTxt,
      destacado, fuente: fuenteMapa, tema, archivo: nombreArchivo(`historia-${textoCompartir}`),
      esMapa: true, grafico: await capturaMapa.current(), leyenda: leyendaImagen,
    });
  };

  return (
    <div className="app">
      <header className="cabecera">
        <a className="marca" href={MARCA_URL} target="_blank" rel="noopener" aria-label={`${MARCA} (abre su sitio)`}>
          <img src={`${import.meta.env.BASE_URL}proton-96.png`} alt="" width={32} height={32} />
        </a>
        <h1>Delitos en Chile</h1>
        <Buscador entradas={datos.busqueda} onElegir={elegirBusqueda} />
        <nav className="pestanas" aria-label="Vistas">
          {PESTANAS.map(([v, n]) => (
            <button key={v} type="button" aria-current={estado.vista === v ? "page" : undefined}
              onClick={() => { exportar.current = null; cambiar({ vista: v }); }}>
              {n}{v === "comparar" && estado.comparar.length > 0 ? ` (${estado.comparar.length})` : ""}
            </button>
          ))}
        </nav>
        {estado.vista !== "acerca" && !(estado.vista === "comparar" && estado.comparar.length === 0) && (
          <button type="button" className="tema descargar" onClick={descargar} title="Descarga como CSV los datos de la vista actual">
            Descargar CSV
          </button>
        )}
        <Compartir texto={textoCompartir} url={() => `${SITIO}/${escribirUrl(estado)}`}
          historia={conHistoria ? historia : undefined} />
        <button type="button" className="tema" onClick={() => setTema(tema === "oscuro" ? "claro" : "oscuro")}
          aria-label={tema === "oscuro" ? "Usar modo claro" : "Usar modo oscuro"}>
          {tema === "oscuro" ? "Modo claro" : "Modo oscuro"}
        </button>
      </header>

      {estado.vista !== "acerca" ? (
        <Filtros catalogo={catalogo} indicadores={P.indicadores} inicio={cubo.inicio as Mes} fin={fin} estado={estado}
          onCambio={cambiar} />
      ) : <div />}

      {/* El mapa queda montado al cambiar de vista para no recrearlo; solo se oculta. */}
      <main className="cuerpo" hidden={estado.vista !== "mapa"}>
        <Franja
          regiones={cubo.regiones}
          valor={valorFranja}
          formato={formatoFranja}
          divergente={!enusc && estado.metrica === "variacion"}
          color={enusc ? SECUENCIAL_PERCEPCION[tema][4] : undefined}
          seleccion={sel}
          onRegion={(cut) => seleccionar(cut, true)}
          onLugar={(cut) => (cut === 0 ? (seleccionar(null), setEnfoque((f) => ({ cut: 0, n: (f?.n ?? 0) + 1 }))) : seleccionar(cut, true))}
        />
        <div className="zona-mapa">
          {sinMapa ? tablaMapa() : (
            <>
              <LimiteMapa onFalla={() => setSinMapa("error")}>
                <Mapa
                  datos={datos}
                  nivel={estado.nivel}
                  tema={tema}
                  colores={coloresClase}
                  clase={claseDe}
                  atenuado={atenuado}
                  rayado={rayado}
                  capturar={capturaMapa}
                  tip={tip}
                  seleccion={sel}
                  enfoque={enfoque}
                  onSeleccionar={(cut) => seleccionar(cut)}
                />
              </LimiteMapa>
              {leyenda}
              <button type="button" className="boton-mapa-imagen" onClick={descargarMapa} disabled={generando}
                title="Descarga el mapa como imagen PNG, con leyenda, fuente y crédito">
                {generando ? "Generando…" : "Descargar imagen"}
              </button>
            </>
          )}
        </div>
        {ficha && <aside className="panel">{ficha}</aside>}
        <p className="visualmente-oculto" role="status">{ficha ? `Ficha de ${nombres.get(sel!)?.nombre ?? sel} abierta` : ""}</p>
      </main>

      {estado.vista === "ranking" && (
        <main className="cuerpo-vista">
          <Ranking datos={datos} estado={estado} r={r} nombres={nombres} onVer={verEnMapa} onComparar={alternarComparar}
            exportar={exportar} periodo={periodoTxt} />
        </main>
      )}
      {estado.vista === "comparar" && (
        <main className="cuerpo-vista">
          <Comparador datos={datos} estado={estado} r={r} nombres={nombres} tema={tema} exportar={exportar}
            onCambiar={(cuts) => cambiar({ comparar: cuts })} onVer={verEnMapa} />
        </main>
      )}
      {estado.vista === "percepcion" && (
        <main className="cuerpo-vista">
          <PercepcionVsCasos datos={datos} estado={estado} r={r} nombres={nombres} tema={tema} exportar={exportar}
            onCambio={cambiar} onVer={verEnMapa} />
        </main>
      )}
      {estado.vista === "acerca" && (
        <main className="cuerpo-vista">
          <Acerca datos={datos} />
        </main>
      )}

      <footer className="pie">
        <p>
          Casos policiales del CEAD hasta {fmt.MESES[fin[1] - 1]} de {fin[0]} (denuncias y detenciones en flagrancia; no incluyen lo
          que no se denuncia). Percepción: ENUSC del INE (urbana). Población: INE.{" "}
          <button type="button" className="enlace" onClick={() => cambiar({ vista: "acerca" })}>Acerca de los datos</button>
        </p>
        <p className="pie-credito">
          Desarrollado por {autoria()}. Contenido bajo licencia{" "}
          <a href={LICENCIA.url} target="_blank" rel="license noopener">{LICENCIA.nombre}</a>: se puede reutilizar citando la fuente.{" "}
          <button type="button" className="enlace"
            onClick={() => { cambiar({ vista: "acerca" }); setTimeout(() => document.getElementById("como-citar")?.scrollIntoView(), 0); }}>
            Cómo citar
          </button>
          . ¿Necesitas un panel o un análisis como este?{" "}
          <a href={WHATSAPP.url} target="_blank" rel="noopener">Escríbeme por WhatsApp</a>
        </p>
      </footer>
    </div>
  );
}
