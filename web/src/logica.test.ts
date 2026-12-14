// Tests de la lógica del front contra los datos reales de public/data (generar con etl/web.py).
// Las cifras de referencia se calcularon en Python sobre data/processed/delitos_comuna_mes.parquet.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calcular, delitosDe, escala, idxMes, mesDeIdx, ranking } from "./calc";
import type { Cubo, EntradaBusqueda, Familia } from "./data";
import { buscar, norm } from "./search";
import { escribirUrl, leerUrl, type Estado } from "./url";

const dir = new URL("../public/data/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
const buf = readFileSync(new URL("casos.bin", dir));
const cubo: Cubo = { ...leer("cubo.json"), casos: new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2) };
const catalogo: Familia[] = leer("delitos_catalogo.json");
const busqueda: EntradaBusqueda[] = leer("territorios.json");
const iStgo = cubo.comunas.indexOf(13101);

describe("cubo y cálculo", () => {
  it("índices de mes ida y vuelta", () => {
    expect(idxMes(cubo, [2005, 1])).toBe(0);
    expect(mesDeIdx(cubo, cubo.meses - 1)).toEqual(cubo.fin);
  });

  it("robos = grupos 201, 202, 601, 602, 603 (8 subgrupos, sin hurtos ni robo frustrado)", () => {
    const r = delitosDe("robos", catalogo);
    expect(r).toHaveLength(8);
    expect(r).not.toContain(60401);
    expect(r).not.toContain(99902);
  });

  it("Santiago, robos 2025 coincide con el ETL", () => {
    const v = calcular(cubo, catalogo, { desde: [2025, 1], hasta: [2025, 12], delito: "robos" });
    const s = v.comunas[iStgo];
    expect(s.casos).toBe(21951);
    expect(s.casosAnterior).toBe(21261);
    expect(s.poblacion).toBeCloseTo(552151, 0);
    expect(s.variacion).toBeCloseTo(21951 / 21261 - 1, 10);
  });

  it("totales de país y región", () => {
    const v = calcular(cubo, catalogo, { desde: [2025, 10], hasta: [2026, 9], delito: "todos" });
    expect(v.pais.casos).toBe(1930971);
    const h = calcular(cubo, catalogo, { desde: [2023, 1], hasta: [2023, 12], delito: "d60401" });
    expect(h.regiones.find((r) => r.cut === 13)!.casos).toBe(48737);
    expect(h.regiones.reduce((s, r) => s + r.casos, 0)).toBe(h.pais.casos);
  });

  it("sin base para la variación en el primer año", () => {
    const v = calcular(cubo, catalogo, { desde: [2005, 1], hasta: [2005, 12], delito: "todos" });
    expect(v.pais.casosAnterior).toBeNull();
    expect(v.comunas.every((c) => c.variacion === null)).toBe(true);
  });

  it("ranking: 1 es el mayor", () => {
    const v = calcular(cubo, catalogo, { desde: [2025, 1], hasta: [2025, 12], delito: "robos" });
    const r = ranking(v.comunas, "casos");
    const max = v.comunas.reduce((a, b) => (b.casos > a.casos ? b : a));
    expect(r.get(max.cut)).toBe(1);
  });

  it("escala secuencial: cortes crecientes y clases 0..n", () => {
    const e = escala([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, null], "tasa");
    expect(e.cortes).toEqual([...e.cortes].sort((a, b) => a - b));
    expect(e.clase(null)).toBeNull();
    expect(e.clase(0)).toBe(0);
    expect(e.clase(1000)).toBe(e.cortes.length);
  });

  it("escala divergente centrada en 0", () => {
    const e = escala([], "variacion");
    expect(e.clase(0)).toBe(3);
    expect(e.clase(-0.5)).toBe(0);
    expect(e.clase(0.5)).toBe(6);
  });
});

describe("búsqueda", () => {
  it("normaliza igual que el ETL", () => {
    expect(norm("Ñuñoa")).toBe("nunoa");
    expect(norm("O´Higgins")).toBe(norm("O'Higgins"));
  });

  it.each([
    ["nunoa", 13120],
    ["Ñuñoa", 13120],
    ["valparaiso", 5101],
    ["concepcion", 8101],
    ["puente alt", 13201],
    ["vina del mar", 5109],
    ["temuko", 9101], // error de tipeo
    ["antofagsta", 2101], // letra faltante
  ])("%s → %i", (q, cut) => {
    const r = buscar(q, busqueda);
    expect(r.some((e) => e.cut === cut && e.tipo === "comuna")).toBe(true);
  });

  it("las regiones aparecen antes que una comuna homónima", () => {
    const r = buscar("Valparaíso", busqueda);
    expect(r[0]).toMatchObject({ tipo: "region", cut: 5 });
    expect(r[1]).toMatchObject({ tipo: "comuna", cut: 5101 });
  });

  it("vacío no devuelve nada", () => {
    expect(buscar("  ", busqueda)).toEqual([]);
  });
});

describe("URL", () => {
  const base: Estado = { desde: [2025, 10], hasta: [2026, 9], delito: "robos", metrica: "tasa", nivel: "comuna", territorio: null };
  it("ida y vuelta", () => {
    const e: Estado = { ...base, delito: "g601", metrica: "variacion", territorio: 13101 };
    expect(leerUrl(escribirUrl(e), base)).toEqual(e);
  });
  it("ignora valores inválidos", () => {
    expect(leerUrl("#m=foo&d=<x>&p=2025-13_2026-01", base)).toEqual(base);
  });
});
