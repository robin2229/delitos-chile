// Tests de la lógica del front contra los datos reales de public/data (generar con etl/web.py).
// Las cifras de referencia se calcularon en Python sobre data/processed/delitos_comuna_mes.parquet.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { calcular, casosAnuales, comunasDe, poblacionAnio, delitosDe, desglose, escala, idxMes, mesDeIdx, ranking, serieMensual, tasaMovil } from "./calc";
import type { Carabineros, Cubo, EntradaBusqueda, Familia, Ine, Percepcion } from "./data";
import { COMPARABLE_CEAD, serieIne } from "./ine";
import { enlacesCompartir } from "./compartir";
import { crc32, firmarPng } from "./autoriaPng";
import { encajar } from "./historia";
import { aCsv } from "./csv";
import { rearmarCasos } from "./cubo";
import { anioDe, diferencia, estimacion, indicador, valorUsable } from "./percepcion";
import { buscar, norm } from "./search";
import { escribirUrl, leerUrl, type Estado } from "./url";

const dir = new URL("../public/data/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
const cubo: Cubo = { ...leer("cubo.json"), casos: rearmarCasos(gunzipSync(readFileSync(new URL("casos.gz.bin", dir)))) };
const catalogo: Familia[] = leer("delitos_catalogo.json");
const busqueda: EntradaBusqueda[] = leer("territorios.json");
const percepcion: Percepcion = leer("percepcion.json");
const ine: Ine = leer("ine.json");
const carab: Carabineros = leer("carabineros.json");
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

describe("ficha y comparador", () => {
  const f2025 = { desde: [2025, 1], hasta: [2025, 12] } as const;

  it("territorios: comuna, región y país", () => {
    expect(comunasDe(cubo, 13101)).toEqual([iStgo]);
    expect(comunasDe(cubo, 13)).toHaveLength(52);
    expect(comunasDe(cubo, 0)).toHaveLength(346);
  });

  it("desglose de robos en Santiago 2025: 8 delitos que suman el total (cifras del ETL)", () => {
    const d = desglose(cubo, catalogo, "robos", [iStgo], { desde: [2025, 1], hasta: [2025, 12] });
    expect(d).toHaveLength(8);
    expect(d.reduce((s, x) => s + x.casos, 0)).toBe(21951);
    expect(d[0]).toMatchObject({ sel: "d20201", casos: 9860 });
    expect(d[1]).toMatchObject({ sel: "d20101", casos: 5818 });
  });

  it("desglose de un delito muestra a sus hermanos y marca el elegido", () => {
    const g = catalogo.flatMap((f) => f.grupos).find((x) => x.delitos.length > 1)!;
    const elegido = `d${g.delitos[1].codigo}`;
    const d = desglose(cubo, catalogo, elegido, [iStgo], f2025 as never);
    expect(d.map((x) => x.sel).sort()).toEqual(g.delitos.map((x) => `d${x.codigo}`).sort());
    expect(d.filter((x) => x.actual).map((x) => x.sel)).toEqual([elegido]);
  });

  it("un delito único en su grupo (robo por sorpresa) se muestra entre los grupos de su familia", () => {
    const d = desglose(cubo, catalogo, "d20201", [iStgo], f2025 as never);
    expect(d.filter((x) => x.actual).map((x) => x.sel)).toEqual(["g202"]);
    expect(d.every((x) => x.sel.startsWith("g"))).toBe(true);
  });

  it("desglose de todos los delitos: por familia, cuadra con el total del país", () => {
    const todas = comunasDe(cubo, 0);
    const d = desglose(cubo, catalogo, "todos", todas, { desde: [2025, 10], hasta: [2026, 9] });
    expect(d.every((x) => x.sel.startsWith("f"))).toBe(true);
    expect(d.reduce((s, x) => s + x.casos, 0)).toBe(1930971);
  });

  it("tasa móvil de 12 meses = casos de 12 meses / población del año", () => {
    const m = serieMensual(cubo, catalogo, "robos", [iStgo]);
    const t = tasaMovil(cubo, m, [iStgo]);
    expect(t[10]).toBeNull();
    const k = cubo.anios_poblacion.indexOf(2025);
    expect(t[idxMes(cubo, [2025, 12])]).toBeCloseTo((21951 / cubo.poblacion[iStgo][k]) * 1e5, 6);
  });
});

describe("percepción (ENUSC)", () => {
  it("Santiago, inseguridad al caminar de noche 2025 coincide con el tabulado", () => {
    expect(estimacion(percepcion, "PCOS", 2025, 13101)).toEqual([78.9, 74.7, 82.6, "f"]);
    expect(valorUsable(estimacion(percepcion, "PCOS", 2025, 0))).toBe(65.5);
  });

  it("inseguro en casa de noche: cálculo propio desde microdatos, comparable 2023-2025", () => {
    const ind = indicador(percepcion, "PCASA_NOCHE");
    expect(ind.propio).toBe(true);
    expect(ind.comparable).toBe(true);
    expect(ind.anios).toEqual([2023, 2025]);
    expect(valorUsable(estimacion(percepcion, "PCASA_NOCHE", 2025, 0))).toBe(21.7);
    expect(estimacion(percepcion, "PCASA_NOCHE", 2025, 13101)).toEqual([8.4, 6.2, 11.4, "f"]);
  });

  it("balaceras 2025 usa la respuesta \"siempre\"", () => {
    expect(estimacion(percepcion, "P_INCIVILIDADES_7", 2025, 13101)?.[0]).toBe(2.2);
  });

  it("comunas fuera de la muestra no tienen valor (no se imputa)", () => {
    const enMuestra = cubo.comunas.filter((c) => estimacion(percepcion, "PCOS", 2025, c));
    expect(enMuestra.length).toBe(136);
    expect(valorUsable(estimacion(percepcion, "PCOS", 2025, 12202))).toBeNull();
  });

  it("calidad poco fiable se conserva", () => {
    expect(estimacion(percepcion, "PCOS", 2023, 6201)?.[3]).toBe("p");
  });

  it("año inexistente para el indicador cae en el último disponible", () => {
    expect(anioDe(indicador(percepcion, "PED"), 2023)).toBe(2025);
  });
});

describe("CSV", () => {
  it("separador punto y coma, coma decimal y comillas cuando hace falta", () => {
    expect(aCsv(["a", "b"], [[1.5, 'dice "hola"; chao'], [null, 1234567]])).toBe('a;b\r\n1,5;"dice ""hola""; chao"\r\n;1234567');
  });
});

describe("URL", () => {
  const base: Estado = {
    vista: "mapa", desde: [2025, 10], hasta: [2026, 9], delito: "robos", metrica: "tasa", nivel: "comuna", territorio: null,
    capa: "cead", indicador: "PCOS", anioEnusc: 2025, comparar: [],
  };
  it("ida y vuelta", () => {
    const e: Estado = { ...base, delito: "g601", metrica: "variacion", territorio: 13101 };
    expect(leerUrl(escribirUrl(e), base)).toEqual(e);
  });
  it("ida y vuelta con vista, capa de percepción y comparador", () => {
    const e: Estado = { ...base, vista: "comparar", capa: "enusc", indicador: "VH_DC", anioEnusc: 2023, comparar: [13101, 5101, 13] };
    expect(escribirUrl(e)).toContain("c=13101,5101,13");
    expect(leerUrl(escribirUrl(e), base)).toEqual(e);
  });
  it("ignora valores inválidos y limita el comparador a 4", () => {
    expect(leerUrl("#m=foo&d=<x>&p=2025-13_2026-01&v=nada&capa=x&i=<b>", base)).toEqual(base);
    expect(leerUrl("#c=1,2,2,3,4,5", base).comparar).toEqual([1, 2, 3, 4]);
  });
});

describe("contexto INE", () => {
  it("casos anuales del CEAD y denuncias + detenciones del INE cuadran con validacion_cead_vs_ine.csv", () => {
    const todas = comunasDe(cubo, 0);
    const cead = casosAnuales(cubo, serieMensual(cubo, catalogo, "todos", todas), ine.anios);
    const ineTotal = serieIne(ine, 0, COMPARABLE_CEAD);
    expect(cead[0]).toBe(1817168); // 2013
    expect(ineTotal[0]).toBe(1827119);
    expect(cead[ine.anios.indexOf(2019)]).toBe(1899099);
  });

  it("un año incompleto del cubo queda en null", () => {
    expect(casosAnuales(cubo, new Array(cubo.meses).fill(1), [cubo.fin[0]])).toEqual([cubo.fin[1] === 12 ? 12 : null]);
  });

  it("las regiones suman el país y Ñuble sin PDI antes de 2019 queda en null, no en cero", () => {
    const k = ine.anios.indexOf(2024);
    const suma = cubo.regiones.reduce((s, r) => s + serieIne(ine, r.cut, ["den_c", "den_p"])[k]!, 0);
    expect(suma).toBe(serieIne(ine, 0, ["den_c", "den_p"])[k]);
    const nuble = serieIne(ine, 16, ["den_c", "den_p"]);
    expect(nuble[ine.anios.indexOf(2018)]).toBeNull();
    expect(nuble[ine.anios.indexOf(2019)]).toBeGreaterThan(0);
  });

  it("población de una región en un año", () => {
    const rm = comunasDe(cubo, 13);
    expect(poblacionAnio(cubo, rm, 2025)).toBeGreaterThan(8_000_000);
  });
});

describe("cambio 2023 → 2025 en la encuesta", () => {
  // Síntesis comunal ENUSC 2025 de Ñuñoa (INE): la percepción de aumento de la delincuencia cambia de forma
  // significativa en país, comuna y barrio; la inseguridad al caminar de noche (61,5 % → 61,4 %) no.
  const dif = (id: string) => diferencia(estimacion(percepcion, id, 2025, 13120), estimacion(percepcion, id, 2023, 13120));
  it("coincide con el INE en Ñuñoa", () => {
    for (const id of ["PAD", "PADC", "PADB"]) expect(dif(id)?.significativa, id).toBe(true);
    expect(dif("PCOS")?.significativa).toBe(false);
    expect(dif("PAD")!.puntos).toBeCloseTo(64.2 - 77.2, 0);
  });
  it("los indicadores con dos años son comparables (PCOS incluido) y sin intervalo no hay prueba", () => {
    for (const ind of percepcion.indicadores) if (ind.anios.length > 1) expect(ind.comparable, ind.id).toBe(true);
    expect(diferencia([50, null, null, "f"], [40, 35, 45, "f"])).toBeNull();
  });
});

describe("evaluación de Carabineros", () => {
  it("cuadra con la síntesis 2025 de Ñuñoa: control del tránsito 42,4 % bueno o muy bueno; presencia se mantuvo 60,1 %", () => {
    const t = carab.valores["13120"]["EVAL_CARAB_COMUNA_5"];
    const n = carab.escala.length;
    expect(t[n - 2]![0]! + t[n - 1]![0]!).toBeCloseTo(42.4, 1);
    expect(carab.valores["13120"]["PRESENCIA_CARABINEROS"][1]![0]).toBe(60.1);
  });
  it("cada aspecto suma ~100 % entre escala y sin respuesta, en país, regiones y comunas de la muestra", () => {
    expect(Object.keys(carab.valores)).toHaveLength(1 + 16 + 136);
    for (const [cut, inds] of Object.entries(carab.valores))
      for (const [id, es] of Object.entries(inds)) {
        const s = es.reduce((a, e) => a + (e?.[0] ?? 0), 0);
        expect(Math.abs(s - 100), `${cut} ${id}`).toBeLessThan(0.6);
      }
  });
});

describe("Notas de series", () => {
  it("muestra la nota del delito elegido y solo las generales en selecciones grandes", async () => {
    const { notasDe } = await import("./notas");
    const cat = JSON.parse(readFileSync(new URL("../public/data/delitos_catalogo.json", import.meta.url), "utf8"));
    expect(notasDe("d20102", cat).map((n) => n.delito)).toEqual([20102]);
    expect(notasDe("g101", cat).map((n) => n.delito)).toEqual([10101, 10102]);
    expect(notasDe("todos", cat).map((n) => n.delito)).toEqual([99903]);
    expect(notasDe("robos", cat)).toEqual([]);
  });
});

describe("Serie larga ENUSC", () => {
  const S = JSON.parse(readFileSync(new URL("../public/data/serie_enusc.json", import.meta.url), "utf8"));
  it("cubre 2008-2025 con huecos donde el INE no tiene dato", () => {
    expect(S.anios[0]).toBe(2008);
    expect(S.anios.at(-1)).toBe(2025);
    const i14 = S.anios.indexOf(2014);
    expect(S.valores.VH_DMCS["13"][i14]).toBeNull();
    expect(S.valores.VH_DMCS["0"][i14]).not.toBeNull();
    expect(S.valores.VH_DMCS["16"].slice(0, S.anios.indexOf(2018)).every((x: unknown) => x === null)).toBe(true);
  });
  it("cada indicador tiene país y 16 regiones", () => {
    for (const ind of S.indicadores) expect(Object.keys(S.valores[ind.id]).length).toBe(17);
  });
});

describe("Homicidios (informe oficial)", () => {
  const H = JSON.parse(readFileSync(new URL("../public/data/homicidios.json", import.meta.url), "utf8"));
  it("las tasas regionales calzan con la Tabla 2 del informe (misma población base 2017)", () => {
    const k = H.anios.indexOf(2025);
    // Tabla 2, 2025: Arica 10,6; RM 6,2; Ñuble 2,9; Biobío 5,7; país 5,4.
    for (const [cut, esperado] of [[15, 10.6], [13, 6.2], [16, 2.9], [8, 5.7], [0, 5.4]] as const) {
      const t = (H.regiones[String(cut)][k] / poblacionAnio(cubo, comunasDe(cubo, cut), 2025)) * 1e5;
      expect(Math.abs(t - esperado)).toBeLessThan(0.1);
    }
  });
});

describe("compartir", () => {
  it("solo WhatsApp y LinkedIn, con la vista completa en el enlace", () => {
    const url = "https://delitos-chile.protonproducciones.cl/#v=mapa&d=robos&t=13120";
    const enlaces = enlacesCompartir("Todos los robos en Ñuñoa", url);
    expect(enlaces.map((e) => e.nombre)).toEqual(["WhatsApp", "LinkedIn"]);
    expect(new URL(enlaces[0].href).searchParams.get("text")).toBe(`Todos los robos en Ñuñoa\n${url}`);
    expect(new URL(enlaces[1].href).searchParams.get("url")).toBe(url);
  });

  it("la historia recorta el mapa apaisado al centro y nunca recorta Chile ni los gráficos", () => {
    expect(encajar(2000, 1000, 500, 500, true)).toEqual({ sx: 500, sw: 1000, dx: 0, dy: 0, dw: 500, dh: 500 });
    expect(encajar(500, 1000, 500, 500, true)).toEqual({ sx: 0, sw: 500, dx: 125, dy: 0, dw: 250, dh: 500 });
    expect(encajar(2000, 1000, 500, 500, false)).toEqual({ sx: 0, sw: 2000, dx: 0, dy: 125, dw: 500, dh: 250 });
  });
});

describe("autoría en el PNG", () => {
  const png = new Uint8Array(readFileSync(new URL("../public/proton-96.png", import.meta.url)));
  const firmado = firmarPng(png, {
    titulo: "Robos en Ñuñoa <& más>", descripcion: "Fuente: CEAD", autor: "Robin de Protón Producciones", derechos: "© 2026",
    licencia: "https://creativecommons.org/licenses/by/4.0/deed.es", origen: "https://x.cl/#v=mapa&t=13120", fecha: "2026-12-15T00:00:00Z",
  });
  const bloques = (b: Uint8Array) => {
    const v = new DataView(b.buffer, b.byteOffset), r: { tipo: string; datos: Uint8Array; ok: boolean }[] = [];
    for (let i = 8; i < b.length;) {
      const n = v.getUint32(i), cuerpo = b.subarray(i + 4, i + 8 + n);
      r.push({ tipo: new TextDecoder().decode(cuerpo.subarray(0, 4)), datos: cuerpo.subarray(4), ok: v.getUint32(i + 8 + n) === crc32(cuerpo) });
      i += 12 + n;
    }
    return r;
  };

  it("agrega los textos sin tocar los demás bloques y con CRC válido", () => {
    const antes = bloques(png), ahora = bloques(firmado);
    expect(ahora.every((b) => b.ok)).toBe(true);
    expect(ahora[0].tipo).toBe("IHDR");
    expect(ahora.filter((b) => b.tipo !== "iTXt")).toEqual(antes.filter((b) => b.tipo !== "iTXt"));
    const textos = ahora.filter((b) => b.tipo === "iTXt").map((b) => new TextDecoder().decode(b.datos));
    expect(textos).toContain("Author\0\0\0\0\0Robin de Protón Producciones");
    expect(textos.at(-1)).toContain("Robos en Ñuñoa &lt;&amp; más&gt;");
  });

  it("rechaza lo que no es PNG", () => {
    expect(() => firmarPng(new Uint8Array(40), {} as never)).toThrow("no es un PNG");
  });
});
