/** casos.gz.bin: gzip de los bytes bajos de todo el cubo seguidos de los bytes altos (ver etl/web.py). */
export function rearmarCasos(planos: Uint8Array): Uint16Array {
  if (planos.length % 2) throw new Error("casos.gz.bin: largo impar");
  const n = planos.length / 2;
  const casos = new Uint16Array(n);
  for (let i = 0; i < n; i++) casos[i] = planos[i] | (planos[n + i] << 8);
  return casos;
}

const esGzip = (b: Uint8Array) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

/** Descomprime en el navegador. Si algún intermediario ya lo descomprimió, se usa tal cual. */
export async function decodificarCasos(buf: ArrayBuffer): Promise<Uint16Array> {
  let b = new Uint8Array(buf);
  if (esGzip(b)) {
    const flujo = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));
    b = new Uint8Array(await new Response(flujo).arrayBuffer());
  }
  return rearmarCasos(b);
}
