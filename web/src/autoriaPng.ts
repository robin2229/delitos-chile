// Autoría dentro del archivo PNG: textos estándar (iTXt) y un paquete XMP, que es lo que leen Photoshop, Bridge,
// Vista Previa y los visores de metadatos. No impide copiar la imagen y se pierde si alguien le saca una captura
// de pantalla o la sube a una red que borra los metadatos; por eso el crédito también va dibujado en la imagen.

export interface Autoria {
  titulo: string;
  descripcion: string;
  autor: string;
  derechos: string;
  licencia: string; // URL
  origen: string; // URL de la vista desde la que se descargó
  fecha: string; // ISO
}

const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = TABLA_CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Bloque iTXt (texto UTF-8 sin comprimir): clave, 0, sin compresión, método 0, idioma vacío, clave traducida vacía. */
function bloqueTexto(clave: string, texto: string): Uint8Array {
  const cod = new TextEncoder();
  const cuerpo = cod.encode(`iTXt${clave}\0\0\0\0\0${texto}`); // tipo + datos: es lo que cubre el CRC
  const b = new Uint8Array(cuerpo.length + 8);
  const v = new DataView(b.buffer);
  v.setUint32(0, cuerpo.length - 4);
  b.set(cuerpo, 4);
  v.setUint32(cuerpo.length + 4, crc32(cuerpo));
  return b;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function xmp(a: Autoria): string {
  const alt = (t: string) => `<rdf:Alt><rdf:li xml:lang="x-default">${xml(t)}</rdf:li></rdf:Alt>`;
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:cc="http://creativecommons.org/ns#" photoshop:Credit="${xml(a.autor)}" photoshop:Source="${xml(a.origen)}" photoshop:DateCreated="${xml(a.fecha)}" xmpRights:Marked="True" xmpRights:WebStatement="${xml(a.licencia)}">
<dc:title>${alt(a.titulo)}</dc:title>
<dc:description>${alt(a.descripcion)}</dc:description>
<dc:creator><rdf:Seq><rdf:li>${xml(a.autor)}</rdf:li></rdf:Seq></dc:creator>
<dc:rights>${alt(a.derechos)}</dc:rights>
<cc:license rdf:resource="${xml(a.licencia)}"/>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`;
}

const FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FIN_IHDR = 33; // firma (8) + largo, tipo, datos y CRC de IHDR (25): los textos van justo después

/** Devuelve el mismo PNG con la autoría agregada. Los píxeles no cambian. */
export function firmarPng(png: Uint8Array, a: Autoria): Uint8Array<ArrayBuffer> {
  if (FIRMA.some((x, i) => png[i] !== x)) throw new Error("firmarPng: no es un PNG");
  const bloques = [
    bloqueTexto("Title", a.titulo),
    bloqueTexto("Author", a.autor),
    bloqueTexto("Description", a.descripcion),
    bloqueTexto("Copyright", a.derechos),
    bloqueTexto("Source", a.origen),
    bloqueTexto("Creation Time", a.fecha),
    bloqueTexto("XML:com.adobe.xmp", xmp(a)),
  ];
  const r = new Uint8Array(png.length + bloques.reduce((n, b) => n + b.length, 0));
  r.set(png.subarray(0, FIN_IHDR));
  let i = FIN_IHDR;
  for (const b of bloques) { r.set(b, i); i += b.length; }
  r.set(png.subarray(FIN_IHDR), i);
  return r;
}
