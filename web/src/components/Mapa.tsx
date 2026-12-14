import { useEffect, useRef, useState } from "react";
import maplibregl, { type LngLatBoundsLike, type Map as MLMap, type MapGeoJSONFeature } from "maplibre-gl";
import type { Feature, Geometry, Position } from "geojson";
import type { Datos, Props } from "../data";
import type { Metrica, Nivel, Valor } from "../calc";
import { POBLACION_PEQUENA } from "../calc";
import { MAPA, type Tema } from "../colores";
import * as fmt from "../formato";

export const CHILE_CONTINENTAL: LngLatBoundsLike = [[-76.2, -56.1], [-66.0, -17.4]];

export interface Enfoque {
  cut: number;
  n: number; // contador: cambia para forzar un nuevo enfoque al mismo territorio
}

interface PropsMapa {
  datos: Datos;
  nivel: Nivel;
  metrica: Metrica;
  tema: Tema;
  colores: string[];
  clase: (cut: number) => number | null;
  valores: Map<number, Valor>;
  nombres: Map<number, { nombre: string; region?: string }>;
  seleccion: number | null;
  enfoque: Enfoque | null;
  onSeleccionar: (cut: number | null) => void;
}

function bbox(f: Feature<Geometry>): [[number, number], [number, number]] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const visitar = (c: unknown): void => {
    if (typeof (c as Position)[0] === "number") {
      const [x, y] = c as Position;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    } else (c as unknown[]).forEach(visitar);
  };
  const g = f.geometry;
  if (g.type !== "GeometryCollection") visitar(g.coordinates);
  return [[x0, y0], [x1, y1]];
}

/** Índice de color por territorio → expresión de MapLibre sobre el feature-state "c". */
function pintura(colores: string[], sinDato: string) {
  const expr: unknown[] = ["match", ["to-number", ["feature-state", "c"], -1]];
  colores.forEach((c, i) => expr.push(i, c));
  expr.push(sinDato);
  return expr as maplibregl.ExpressionSpecification;
}

export default function Mapa(p: PropsMapa) {
  const div = useRef<HTMLDivElement>(null);
  const mapa = useRef<MLMap | null>(null);
  const [listo, setListo] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; cut: number } | null>(null);
  const hover = useRef<{ fuente: string; id: number } | null>(null);
  const ultimo = useRef(p);
  ultimo.current = p;

  // Crear el mapa una sola vez. Sin mapa base externo: solo las geometrías propias.
  useEffect(() => {
    const t = MAPA[ultimo.current.tema];
    const m = new maplibregl.Map({
      container: div.current!,
      style: { version: 8, sources: {}, layers: [{ id: "fondo", type: "background", paint: { "background-color": t.fondo } }] },
      bounds: CHILE_CONTINENTAL,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true, customAttribution: "Límites: BCN. Datos: CEAD" },
      dragRotate: false,
      pitchWithRotate: false,
      maxZoom: 13,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      const d = ultimo.current.datos;
      m.addSource("comunas", { type: "geojson", data: d.comunasGeo, promoteId: "cut_comuna" });
      m.addSource("regiones", { type: "geojson", data: d.regionesGeo, promoteId: "cut_region" });
      m.addSource("hielo", { type: "geojson", data: d.sinDemarcarGeo });
      m.addLayer({ id: "hielo", type: "fill", source: "hielo", paint: { "fill-color": t.hielo } });
      for (const s of ["comunas", "regiones"] as const) {
        m.addLayer({ id: `${s}-relleno`, type: "fill", source: s, paint: { "fill-color": t.sinDato } });
        m.addLayer({ id: `${s}-borde`, type: "line", source: s, paint: { "line-color": t.borde, "line-width": s === "comunas" ? 0.5 : 1 } });
      }
      // Límite regional siempre visible como referencia.
      m.addLayer({ id: "limite-regional", type: "line", source: "regiones",
        paint: { "line-color": t.region, "line-opacity": 0.45, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 1.4] } });
      for (const s of ["comunas", "regiones"] as const) {
        m.addLayer({ id: `${s}-hover`, type: "line", source: s,
          paint: { "line-color": t.tinta, "line-width": ["case", ["boolean", ["feature-state", "hover"], false], 1.5, 0] } });
        // Selección con contorno doble: se lee sobre rellenos claros y oscuros.
        m.addLayer({ id: `${s}-sel-casco`, type: "line", source: s, filter: ["==", ["id"], -1],
          paint: { "line-color": t.fondo, "line-width": 6 } });
        m.addLayer({ id: `${s}-sel`, type: "line", source: s, filter: ["==", ["id"], -1],
          paint: { "line-color": t.tinta, "line-width": 2.5 } });
      }
      // El contenedor puede haber cambiado de tamaño mientras cargaba (móvil): reencuadrar.
      m.resize();
      if (!ultimo.current.enfoque) m.fitBounds(CHILE_CONTINENTAL, { padding: 24, duration: 0 });
      setListo(true);
    });
    // La ficha abre y cierra un panel al lado: el lienzo debe seguir el tamaño del contenedor.
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(div.current!);

    const capas = ["comunas-relleno", "regiones-relleno"];
    m.on("mousemove", (e) => {
      const f = m.queryRenderedFeatures(e.point, { layers: capas })[0] as MapGeoJSONFeature | undefined;
      const id = f ? Number(f.id) : null;
      if (hover.current && (hover.current.id !== id || !f)) {
        m.setFeatureState({ source: hover.current.fuente, id: hover.current.id }, { hover: false });
        hover.current = null;
      }
      if (f && id !== null) {
        m.setFeatureState({ source: f.source, id }, { hover: true });
        hover.current = { fuente: f.source, id };
        setTip({ x: e.point.x, y: e.point.y, cut: id });
      } else setTip(null);
      m.getCanvas().style.cursor = f ? "pointer" : "";
    });
    m.on("mouseout", () => setTip(null));
    m.on("click", (e) => {
      const f = m.queryRenderedFeatures(e.point, { layers: capas })[0];
      ultimo.current.onSeleccionar(f ? Number(f.id) : null);
    });
    mapa.current = m;
    return () => {
      ro.disconnect();
      m.remove();
    };
  }, []);

  // Nivel visible.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    for (const s of ["comunas", "regiones"]) {
      const v = s === (p.nivel === "comuna" ? "comunas" : "regiones") ? "visible" : "none";
      for (const l of ["relleno", "borde", "hover", "sel-casco", "sel"]) m.setLayoutProperty(`${s}-${l}`, "visibility", v);
    }
    setTip(null);
  }, [p.nivel, listo]);

  // Colores por territorio (feature-state) y paleta.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const t = MAPA[p.tema];
    const [fuente, geo, campo] = p.nivel === "comuna"
      ? ["comunas", p.datos.comunasGeo, "cut_comuna"] as const
      : ["regiones", p.datos.regionesGeo, "cut_region"] as const;
    for (const f of geo.features) {
      const cut = (f.properties as Props)[campo]!;
      m.setFeatureState({ source: fuente, id: cut }, { c: p.clase(cut) });
    }
    m.setPaintProperty(`${fuente}-relleno`, "fill-color", pintura(p.colores, t.sinDato));
  }, [p.clase, p.colores, p.nivel, p.tema, p.datos, listo]);

  // Colores de cromo al cambiar de tema.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const t = MAPA[p.tema];
    m.setPaintProperty("fondo", "background-color", t.fondo);
    m.setPaintProperty("hielo", "fill-color", t.hielo);
    m.setPaintProperty("limite-regional", "line-color", t.region);
    for (const s of ["comunas", "regiones"]) {
      m.setPaintProperty(`${s}-borde`, "line-color", t.borde);
      m.setPaintProperty(`${s}-hover`, "line-color", t.tinta);
      m.setPaintProperty(`${s}-sel`, "line-color", t.tinta);
      m.setPaintProperty(`${s}-sel-casco`, "line-color", t.fondo);
    }
  }, [p.tema, listo]);

  // Resaltar selección.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const s = p.seleccion ?? -1;
    for (const l of ["sel", "sel-casco"]) {
      m.setFilter(`comunas-${l}`, ["==", ["id"], s >= 1000 ? s : -1]);
      m.setFilter(`regiones-${l}`, ["==", ["id"], s > 0 && s < 100 ? s : -1]);
    }
  }, [p.seleccion, listo]);

  // Enfocar un territorio (búsqueda, franja de regiones, islas).
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo || !p.enfoque) return;
    const cut = p.enfoque.cut;
    if (cut === 0) {
      m.fitBounds(CHILE_CONTINENTAL, { padding: 24, duration: 600 });
      return;
    }
    const geo = cut < 100 ? p.datos.regionesGeo : p.datos.comunasGeo;
    const campo = cut < 100 ? "cut_region" : "cut_comuna";
    const f = geo.features.find((x) => (x.properties as Props)[campo] === cut);
    if (!f) return;
    const reduccion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    m.fitBounds(bbox(f), { padding: 64, maxZoom: 10, duration: reduccion ? 0 : 900 });
  }, [p.enfoque, listo, p.datos]);

  const v = tip ? p.valores.get(tip.cut) : undefined;
  const n = tip ? p.nombres.get(tip.cut) : undefined;
  const ancho = div.current?.clientWidth ?? 0;
  return (
    <div className="mapa">
      <div ref={div} className="mapa-lienzo" role="application" aria-label="Mapa de Chile por comuna; use el buscador o la lista de regiones para navegar con teclado" />
      {tip && v && n && (
        <div className="tip" style={{ left: Math.min(tip.x + 14, ancho - 250), top: tip.y + 14 }} role="status">
          <strong>{n.nombre}</strong>
          {n.region && <span className="tip-region">{n.region}</span>}
          <dl>
            <dt>Casos</dt><dd>{fmt.entero(v.casos)}</dd>
            <dt>Tasa</dt><dd>{fmt.tasa(v.tasa)}</dd>
            <dt>Variación</dt><dd>{fmt.pct(v.variacion)}</dd>
          </dl>
          {v.poblacion < POBLACION_PEQUENA && p.metrica === "tasa" && (
            <span className="tip-nota">Menos de {fmt.entero(POBLACION_PEQUENA)} habitantes: la tasa varía mucho con pocos casos.</span>
          )}
        </div>
      )}
    </div>
  );
}
