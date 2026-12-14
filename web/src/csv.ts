// CSV para Excel en español: separador ";", coma decimal y BOM para que abra con tildes.

export type Celda = string | number | null | undefined;

const nf = new Intl.NumberFormat("es-CL", { useGrouping: false, maximumFractionDigits: 4 });

function celda(v: Celda): string {
  if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return "";
  const s = typeof v === "number" ? nf.format(v) : v;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function aCsv(encabezados: string[], filas: Celda[][]): string {
  return [encabezados, ...filas].map((f) => f.map(celda).join(";")).join("\r\n");
}

export function descargarCsv(nombre: string, encabezados: string[], filas: Celda[][]): void {
  const blob = new Blob(["﻿", aCsv(encabezados, filas)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre.endsWith(".csv") ? nombre : `${nombre}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Cada vista registra cómo exportar lo que muestra; el botón "Descargar CSV" lo llama al pulsarlo. */
export type Exportador = () => { nombre: string; encabezados: string[]; filas: Celda[][] };
export type RefExportador = { current: Exportador | null };
