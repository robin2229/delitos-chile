// Gráficos en SVG propio (sin librerías): líneas con cursor y tooltip, barras horizontales y
// dispersión. Marcas finas, grilla recesiva, etiquetas directas y texto siempre en tintas de texto.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

function useAncho<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, ancho];
}

/** Marcas "redondas" para un eje lineal que parte en 0. */
function marcasY(max: number, n = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const paso0 = max / n;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((p) => p >= paso0) ?? 10 * mag;
  const out = [];
  for (let v = 0; v <= max + paso * 0.001; v += paso) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + paso);
  return out;
}

/** Separa etiquetas verticales que se pisan (mínimo `gap` px), conservando el orden. */
function separar(ys: number[], gap: number, min: number, max: number): number[] {
  const orden = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < orden.length; k++) orden[k].y = Math.max(orden[k].y, orden[k - 1].y + gap);
  const exceso = orden.length ? orden[orden.length - 1].y - max : 0;
  if (exceso > 0) for (const o of orden) o.y -= exceso;
  for (let k = orden.length - 2; k >= 0; k--) orden[k].y = Math.min(orden[k].y, orden[k + 1].y - gap);
  for (const o of orden) o.y = Math.max(min, o.y);
  const out = new Array<number>(ys.length);
  for (const o of orden) out[o.i] = o.y;
  return out;
}

// ---------------------------------------------------------------- líneas

export interface Serie {
  id: string;
  nombre: string;
  valores: (number | null)[];
  color: string;
  trazo?: "solido" | "guiones";
}

interface PropsLineas {
  series: Serie[];
  desde: number; // primer índice a dibujar
  etiqueta: (i: number) => string; // texto del mes i para el tooltip
  anio: (i: number) => number;
  esEnero: (i: number) => boolean;
  formato: (v: number) => string;
  titulo: string; // descripción accesible
  banda?: [number, number]; // período elegido, sombreado
  alto?: number;
  leyenda?: boolean;
  porAnio?: number; // puntos por año: 12 en series mensuales, 1 en anuales
  formatoEje?: (v: number) => string;
}

export function Lineas({ series, desde, etiqueta, anio, esEnero, formato, titulo, banda, alto = 170, leyenda, porAnio = 12, formatoEje = formato }: PropsLineas) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [cursor, setCursor] = useState<number | null>(null);
  const n = series[0]?.valores.length ?? 0;
  const etiquetasDirectas = series.length > 1 && series.length <= 4;
  const m = { izq: 44, der: etiquetasDirectas ? 84 : 12, arr: 8, aba: 22 };
  const W = Math.max(ancho, 200);
  const anchoPlot = W - m.izq - m.der;
  const altoPlot = alto - m.arr - m.aba;

  const max = useMemo(() => {
    let x = 0;
    for (const s of series) for (let i = desde; i < n; i++) { const v = s.valores[i]; if (v !== null && v > x) x = v; }
    return x;
  }, [series, desde, n]);
  const ticks = marcasY(max);
  const yMax = ticks[ticks.length - 1] || 1;
  const X = (i: number) => m.izq + ((i - desde) / Math.max(1, n - 1 - desde)) * anchoPlot;
  const Y = (v: number) => m.arr + altoPlot - (v / yMax) * altoPlot;

  const camino = (vs: (number | null)[]) => {
    let d = "", abierto = false;
    for (let i = desde; i < n; i++) {
      const v = vs[i];
      if (v === null) { abierto = false; continue; }
      d += `${abierto ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
      abierto = true;
    }
    return d;
  };

  // Años en el eje X: tantos como quepan con ~44 px entre ellos.
  const pxMes = anchoPlot / Math.max(1, n - 1 - desde);
  const pasoAnios = Math.max(1, Math.ceil(44 / (porAnio * pxMes)));
  const anios: number[] = [];
  for (let i = desde; i < n; i++) if (esEnero(i) && anio(i) % pasoAnios === 0) anios.push(i);

  const finales = series.map((s) => {
    for (let i = n - 1; i >= desde; i--) if (s.valores[i] !== null) return { i, v: s.valores[i]! };
    return null;
  });
  const yEtiquetas = separar(finales.map((f) => (f ? Y(f.v) : m.arr)), 13, m.arr + 4, m.arr + altoPlot);

  const mover = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(desde + ((e.clientX - r.left) / r.width) * (n - 1 - desde));
    setCursor(Math.min(n - 1, Math.max(desde, i)));
  };

  return (
    <div className="grafico" ref={ref}>
      {leyenda && series.length > 1 && (
        <ul className="grafico-leyenda">
          {series.map((s) => (
            <li key={s.id}>
              <svg width="18" height="8" aria-hidden="true">
                <line x1="1" y1="4" x2="17" y2="4" stroke={s.color} strokeWidth="2" strokeDasharray={s.trazo === "guiones" ? "4 3" : undefined} />
              </svg>
              {s.nombre}
            </li>
          ))}
        </ul>
      )}
      {ancho > 0 && (
        <svg width={W} height={alto} role="img" aria-label={titulo}>
          {banda && (
            <rect className="grafico-banda" x={X(Math.max(desde, banda[0]))} y={m.arr}
              width={Math.max(2, X(banda[1]) - X(Math.max(desde, banda[0])))} height={altoPlot} />
          )}
          {ticks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? "grafico-base" : "grafico-grilla"} x1={m.izq} x2={m.izq + anchoPlot} y1={Y(t)} y2={Y(t)} />
              <text className="grafico-eje" x={m.izq - 6} y={Y(t)} dy="0.32em" textAnchor="end">{formatoEje(t)}</text>
            </g>
          ))}
          {anios.map((i) => (
            <text key={i} className="grafico-eje" x={X(i)} y={alto - 6} textAnchor="middle">{anio(i)}</text>
          ))}
          {series.map((s) => (
            <path key={s.id} d={camino(s.valores)} fill="none" stroke={s.color} strokeWidth="2"
              strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.trazo === "guiones" ? "5 4" : undefined} />
          ))}
          {etiquetasDirectas && series.map((s, k) => finales[k] && (
            <text key={s.id} className="grafico-etiqueta" x={m.izq + anchoPlot + 6} y={yEtiquetas[k]} dy="0.32em">
              {s.nombre.length > 12 ? `${s.nombre.slice(0, 11)}…` : s.nombre}
            </text>
          ))}
          {cursor !== null && (
            <g>
              <line className="grafico-cursor" x1={X(cursor)} x2={X(cursor)} y1={m.arr} y2={m.arr + altoPlot} />
              {series.map((s) => s.valores[cursor] !== null && (
                <circle key={s.id} cx={X(cursor)} cy={Y(s.valores[cursor]!)} r="4" fill={s.color} className="grafico-punto" />
              ))}
            </g>
          )}
          <rect x={m.izq} y={0} width={anchoPlot} height={alto} fill="transparent"
            onPointerMove={mover} onPointerLeave={() => setCursor(null)} />
        </svg>
      )}
      {cursor !== null && (
        <div className="grafico-tip" role="status"
          style={{ left: Math.min(X(cursor) + 10, W - 170), top: 4 }}>
          <strong>{etiqueta(cursor)}</strong>
          {series.map((s) => (
            <span key={s.id}>
              {series.length > 1 && <i style={{ background: s.color }} />}
              {series.length > 1 ? `${s.nombre}: ` : ""}{s.valores[cursor] === null ? "sin dato" : formato(s.valores[cursor]!)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- barras

export interface Barra {
  clave: string;
  nombre: string;
  valor: number;
  texto: string; // valor formateado que se muestra al lado
  destacada?: boolean;
}

/** Barras horizontales con nombre y valor sobre cada barra; la destacada va en el color del dato. */
export function Barras({ items, titulo }: { items: Barra[]; titulo: string }) {
  const max = Math.max(...items.map((x) => x.valor), 1e-9);
  return (
    <ul className="barras" aria-label={titulo}>
      {items.map((x) => (
        <li key={x.clave} className={x.destacada ? "destacada" : undefined}>
          <span className="barras-nombre">{x.nombre}</span>
          <span className="barras-valor">{x.texto}</span>
          <span className="barras-pista" aria-hidden="true"><i style={{ width: `${(x.valor / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- barras divergentes

export interface FilaEscala {
  clave: string;
  nombre: string;
  partes: (number | null)[]; // por categoría de la escala, en %
  atenuadas: boolean[]; // estimación poco o no fiable
  detalle: (i: number) => string; // texto de la categoría i para el tooltip
  resumen: string;
}

/** Barras apiladas centradas en la categoría neutra (escala tipo Likert). Los porcentajes no se normalizan:
 * lo que falta para 100 % es "no sabe o no responde". */
export function BarrasDivergentes({ filas, escala, colores, titulo }: { filas: FilaEscala[]; escala: string[]; colores: string[]; titulo: string }) {
  const [activo, setActivo] = useState<{ fila: string; i: number } | null>(null);
  const centro = (escala.length - 1) / 2;
  const izq = (p: (number | null)[]) => p.reduce<number>((s, v, i) => s + (i < centro ? v ?? 0 : i === centro ? (v ?? 0) / 2 : 0), 0);
  const der = (p: (number | null)[]) => p.reduce<number>((s, v, i) => s + (i > centro ? v ?? 0 : i === centro ? (v ?? 0) / 2 : 0), 0);
  const maxIzq = Math.max(...filas.map((f) => izq(f.partes)), 1);
  const total = maxIzq + Math.max(...filas.map((f) => der(f.partes)), 1);
  return (
    <div className="divergentes">
      <ul className="divergentes-leyenda" aria-hidden="true">
        {escala.map((e, i) => <li key={e}><i style={{ background: colores[i] }} />{e}</li>)}
      </ul>
      <ul className="divergentes-filas" aria-label={titulo}>
        {filas.map((f) => {
          let x = ((maxIzq - izq(f.partes)) / total) * 100;
          const act = activo?.fila === f.clave ? activo.i : null;
          return (
            <li key={f.clave}>
              <span className="divergentes-nombre">{f.nombre}</span>
              <span className="divergentes-resumen">{f.resumen}</span>
              <span className="divergentes-pista" onPointerLeave={() => setActivo(null)}>
                <span className="divergentes-centro" style={{ left: `${(maxIzq / total) * 100}%` }} />
                {f.partes.map((v, i) => {
                  const w = ((v ?? 0) / total) * 100;
                  const el = (
                    <i key={i} style={{ left: `${x}%`, width: `${w}%`, background: colores[i], opacity: f.atenuadas[i] ? 0.4 : 1 }}
                      className={act === i ? "activo" : undefined}
                      onPointerEnter={() => setActivo({ fila: f.clave, i })} />
                  );
                  x += w;
                  return el;
                })}
              </span>
              {act !== null && <span className="divergentes-tip" role="status">{f.detalle(act)}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- dispersión

export interface Punto {
  id: number;
  x: number;
  y: number;
  yInf: number | null;
  ySup: number | null;
  hueco: boolean; // estimación poco o no fiable
  nombre: string;
}

interface PropsDispersion {
  puntos: Punto[];
  xRef: number; // referencia (país) en cada eje
  yRef: number;
  color: string;
  ejeX: string;
  ejeY: string;
  formatoX: (v: number) => string;
  formatoY: (v: number) => string;
  cuadrantes: [string, string, string, string]; // arriba-izq, arriba-der, abajo-izq, abajo-der
  seleccion: number | null;
  onElegir: (id: number) => void;
  tip: (p: Punto) => ReactNode;
  titulo: string;
}

/** Eje X logarítmico (las tasas comunales varían en órdenes de magnitud) y eje Y lineal desde 0. */
export function Dispersion(p: PropsDispersion) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [activo, setActivo] = useState<Punto | null>(null);
  const W = Math.max(ancho, 280);
  const H = Math.min(520, Math.max(320, Math.round(W * 0.62)));
  const m = { izq: 48, der: 16, arr: 12, aba: 40 };
  const ap = W - m.izq - m.der, hp = H - m.arr - m.aba;

  const xs = p.puntos.map((q) => q.x).filter((x) => x > 0);
  const x0 = Math.min(...xs, p.xRef) / 1.25, x1 = Math.max(...xs, p.xRef) * 1.25;
  const ticksY = marcasY(Math.max(...p.puntos.map((q) => q.ySup ?? q.y), p.yRef));
  const yMax = ticksY[ticksY.length - 1] || 1;
  const X = (v: number) => m.izq + ((Math.log(Math.max(v, x0)) - Math.log(x0)) / (Math.log(x1) - Math.log(x0))) * ap;
  const Y = (v: number) => m.arr + hp - (v / yMax) * hp;
  const ticksX: number[] = [];
  for (let e = Math.floor(Math.log10(x0)); e <= Math.ceil(Math.log10(x1)); e++)
    for (const k of [1, 2, 5]) { const v = k * 10 ** e; if (v >= x0 && v <= x1) ticksX.push(v); }

  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let mejor: Punto | null = null, d = 24 * 24;
    for (const q of p.puntos) {
      const dd = (X(q.x) - mx) ** 2 + (Y(q.y) - my) ** 2;
      if (dd < d) { d = dd; mejor = q; }
    }
    setActivo(mejor);
  };
  const sel = p.puntos.find((q) => q.id === p.seleccion);
  const resaltados = [sel, activo].filter((q, i, a): q is Punto => !!q && a.indexOf(q) === i);

  return (
    <div className="grafico dispersion" ref={ref}>
      {ancho > 0 && (
        <svg width={W} height={H} role="img" aria-label={p.titulo} onPointerMove={mover}
          onPointerLeave={() => setActivo(null)} onClick={() => activo && p.onElegir(activo.id)}
          style={{ cursor: activo ? "pointer" : undefined }}>
          {ticksY.map((t) => (
            <g key={t}>
              <line className={t === 0 ? "grafico-base" : "grafico-grilla"} x1={m.izq} x2={m.izq + ap} y1={Y(t)} y2={Y(t)} />
              <text className="grafico-eje" x={m.izq - 6} y={Y(t)} dy="0.32em" textAnchor="end">{p.formatoY(t)}</text>
            </g>
          ))}
          {ticksX.map((t) => (
            <g key={t}>
              <line className="grafico-grilla" x1={X(t)} x2={X(t)} y1={m.arr} y2={m.arr + hp} />
              <text className="grafico-eje" x={X(t)} y={m.arr + hp + 16} textAnchor="middle">{p.formatoX(t)}</text>
            </g>
          ))}
          <text className="grafico-titulo-eje" x={m.izq + ap} y={H - 4} textAnchor="end">{p.ejeX}</text>
          <text className="grafico-titulo-eje" x={m.izq + 4} y={m.arr + 12}>{p.ejeY}</text>

          {/* Referencias del país y cuadrantes */}
          <line className="grafico-ref" x1={X(p.xRef)} x2={X(p.xRef)} y1={m.arr} y2={m.arr + hp} />
          <line className="grafico-ref" x1={m.izq} x2={m.izq + ap} y1={Y(p.yRef)} y2={Y(p.yRef)} />
          <text className="grafico-ref-texto" x={X(p.xRef) + 4} y={m.arr + hp - 6}>País {p.formatoX(p.xRef)}</text>
          <text className="grafico-ref-texto" x={m.izq + ap - 4} y={Y(p.yRef) - 5} textAnchor="end">País {p.formatoY(p.yRef)}</text>
          <text className="grafico-cuadrante" x={m.izq + 6} y={m.arr + 30}>{p.cuadrantes[0]}</text>
          <text className="grafico-cuadrante" x={m.izq + ap - 6} y={m.arr + 30} textAnchor="end">{p.cuadrantes[1]}</text>
          <text className="grafico-cuadrante" x={m.izq + 6} y={m.arr + hp - 22}>{p.cuadrantes[2]}</text>
          <text className="grafico-cuadrante" x={m.izq + ap - 6} y={m.arr + hp - 22} textAnchor="end">{p.cuadrantes[3]}</text>

          {p.puntos.map((q) => (
            <circle key={q.id} cx={X(q.x)} cy={Y(q.y)} r="4.5"
              className={q.hueco ? "punto-hueco" : "punto"} style={{ ["--c" as string]: p.color }} />
          ))}
          {resaltados.map((q) => (
            <g key={`r${q.id}`}>
              {q.yInf !== null && q.ySup !== null && (
                <line className="grafico-ic" x1={X(q.x)} x2={X(q.x)} y1={Y(q.yInf)} y2={Y(q.ySup)} />
              )}
              <circle cx={X(q.x)} cy={Y(q.y)} r="7" className="punto-sel" />
              <text className="grafico-etiqueta" x={X(q.x) + (X(q.x) > m.izq + ap - 120 ? -11 : 11)} y={Y(q.y)} dy="0.32em"
                textAnchor={X(q.x) > m.izq + ap - 120 ? "end" : "start"}>{q.nombre}</text>
            </g>
          ))}
        </svg>
      )}
      {activo && (
        <div className="grafico-tip" role="status"
          style={{ left: Math.min(X(activo.x) + 14, W - 230), top: Math.max(0, Y(activo.y) - 20) }}>
          {p.tip(activo)}
        </div>
      )}
    </div>
  );
}
