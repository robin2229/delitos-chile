// Búsqueda de regiones y comunas, tolerante a tildes y a errores de tipeo menores.
import type { EntradaBusqueda } from "./data";

/** Misma normalización que etl/lib.py:norm (sin tildes, minúsculas, solo letras y dígitos). */
export function norm(s: string): string {
  return s
    .replace(/['’´`]/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Distancia de Levenshtein acotada: devuelve max+1 si se pasa del máximo. */
function distancia(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let minFila = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      minFila = Math.min(minFila, cur[j]);
    }
    if (minFila > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Puntaje (menor = mejor) o null si no calza. */
function puntaje(q: string, e: EntradaBusqueda): number | null {
  const n = e.n;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const palabras = n.split(" ");
  if (palabras.some((p) => p.startsWith(q))) return 2;
  if (n.includes(q)) return 3;
  // Errores de tipeo: compara contra el inicio del nombre (o cada palabra) del mismo largo.
  const tol = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (tol === 0) return null;
  const cands = [n.slice(0, q.length), ...palabras.map((p) => p.slice(0, q.length)), n];
  const d = Math.min(...cands.map((c) => distancia(q, c, tol)));
  return d <= tol ? 4 + d : null;
}

export function buscar(q: string, entradas: EntradaBusqueda[], limite = 8): EntradaBusqueda[] {
  const nq = norm(q);
  if (!nq) return [];
  return entradas
    .map((e) => ({ e, p: puntaje(nq, e) }))
    .filter((x): x is { e: EntradaBusqueda; p: number } => x.p !== null)
    .sort((a, b) => a.p - b.p || (a.e.tipo === b.e.tipo ? 0 : a.e.tipo === "region" ? -1 : 1) || a.e.nombre.localeCompare(b.e.nombre, "es"))
    .slice(0, limite)
    .map((x) => x.e);
}
