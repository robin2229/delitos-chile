// Carga de los datos estáticos generados por etl/web.py (web/public/data/).
import { feature } from "topojson-client";
import { decodificarCasos } from "./cubo";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { FeatureCollection, Geometry } from "geojson";

export interface Region {
  cut: number;
  nombre: string;
  corto: string;
}

export interface Cubo {
  inicio: [number, number];
  fin: [number, number];
  meses: number;
  comunas: number[];
  delitos: number[];
  region_de_comuna: number[];
  anios_poblacion: number[];
  poblacion: number[][]; // [comuna][año]
  regiones: Region[];
  casos: Uint16Array; // [comuna][delito][mes]
}

export interface NodoDelito {
  codigo: number;
  nombre: string;
}
export interface Grupo extends NodoDelito {
  delitos: NodoDelito[];
}
export interface Familia extends NodoDelito {
  grupos: Grupo[];
}

export interface EntradaBusqueda {
  tipo: "region" | "comuna";
  cut: number;
  nombre: string;
  region?: string;
  cut_region?: number;
  n: string; // nombre normalizado
}

export interface Meta {
  cead: { ultimo_mes: string; primer_mes: string; descargado: string; verificado: string };
  poblacion: { base: string; verificado?: string };
  geo: { sin_poligono: number[]; verificado?: string };
  ine_policiales?: { anios: [number, number]; verificado?: string };
  homicidios?: { anios: [number, number]; anio_comunal: number; verificado?: string };
  enusc?: { tabulados?: Record<string, { comunas: number }>; verificado?: string };
  [k: string]: unknown;
}

export type Props = { cut_comuna?: number; cut_region?: number };

/** Calidad según la nota del INE: fiable, poco fiable, no fiable, cero muestral. */
export type Calidad = "f" | "p" | "n" | "c";
export type Estimacion = [valor: number | null, icInf: number | null, icSup: number | null, calidad: Calidad];

export interface IndicadorEnusc {
  id: string;
  nombre: string;
  unidad: "persona" | "hogar";
  anios: number[];
  comparable: boolean; // el INE mantiene la pregunta entre años
  pregunta: Record<string, string>; // por año, texto del tabulado
  propio?: boolean; // calculado en el ETL desde los microdatos (el INE no lo tabula)
}

export interface Percepcion {
  indicadores: IndicadorEnusc[];
  valores: Record<string, Record<string, Record<string, Estimacion>>>; // año → indicador → cut
  sae: { anio: number; nombre: string; valores: Record<string, [number, number, number]> };
}

/** Clave corta de cada medida de ine.json: denuncias, detenciones, personas detenidas, víctimas; c = Carabineros, p = PDI. */
export type MedidaIne = "den_c" | "det_c" | "pd_c" | "vic_c" | "den_p" | "pd_p" | "vic_p";

export interface Ine {
  anios: number[];
  publicacion: number;
  regiones: Record<string, Record<MedidaIne, (number | null)[]>>; // cut región (0 = país) → medida → por año
}

export interface Carabineros {
  anio: number;
  aspectos: { id: string; nombre: string }[];
  escala: string[]; // de muy malo a muy bueno
  escala_presencia: string[]; // disminuyó, se mantuvo, aumentó
  sin_respuesta: string[];
  valores: Record<string, Record<string, (Estimacion | null)[]>>; // cut → indicador → por categoría
}

/** Serie regional larga ENUSC (base interanual del INE): valores[indicador][cut] por año, null si no hay dato. */
export interface SerieEnusc {
  anios: number[];
  quiebre: number; // desde este año, nuevo marco muestral: comparar con antes es solo referencial
  indicadores: { id: string; nombre: string; unidad: "persona" | "hogar" }[];
  valores: Record<string, Record<string, (Estimacion | null)[]>>;
}

/** Víctimas de homicidio consumado (informe oficial): regiones[cut] por año (cut 0 = país); comunas del año comunal. */
export interface Homicidios {
  anios: number[];
  regiones: Record<string, number[]>;
  anio_comunal: number;
  comunas: Record<string, number>; // las comunas que no aparecen tuvieron 0 víctimas
}

export interface Datos {
  cubo: Cubo;
  catalogo: Familia[];
  busqueda: EntradaBusqueda[];
  meta: Meta;
  percepcion: Percepcion;
  ine: Ine;
  carabineros: Carabineros;
  serieEnusc: SerieEnusc;
  homicidios: Homicidios;
  comunasGeo: FeatureCollection<Geometry, Props>;
  regionesGeo: FeatureCollection<Geometry, Props>;
  sinDemarcarGeo: FeatureCollection<Geometry, Props>;
}

const url = (f: string) => `${import.meta.env.BASE_URL}data/${f}`;

async function json<T>(f: string): Promise<T> {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`No se pudo cargar ${f} (${r.status})`);
  return r.json() as Promise<T>;
}

export async function cargarDatos(): Promise<Datos> {
  const [indice, bin, catalogo, busqueda, meta, percepcion, ine, carabineros, serieEnusc, homicidios, topo] = await Promise.all([
    json<Omit<Cubo, "casos">>("cubo.json"),
    fetch(url("casos.gz.bin")).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar casos.gz.bin (${r.status})`);
      return r.arrayBuffer().then(decodificarCasos);
    }),
    json<Familia[]>("delitos_catalogo.json"),
    json<EntradaBusqueda[]>("territorios.json"),
    json<Meta>("meta.json"),
    json<Percepcion>("percepcion.json"),
    json<Ine>("ine.json"),
    json<Carabineros>("carabineros.json"),
    json<SerieEnusc>("serie_enusc.json"),
    json<Homicidios>("homicidios.json"),
    json<Topology>("chile.topo.json"),
  ]);
  const casos = bin;
  const esperado = indice.comunas.length * indice.delitos.length * indice.meses;
  if (casos.length !== esperado) throw new Error(`el cubo de casos tiene ${casos.length} valores; se esperaban ${esperado}`);
  const capa = (n: string) =>
    feature(topo, topo.objects[n] as GeometryCollection<Props>) as FeatureCollection<Geometry, Props>;
  return {
    cubo: { ...indice, casos },
    catalogo,
    busqueda,
    meta,
    percepcion,
    ine,
    serieEnusc,
    homicidios,
    carabineros,
    comunasGeo: capa("comunas"),
    regionesGeo: capa("regiones"),
    sinDemarcarGeo: capa("sin_demarcar"),
  };
}
