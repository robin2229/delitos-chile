// Descarga de gráficos y del mapa como PNG con título, fuente y crédito, para que la autoría viaje con la imagen.
import { toCanvas } from "html-to-image";
import { firmarPng } from "./autoriaPng";
import type { Tema } from "./colores";
import { autoria, LICENCIA, SITIO } from "./credito";

export interface EntradaLeyenda {
  color: string;
  texto: string;
  rayado?: boolean;
  atenuado?: boolean;
}

export interface Imagen {
  titulo: string;
  subtitulo?: string;
  fuente: string; // "Fuente: …"
  archivo: string; // sin extensión
  tema: Tema;
  leyenda?: { titulo: string; entradas: EntradaLeyenda[] }; // solo el mapa: se dibuja aparte
}

/** Nombre de archivo sin tildes ni espacios. */
export const nombreArchivo = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const ESCALA = 2; // píxeles por punto: nítido en pantallas densas y al imprimir
export const TINTAS: Record<Tema, { fondo: string; tinta: string; tinta2: string; linea: string }> = {
  claro: { fondo: "#ffffff", tinta: "#16191d", tinta2: "#59616a", linea: "#d5d9dc" },
  oscuro: { fondo: "#1b1e22", tinta: "#f1f3f4", tinta2: "#a3aab2", linea: "#343940" },
};
export const FAMILIA = '"Atkinson Hyperlegible", system-ui, sans-serif';

const ANCHO_EXPORTE = 600; // px CSS: los gráficos de la ficha son angostos; al exportar se dibujan a este ancho
const PROPIEDADES_SVG = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "opacity",
  "stroke-linejoin", "stroke-linecap", "paint-order", "font-family", "font-size", "font-weight", "text-anchor", "dominant-baseline"];
const cuadro = () => new Promise((r) => requestAnimationFrame(() => r(null)));

/** Imagen de un nodo del DOM (gráficos SVG o HTML). Los elementos con clase "no-exportar" se omiten.
 *  `ancho` (px CSS) lo redibuja a esa medida; sin él, solo se ensancha si es más angosto que ANCHO_EXPORTE. */
export async function capturarNodo(nodo: HTMLElement, tema: Tema, ancho?: number): Promise<HTMLCanvasElement> {
  const anchoAntes = nodo.style.width;
  const ensanchar = ancho !== undefined || nodo.clientWidth < ANCHO_EXPORTE;
  const estilos: [Element, string | null][] = [];
  try {
    if (ensanchar) {
      nodo.style.width = `${ancho ?? ANCHO_EXPORTE}px`;
      // Los gráficos miden su ancho con ResizeObserver y se vuelven a dibujar.
      await cuadro(); await cuadro(); await cuadro();
    }
    // html-to-image no siempre traslada a los SVG los estilos que vienen de clases CSS: se fijan en línea.
    for (const el of nodo.querySelectorAll("svg *")) {
      const cs = getComputedStyle(el);
      estilos.push([el, el.getAttribute("style")]);
      const linea = PROPIEDADES_SVG.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
      el.setAttribute("style", `${el.getAttribute("style") ?? ""};${linea}`);
    }
    return await toCanvas(nodo, {
      pixelRatio: ESCALA,
      backgroundColor: TINTAS[tema].fondo,
      filter: (n) => !(n instanceof HTMLElement && n.classList.contains("no-exportar")),
    });
  } finally {
    for (const [el, st] of estilos) st === null ? el.removeAttribute("style") : el.setAttribute("style", st);
    if (ensanchar) nodo.style.width = anchoAntes;
  }
}

/** Parte un texto en líneas que caben en `ancho`. */
export function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const out: string[] = [];
  let actual = "";
  for (const p of texto.split(/\s+/)) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width > ancho && actual) {
      out.push(actual);
      actual = p;
    } else actual = prueba;
  }
  if (actual) out.push(actual);
  return out;
}

const fuenteCss = (px: number, peso = 400) => `${peso} ${px * ESCALA}px ${FAMILIA}`;

export function rayar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.lineWidth = 1.5 * ESCALA;
  for (let d = -h; d < w + h; d += 6 * ESCALA) {
    ctx.strokeStyle = "rgba(20,22,26,0.8)";
    ctx.beginPath(); ctx.moveTo(x + d, y + h); ctx.lineTo(x + d + h, y); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath(); ctx.moveTo(x + d + 1.5 * ESCALA, y + h); ctx.lineTo(x + d + h + 1.5 * ESCALA, y); ctx.stroke();
  }
  ctx.restore();
}

/** PNG del lienzo con autor, licencia y enlace de origen en los metadatos. */
export async function aPngFirmado(c: HTMLCanvasElement, op: { titulo: string; subtitulo?: string; fuente: string }) {
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("No se pudo generar la imagen");
  return firmarPng(new Uint8Array(await blob.arrayBuffer()), {
    titulo: op.subtitulo ? `${op.titulo}. ${op.subtitulo}` : op.titulo,
    descripcion: op.fuente,
    autor: autoria(),
    derechos: `© ${new Date().getFullYear()} ${autoria()}. Licencia ${LICENCIA.nombre}: se puede reutilizar citando la fuente. ${SITIO}`,
    licencia: LICENCIA.url,
    origen: `${SITIO}/${location.hash}`,
    fecha: new Date().toISOString(),
  });
}

/** Arma la imagen final (título, gráfico, leyenda del mapa, fuente y crédito) y la descarga. */
export async function descargarImagen(grafico: HTMLCanvasElement, op: Imagen): Promise<void> {
  await document.fonts?.ready;
  const t = TINTAS[op.tema];
  const m = 24 * ESCALA; // margen
  const W = Math.max(grafico.width + 2 * m, 640 * ESCALA);
  const anchoTexto = W - 2 * m;
  const medir = document.createElement("canvas").getContext("2d")!;

  medir.font = fuenteCss(20, 700);
  const tit = lineas(medir, op.titulo, anchoTexto);
  medir.font = fuenteCss(14);
  const sub = op.subtitulo ? lineas(medir, op.subtitulo, anchoTexto) : [];
  medir.font = fuenteCss(12);
  const pie = [
    ...lineas(medir, op.fuente, anchoTexto),
    ...lineas(medir, `${autoria()}. Licencia ${LICENCIA.nombre}. ${SITIO.replace(/^https:\/\//, "")}`, anchoTexto),
  ];

  const altoTit = tit.length * 26 * ESCALA + sub.length * 20 * ESCALA;
  const altoPie = pie.length * 17 * ESCALA;
  const H = m + altoTit + 12 * ESCALA + grafico.height + 14 * ESCALA + altoPie + m;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = t.fondo;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";

  let y = m;
  ctx.fillStyle = t.tinta;
  ctx.font = fuenteCss(20, 700);
  for (const l of tit) { ctx.fillText(l, m, y); y += 26 * ESCALA; }
  ctx.fillStyle = t.tinta2;
  ctx.font = fuenteCss(14);
  for (const l of sub) { ctx.fillText(l, m, y); y += 20 * ESCALA; }
  y += 12 * ESCALA;

  const xg = (W - grafico.width) / 2;
  ctx.drawImage(grafico, xg, y);
  if (op.leyenda) dibujarLeyenda(ctx, op.leyenda, xg + 12 * ESCALA, y + grafico.height - 12 * ESCALA, t);
  y += grafico.height + 14 * ESCALA;

  ctx.fillStyle = t.linea;
  ctx.fillRect(m, y - 7 * ESCALA, anchoTexto, ESCALA / 2);
  ctx.fillStyle = t.tinta2;
  ctx.font = fuenteCss(12);
  for (const l of pie) { ctx.fillText(l, m, y); y += 17 * ESCALA; }

  const firmado = await aPngFirmado(c, op);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([firmado], { type: "image/png" }));
  a.download = `${op.archivo}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Leyenda del mapa en la esquina inferior izquierda, con fondo para que se lea sobre el mapa. */
function dibujarLeyenda(ctx: CanvasRenderingContext2D, l: NonNullable<Imagen["leyenda"]>, x: number, abajo: number, t: (typeof TINTAS)[Tema]) {
  const fila = 17 * ESCALA, p = 10 * ESCALA, sw = 22 * ESCALA, sh = 11 * ESCALA;
  ctx.font = fuenteCss(12, 700);
  let ancho = ctx.measureText(l.titulo).width;
  ctx.font = fuenteCss(12);
  for (const e of l.entradas) ancho = Math.max(ancho, sw + 8 * ESCALA + ctx.measureText(e.texto).width);
  const alto = p * 2 + fila * (l.entradas.length + 1);
  const y0 = abajo - alto;
  ctx.fillStyle = t.fondo;
  ctx.globalAlpha = 0.94;
  ctx.fillRect(x, y0, ancho + 2 * p, alto);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = t.linea;
  ctx.lineWidth = ESCALA / 2;
  ctx.strokeRect(x, y0, ancho + 2 * p, alto);
  let y = y0 + p;
  ctx.fillStyle = t.tinta;
  ctx.font = fuenteCss(12, 700);
  ctx.fillText(l.titulo, x + p, y);
  y += fila;
  ctx.font = fuenteCss(12);
  for (const e of l.entradas) {
    ctx.globalAlpha = e.atenuado ? 0.4 : 1;
    ctx.fillStyle = e.color;
    ctx.fillRect(x + p, y + 2 * ESCALA, sw, sh);
    ctx.globalAlpha = 1;
    if (e.rayado) rayar(ctx, x + p, y + 2 * ESCALA, sw, sh);
    ctx.fillStyle = t.tinta;
    ctx.fillText(e.texto, x + p + sw + 8 * ESCALA, y);
    y += fila;
  }
}
