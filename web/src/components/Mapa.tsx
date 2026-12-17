import { useEffect, useRef, useState, type ReactNode } from "react";
import maplibregl, { type Map as MLMap, type MapGeoJSONFeature } from "maplibre-gl";
import type { Feature, Geometry, Position } from "geojson";
import type { Datos, Props } from "../data";
import type { Nivel } from "../calc";
import { MAPA, type Tema } from "../colores";
import { OPACIDAD_ATENUADA } from "./Leyenda";

export const CHILE_CONTINENTAL: [[number, number], [number, number]] = [[-76.2, -56.1], [-66.0, -17.4]];

export interface Enfoque {
  cut: number;
  n: number; // contador: cambia para forzar un nuevo enfoque al mismo territorio
}

interface PropsMapa {
  datos: Datos;
  nivel: Nivel;
  tema: Tema;
  colores: string[];
  clase: (cut: number) => number | null;
  atenuado: (cut: number) => boolean; // estimación poco fiable: se pinta con opacidad baja
  rayado: (cut: number) => boolean; // poca población: rayado encima del color, que se sigue viendo
  capturar?: { current: (() => Promise<HTMLCanvasElement>) | null }; // el mapa deja aquí cómo sacar su imagen
  tip: (cut: number) => ReactNode; // contenido del tooltip (null: sin tooltip)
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

/** Lleva el mapa a un territorio (0 = Chile continental). Con n = 0, el encuadre inicial, no anima. */
function encuadrar(m: MLMap, datos: Datos, { cut, n }: Enfoque, animar = true) {
  m.resize(); // el mapa pudo estar oculto (otra vista) hasta este mismo render
  const quieto = !animar || n === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (cut === 0) {
    m.fitBounds(CHILE_CONTINENTAL, { padding: 24, duration: quieto ? 0 : 600 });
    return;
  }
  const geo = cut < 100 ? datos.regionesGeo : datos.comunasGeo;
  const campo = cut < 100 ? "cut_region" : "cut_comuna";
  const f = geo.features.find((x) => (x.properties as Props)[campo] === cut);
  if (f) m.fitBounds(bbox(f), { padding: n === 0 ? 24 : 64, maxZoom: 10, duration: quieto ? 0 : 900 });
}

/** Índice de color por territorio → expresión de MapLibre sobre el feature-state "c".
 *  Sin dato va como -1: to-number(null) da 0 y lo pintaría como la primera clase. */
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
  const [fallo, setFallo] = useState<Error | null>(null);
  if (fallo) throw fallo; // falló dentro de un evento del mapa: se pasa a LimiteMapa, que solo ve errores de React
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
      attributionControl: { compact: true, customAttribution: "Límites: BCN. Datos: CEAD e INE" },
      dragRotate: false,
      pitchWithRotate: false,
      maxZoom: 13,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const alCargar = () => {
      const d = ultimo.current.datos;
      m.addSource("comunas", { type: "geojson", data: d.comunasGeo, promoteId: "cut_comuna" });
      m.addSource("regiones", { type: "geojson", data: d.regionesGeo, promoteId: "cut_region" });
      m.addSource("hielo", { type: "geojson", data: d.sinDemarcarGeo });
      m.addLayer({ id: "hielo", type: "fill", source: "hielo", paint: { "fill-color": t.hielo } });
      for (const s of ["comunas", "regiones"] as const) {
        m.addLayer({ id: `${s}-relleno`, type: "fill", source: s, paint: {
          "fill-color": t.sinDato,
          "fill-opacity": ["case", ["boolean", ["feature-state", "a"], false], OPACIDAD_ATENUADA, 1],
        } });
        m.addLayer({ id: `${s}-borde`, type: "line", source: s, paint: { "line-color": t.borde, "line-width": s === "comunas" ? 0.5 : 1 } });
      }
      // Rayado diagonal de dos tonos (oscuro + claro): se lee sobre rellenos claros y oscuros, en ambos temas.
      m.addImage("rayado", rayado(), { pixelRatio: 2 });
      m.addLayer({ id: "comunas-rayado", type: "fill", source: "comunas", paint: {
        "fill-pattern": "rayado",
        "fill-opacity": ["case", ["boolean", ["feature-state", "r"], false], 1, 0],
      } });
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
    };
    m.on("load", () => {
      try {
        alCargar();
      } catch (e) {
        setFallo(e instanceof Error ? e : new Error(String(e)));
      }
    });
    // La ficha abre y cierra un panel al lado: el lienzo debe seguir el tamaño del contenedor.
    // Si estaba oculto (se entró por otra vista), el encuadre se calculó sin tamaño: se rehace al mostrarse.
    let oculto = div.current!.clientWidth === 0;
    const ro = new ResizeObserver(() => {
      if (!div.current?.clientWidth) return; // sigue oculto
      if (oculto && m.getSource("comunas")) encuadrar(m, ultimo.current.datos, ultimo.current.enfoque ?? { cut: 0, n: 0 }, false);
      else m.resize();
      oculto = false;
    });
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
    // Imagen del lienzo WebGL: hay que copiarla dentro del evento render, antes de que se limpie el búfer.
    // Se normaliza a 2 píxeles por punto, igual que el resto de la imagen descargable.
    if (ultimo.current.capturar) ultimo.current.capturar.current = () => new Promise((res) => {
      m.once("render", () => {
        // Recorta a lo que se ve de Chile continental (no a todo el ancho de la pantalla), con un ancho
        // mínimo que deja lugar a la leyenda. Coordenadas en píxeles CSS del contenedor.
        const src = m.getCanvas();
        const box = m.getContainer();
        const W = box.clientWidth, H = box.clientHeight;
        const [[o, s], [e, n]] = CHILE_CONTINENTAL;
        const a = m.project([o, n]), b = m.project([e, s]);
        let x0 = Math.max(0, Math.min(a.x, b.x) - 24), x1 = Math.min(W, Math.max(a.x, b.x) + 24);
        const y0 = Math.max(0, Math.min(a.y, b.y) - 24), y1 = Math.min(H, Math.max(a.y, b.y) + 24);
        const minimo = Math.min(W, 560);
        if (x1 - x0 < minimo) {
          const cx = (x0 + x1) / 2;
          x0 = Math.max(0, Math.min(W - minimo, cx - minimo / 2));
          x1 = x0 + minimo;
        }
        const k = src.width / W; // píxeles del lienzo por píxel CSS
        const c = document.createElement("canvas");
        c.width = Math.round((x1 - x0) * 2);
        c.height = Math.round((y1 - y0) * 2);
        c.getContext("2d")!.drawImage(src, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, 0, 0, c.width, c.height);
        res(c);
      });
      m.triggerRepaint();
    });
    const { capturar } = ultimo.current;
    return () => {
      if (capturar) capturar.current = null;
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
      if (s === "comunas") m.setLayoutProperty("comunas-rayado", "visibility", v);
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
      m.setFeatureState({ source: fuente, id: cut }, { c: p.clase(cut) ?? -1, a: p.atenuado(cut), r: p.rayado(cut) });
    }
    m.setPaintProperty(`${fuente}-relleno`, "fill-color", pintura(p.colores, t.sinDato));
  }, [p.clase, p.atenuado, p.rayado, p.colores, p.nivel, p.tema, p.datos, listo]);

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
    if (mapa.current && listo && p.enfoque) encuadrar(mapa.current, p.datos, p.enfoque);
  }, [p.enfoque, listo, p.datos]);

  const contenido = tip ? p.tip(tip.cut) : null;
  const ancho = div.current?.clientWidth ?? 0;
  return (
    <div className="mapa">
      <div ref={div} className="mapa-lienzo" role="application" aria-label="Mapa de Chile por comuna; use el buscador o la lista de regiones para navegar con teclado" />
      {tip && contenido && (
        <div className="tip" style={{ left: Math.min(tip.x + 14, ancho - 250), top: tip.y + 14 }} role="status">
          {contenido}
        </div>
      )}
    </div>
  );
}

/** Patrón de 12×12 px (6 px lógicos) con una diagonal oscura y otra clara al lado. */
function rayado(): { width: number; height: number; data: Uint8Array } {
  const n = 12;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = (x + y) % n;
      const i = (y * n + x) * 4;
      if (d === 0 || d === 1) data.set([20, 22, 26, 200], i);
      else if (d === 2 || d === 3) data.set([255, 255, 255, 190], i);
    }
  return { width: n, height: n, data };
}
