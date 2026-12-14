// Envoltorio de un gráfico con un botón que lo descarga como PNG con título, fuente y crédito.
import { useRef, useState, type ReactNode } from "react";
import type { Tema } from "../colores";
import { capturarNodo, descargarImagen, nombreArchivo } from "../imagen";

interface Props {
  titulo: string;
  subtitulo?: string;
  fuente: string;
  tema: Tema;
  children: ReactNode;
}

export const FUENTE_CEAD = "Fuente: casos policiales del CEAD (Subsecretaría de Prevención del Delito); población proyectada por el INE.";
export const fuenteEnusc = (anio: number) => `Fuente: Encuesta Nacional Urbana de Seguridad Ciudadana (ENUSC) ${anio}, INE.`;

export default function Descargable({ titulo, subtitulo, fuente, tema, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"" | "generando" | "error">("");

  const bajar = async () => {
    if (!ref.current || estado === "generando") return;
    setEstado("generando");
    try {
      const lienzo = await capturarNodo(ref.current, tema);
      await descargarImagen(lienzo, { titulo, subtitulo, fuente, tema, archivo: nombreArchivo(`${titulo} ${subtitulo ?? ""}`) });
      setEstado("");
    } catch {
      setEstado("error");
    }
  };

  return (
    <div className="descargable">
      <button type="button" className="boton-imagen" onClick={bajar} disabled={estado === "generando"}
        title="Descarga este gráfico como imagen PNG, con título, fuente y crédito">
        {estado === "generando" ? "Generando…" : estado === "error" ? "No se pudo; reintentar" : "Descargar imagen"}
      </button>
      <div ref={ref}>{children}</div>
    </div>
  );
}
