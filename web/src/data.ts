// Carga de los datos estáticos generados por etl/web.py (web/public/data/).
import { feature } from "topojson-client";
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
  poblacion: { base: string };
  geo: { sin_poligono: number[] };
  [k: string]: unknown;
}

export type Props = { cut_comuna?: number; cut_region?: number };

export interface Datos {
  cubo: Cubo;
  catalogo: Familia[];
  busqueda: EntradaBusqueda[];
  meta: Meta;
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
  const [indice, bin, catalogo, busqueda, meta, topo] = await Promise.all([
    json<Omit<Cubo, "casos">>("cubo.json"),
    fetch(url("casos.bin")).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar casos.bin (${r.status})`);
      return r.arrayBuffer();
    }),
    json<Familia[]>("delitos_catalogo.json"),
    json<EntradaBusqueda[]>("territorios.json"),
    json<Meta>("meta.json"),
    json<Topology>("chile.topojson"),
  ]);
  const casos = new Uint16Array(bin);
  const esperado = indice.comunas.length * indice.delitos.length * indice.meses;
  if (casos.length !== esperado) throw new Error(`casos.bin tiene ${casos.length} valores; se esperaban ${esperado}`);
  const capa = (n: string) =>
    feature(topo, topo.objects[n] as GeometryCollection<Props>) as FeatureCollection<Geometry, Props>;
  return {
    cubo: { ...indice, casos },
    catalogo,
    busqueda,
    meta,
    comunasGeo: capa("comunas"),
    regionesGeo: capa("regiones"),
    sinDemarcarGeo: capa("sin_demarcar"),
  };
}
