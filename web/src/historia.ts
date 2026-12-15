// Imagen vertical (1080 × 1920) para historias de Instagram. Instagram no recibe historias desde un enlace web:
// en el celular se entrega la imagen al menú de compartir del sistema; en el computador se descarga.
import type { Tema } from "./colores";
import { autoria, SITIO } from "./credito";
import { aPngFirmado, FAMILIA, lineas, rayar, TINTAS, type EntradaLeyenda } from "./imagen";

export interface Historia {
  titulo: string;
  subtitulo?: string;
  destacado?: { valor: string; detalle: string[] }; // cifra grande del territorio elegido
  fuente: string;
  archivo: string;
  tema: Tema;
  grafico: HTMLCanvasElement;
  esMapa: boolean; // el mapa se puede recortar por los lados; un gráfico no
  leyenda?: { titulo: string; entradas: EntradaLeyenda[] };
}

const W = 1080, H = 1920, M = 60;
// Instagram tapa con su interfaz las franjas de arriba y de abajo: ahí no va nada que haya que leer.
const ARRIBA = 250, ABAJO = 1600;

/** Parte del lienzo que se dibuja. El mapa apaisado se recorta al centro; lo demás se muestra completo. */
export function encajar(w: number, h: number, ancho: number, alto: number, recortar: boolean) {
  const prop = ancho / alto;
  if (recortar && w / h > prop) {
    const sw = h * prop;
    return { sx: (w - sw) / 2, sw, dx: 0, dy: 0, dw: ancho, dh: alto };
  }
  const k = Math.min(ancho / w, alto / h);
  return { sx: 0, sw: w, dx: (ancho - w * k) / 2, dy: (alto - h * k) / 2, dw: w * k, dh: h * k };
}

export async function crearHistoria(op: Historia): Promise<File> {
  await document.fonts?.ready;
  const t = TINTAS[op.tema];
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const ancho = W - 2 * M;
  const letra = (px: number, peso = 400) => { ctx.font = `${peso} ${px}px ${FAMILIA}`; };
  const parrafo = (texto: string, y: number, alto: number) => {
    for (const l of lineas(ctx, texto, ancho)) { ctx.fillText(l, M, y); y += alto; }
    return y;
  };
  ctx.fillStyle = t.fondo;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "top";

  // De arriba hacia abajo: título, período y cifra.
  let y = ARRIBA;
  ctx.fillStyle = t.tinta;
  letra(62, 700);
  y = parrafo(op.titulo, y, 70) + 6;
  ctx.fillStyle = t.tinta2;
  letra(34);
  if (op.subtitulo) y = parrafo(op.subtitulo, y, 44);
  if (op.destacado) {
    y += 14;
    ctx.fillStyle = t.tinta;
    letra(112, 700);
    ctx.fillText(op.destacado.valor, M, y);
    const x = M + ctx.measureText(op.destacado.valor).width + 28;
    letra(32);
    ctx.fillStyle = t.tinta2;
    const yd = y + (112 - op.destacado.detalle.length * 40) / 2;
    op.destacado.detalle.forEach((d, i) => ctx.fillText(d, x, yd + i * 40));
    y += 120;
  }
  y += 24;

  // De abajo hacia arriba: dirección, crédito, fuente y leyenda. Lo que sobra al medio es del gráfico.
  letra(24);
  const fuente = lineas(ctx, op.fuente, ancho);
  let b = ABAJO - 44;
  ctx.fillStyle = t.tinta;
  letra(36, 700);
  ctx.fillText(SITIO.replace(/^https:\/\//, ""), M, b);
  b -= 38;
  ctx.fillStyle = t.tinta2;
  letra(26);
  ctx.fillText(`Desarrollado por ${autoria()}`, M, b);
  b -= 12 + fuente.length * 31;
  letra(24);
  fuente.forEach((l, i) => ctx.fillText(l, M, b + i * 31));
  if (op.leyenda) {
    const filas = Math.ceil(op.leyenda.entradas.length / 2);
    b -= 24 + 44 + filas * 38;
    ctx.fillStyle = t.tinta;
    letra(28, 700);
    ctx.fillText(op.leyenda.titulo, M, b);
    letra(26);
    op.leyenda.entradas.forEach((e, i) => {
      const x = M + Math.floor(i / filas) * (ancho / 2), ye = b + 44 + (i % filas) * 38;
      ctx.globalAlpha = e.atenuado ? 0.4 : 1;
      ctx.fillStyle = e.color;
      ctx.fillRect(x, ye + 2, 48, 24);
      ctx.globalAlpha = 1;
      if (e.rayado) rayar(ctx, x, ye + 2, 48, 24);
      ctx.fillStyle = t.tinta;
      ctx.fillText(e.texto, x + 62, ye);
    });
  }
  b -= 24;

  const alto = Math.max(200, b - y);
  const g = encajar(op.grafico.width, op.grafico.height, ancho, alto, op.esMapa);
  ctx.drawImage(op.grafico, g.sx, 0, g.sw, op.grafico.height, M + g.dx, y + g.dy, g.dw, g.dh);

  const png = await aPngFirmado(c, op);
  return new File([png], `${op.archivo}.png`, { type: "image/png" });
}
