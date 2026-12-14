// Cálculos puros sobre el cubo: valores por comuna y región para un filtro dado.
import type { Cubo, Familia } from "./data";

export type Mes = [number, number]; // [año, mes 1-12]
export type Metrica = "tasa" | "casos" | "variacion";
export type Nivel = "comuna" | "region";

export interface Filtro {
  desde: Mes;
  hasta: Mes;
  delito: string; // "robos" | "todos" | "f<cod>" | "g<cod>" | "d<cod>"
  metrica: Metrica;
  nivel: Nivel;
}

export interface Valor {
  cut: number;
  casos: number;
  poblacion: number; // promedio del período
  tasa: number; // casos por 100.000 hab. en el período
  casosAnterior: number | null; // mismo período, un año antes (null si cae antes de la serie)
  variacion: number | null; // proporción (0,12 = +12 %); null si no hay base
}

/** Umbral bajo el cual la tasa de una comuna es inestable (pocos habitantes). */
export const POBLACION_PEQUENA = 5000;

/** Grupos que forman "Todos los robos": robos violentos y robos con fuerza (sin hurtos ni robo frustrado). */
export const GRUPOS_ROBO = [201, 202, 601, 602, 603];

export const idxMes = (c: Pick<Cubo, "inicio">, [a, m]: Mes) => (a - c.inicio[0]) * 12 + (m - c.inicio[1]);
export const mesDeIdx = (c: Pick<Cubo, "inicio">, i: number): Mes => {
  const t = c.inicio[0] * 12 + (c.inicio[1] - 1) + i;
  return [Math.floor(t / 12), (t % 12) + 1];
};

/** Códigos de subgrupo (delito) que abarca una selección del árbol. */
export function delitosDe(sel: string, catalogo: Familia[]): number[] {
  const todos = catalogo.flatMap((f) => f.grupos.flatMap((g) => g.delitos.map((d) => d.codigo)));
  if (sel === "todos") return todos;
  if (sel === "robos")
    return catalogo.flatMap((f) => f.grupos.filter((g) => GRUPOS_ROBO.includes(g.codigo)).flatMap((g) => g.delitos.map((d) => d.codigo)));
  const cod = Number(sel.slice(1));
  for (const f of catalogo) {
    if (sel[0] === "f" && f.codigo === cod) return f.grupos.flatMap((g) => g.delitos.map((d) => d.codigo));
    for (const g of f.grupos) {
      if (sel[0] === "g" && g.codigo === cod) return g.delitos.map((d) => d.codigo);
      for (const d of g.delitos) if (sel[0] === "d" && d.codigo === cod) return [d.codigo];
    }
  }
  return [];
}

export function nombreDelito(sel: string, catalogo: Familia[]): string {
  if (sel === "todos") return "Todos los delitos";
  if (sel === "robos") return "Todos los robos";
  const cod = Number(sel.slice(1));
  for (const f of catalogo) {
    if (f.codigo === cod && sel[0] === "f") return f.nombre;
    for (const g of f.grupos) {
      if (g.codigo === cod && sel[0] === "g") return g.nombre;
      for (const d of g.delitos) if (d.codigo === cod && sel[0] === "d") return d.nombre;
    }
  }
  return sel;
}

function sumar(c: Cubo, ci: number, dis: number[], i0: number, i1: number): number {
  let s = 0;
  const nd = c.delitos.length;
  for (const di of dis) {
    const base = (ci * nd + di) * c.meses;
    for (let t = i0; t <= i1; t++) s += c.casos[base + t];
  }
  return s;
}

function poblacionMedia(c: Cubo, ci: number, i0: number, i1: number): number {
  let s = 0;
  for (let t = i0; t <= i1; t++) {
    const a = mesDeIdx(c, t)[0];
    const k = c.anios_poblacion.indexOf(a);
    s += c.poblacion[ci][k >= 0 ? k : c.anios_poblacion.length - 1];
  }
  return s / (i1 - i0 + 1);
}

function variacion(casos: number, anterior: number | null): number | null {
  return anterior === null || anterior === 0 ? null : casos / anterior - 1;
}

/** Valores por comuna (en el orden del cubo) y por región para un filtro. */
export function calcular(c: Cubo, catalogo: Familia[], f: Pick<Filtro, "desde" | "hasta" | "delito">) {
  const i0 = Math.max(0, idxMes(c, f.desde));
  const i1 = Math.min(c.meses - 1, idxMes(c, f.hasta));
  const idx = new Map(c.delitos.map((d, i) => [d, i]));
  const dis = delitosDe(f.delito, catalogo).map((d) => idx.get(d)!).filter((x) => x !== undefined);
  const hayAnterior = i0 - 12 >= 0;

  const comunas: Valor[] = c.comunas.map((cut, ci) => {
    const casos = i1 >= i0 ? sumar(c, ci, dis, i0, i1) : 0;
    const poblacion = poblacionMedia(c, ci, i0, Math.max(i0, i1));
    const casosAnterior = hayAnterior ? sumar(c, ci, dis, i0 - 12, i1 - 12) : null;
    return { cut, casos, poblacion, tasa: (casos / poblacion) * 1e5, casosAnterior, variacion: variacion(casos, casosAnterior) };
  });

  const regiones: Valor[] = c.regiones.map((r) => {
    let casos = 0, poblacion = 0, ant = 0;
    c.region_de_comuna.forEach((cr, ci) => {
      if (cr !== r.cut) return;
      casos += comunas[ci].casos;
      poblacion += comunas[ci].poblacion;
      ant += comunas[ci].casosAnterior ?? 0;
    });
    const casosAnterior = hayAnterior ? ant : null;
    return { cut: r.cut, casos, poblacion, tasa: (casos / poblacion) * 1e5, casosAnterior, variacion: variacion(casos, casosAnterior) };
  });

  const casos = comunas.reduce((s, v) => s + v.casos, 0);
  const poblacion = comunas.reduce((s, v) => s + v.poblacion, 0);
  const ant = hayAnterior ? comunas.reduce((s, v) => s + (v.casosAnterior ?? 0), 0) : null;
  const pais: Valor = { cut: 0, casos, poblacion, tasa: (casos / poblacion) * 1e5, casosAnterior: ant, variacion: variacion(casos, ant) };
  return { comunas, regiones, pais, meses: i1 - i0 + 1 };
}

export function valorMetrica(v: Valor, m: Metrica): number | null {
  return m === "casos" ? v.casos : m === "tasa" ? v.tasa : v.variacion;
}

/** Posición (1 = mayor) de cada territorio según la métrica; los sin valor quedan fuera. */
export function ranking(vs: Valor[], m: Metrica): Map<number, number> {
  const orden = vs.filter((v) => valorMetrica(v, m) !== null).sort((a, b) => valorMetrica(b, m)! - valorMetrica(a, m)!);
  return new Map(orden.map((v, i) => [v.cut, i + 1]));
}

// ---------- clasificación para la coropleta ----------

export interface Escala {
  tipo: "secuencial" | "divergente";
  cortes: number[]; // límites superiores de cada clase salvo la última (n-1 cortes para n clases)
  clase: (v: number | null) => number | null;
}

/** Cuantiles (7 clases) para casos y tasa; cortes simétricos fijos para la variación. */
export function escala(valores: (number | null)[], m: Metrica): Escala {
  if (m === "variacion") {
    const cortes = [-0.3, -0.15, -0.05, 0.05, 0.15, 0.3];
    return { tipo: "divergente", cortes, clase: (v) => (v === null ? null : claseDe(v, cortes)) };
  }
  const xs = valores.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  const n = 7;
  const cortes: number[] = [];
  for (let k = 1; k < n; k++) {
    const q = xs[Math.min(xs.length - 1, Math.floor((k / n) * xs.length))];
    if (q !== undefined && (cortes.length === 0 || q > cortes[cortes.length - 1])) cortes.push(q);
  }
  return { tipo: "secuencial", cortes, clase: (v) => (v === null || !Number.isFinite(v) ? null : claseDe(v, cortes)) };
}

function claseDe(v: number, cortes: number[]): number {
  let k = 0;
  while (k < cortes.length && v >= cortes[k]) k++;
  return k;
}

/** Serie mensual de casos de una comuna (ci) o región (cut negativo no aplica) para los delitos elegidos. */
export function serieMensual(c: Cubo, catalogo: Familia[], delito: string, comunasIdx: number[]): number[] {
  const idx = new Map(c.delitos.map((d, i) => [d, i]));
  const dis = delitosDe(delito, catalogo).map((d) => idx.get(d)!);
  const out = new Array<number>(c.meses).fill(0);
  const nd = c.delitos.length;
  for (const ci of comunasIdx)
    for (const di of dis) {
      const base = (ci * nd + di) * c.meses;
      for (let t = 0; t < c.meses; t++) out[t] += c.casos[base + t];
    }
  return out;
}

/** Índices (en el orden del cubo) de las comunas de un territorio: comuna, región o país (0). */
export function comunasDe(c: Cubo, cut: number): number[] {
  if (cut === 0) return c.comunas.map((_, i) => i);
  if (cut < 100) return c.region_de_comuna.flatMap((r, i) => (r === cut ? [i] : []));
  const i = c.comunas.indexOf(cut);
  return i >= 0 ? [i] : [];
}

/**
 * Tasa por 100.000 hab. de los 12 meses que terminan en cada mes (null en los primeros 11).
 * Suaviza la estacionalidad y se lee igual que la tasa anual.
 */
export function tasaMovil(c: Cubo, mensual: number[], comunasIdx: number[]): (number | null)[] {
  const pobAnio = c.anios_poblacion.map((_, k) => comunasIdx.reduce((s, ci) => s + c.poblacion[ci][k], 0));
  const out: (number | null)[] = new Array(mensual.length).fill(null);
  let suma = 0;
  for (let t = 0; t < mensual.length; t++) {
    suma += mensual[t] - (t >= 12 ? mensual[t - 12] : 0);
    if (t < 11) continue;
    const k = c.anios_poblacion.indexOf(mesDeIdx(c, t)[0]);
    const pob = pobAnio[k >= 0 ? k : pobAnio.length - 1];
    out[t] = pob > 0 ? (suma / pob) * 1e5 : null;
  }
  return out;
}

export interface Parte {
  sel: string; // selector del árbol ("f…", "g…", "d…")
  nombre: string;
  casos: number;
  actual: boolean; // es la selección vigente (cuando se muestran sus hermanos)
}

/** Selectores hijos para el desglose: qué partes componen la selección actual. */
function hijos(sel: string, catalogo: Familia[]): { sels: string[]; actual?: string } {
  const delitosDeGrupo = (g: Familia["grupos"][number]) => g.delitos.map((d) => `d${d.codigo}`);
  if (sel === "todos") return { sels: catalogo.map((f) => `f${f.codigo}`) };
  if (sel === "robos")
    return { sels: catalogo.flatMap((f) => f.grupos.filter((g) => GRUPOS_ROBO.includes(g.codigo)).flatMap(delitosDeGrupo)) };
  const cod = Number(sel.slice(1));
  for (const f of catalogo) {
    const grupos = () => (f.grupos.length > 1 ? f.grupos.map((g) => `g${g.codigo}`) : delitosDeGrupo(f.grupos[0]));
    if (sel[0] === "f" && f.codigo === cod) return { sels: grupos() };
    for (const g of f.grupos) {
      if (sel[0] === "g" && g.codigo === cod)
        return g.delitos.length > 1 ? { sels: delitosDeGrupo(g) } : { sels: grupos(), actual: sel };
      if (sel[0] === "d" && g.delitos.some((d) => d.codigo === cod))
        return g.delitos.length > 1 ? { sels: delitosDeGrupo(g), actual: sel } : { sels: grupos(), actual: f.grupos.length > 1 ? `g${g.codigo}` : sel };
    }
  }
  return { sels: [] };
}

/** Casos del período por cada parte de la selección (o por sus hermanas), de mayor a menor. */
export function desglose(c: Cubo, catalogo: Familia[], sel: string, comunasIdx: number[], f: Pick<Filtro, "desde" | "hasta">): Parte[] {
  const i0 = Math.max(0, idxMes(c, f.desde));
  const i1 = Math.min(c.meses - 1, idxMes(c, f.hasta));
  const idx = new Map(c.delitos.map((d, i) => [d, i]));
  const { sels, actual } = hijos(sel, catalogo);
  return sels
    .map((s) => {
      const dis = delitosDe(s, catalogo).map((d) => idx.get(d)!);
      let casos = 0;
      for (const ci of comunasIdx) casos += sumar(c, ci, dis, i0, i1);
      return { sel: s, nombre: nombreDelito(s, catalogo), casos, actual: s === actual };
    })
    .sort((a, b) => b.casos - a.casos);
}

/** Casos de cada año calendario completo (null si el cubo no cubre los 12 meses de ese año). */
export function casosAnuales(c: Cubo, mensual: number[], anios: number[]): (number | null)[] {
  return anios.map((a) => {
    const i0 = idxMes(c, [a, 1]);
    if (i0 < 0 || i0 + 11 >= c.meses) return null;
    let s = 0;
    for (let t = i0; t <= i0 + 11; t++) s += mensual[t];
    return s;
  });
}

/** Población de un conjunto de comunas en un año (el último disponible si el año no está). */
export function poblacionAnio(c: Cubo, comunasIdx: number[], anio: number): number {
  const k = c.anios_poblacion.indexOf(anio);
  const j = k >= 0 ? k : c.anios_poblacion.length - 1;
  return comunasIdx.reduce((s, ci) => s + c.poblacion[ci][j], 0);
}
