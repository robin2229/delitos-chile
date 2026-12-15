import { useEffect, useRef, useState } from "react";
import { enlacesCompartir } from "../compartir";

interface Props {
  texto: string; // qué se está viendo, p. ej. "Todos los robos en Ñuñoa, oct 2025 – sep 2026"
  url: () => string; // enlace a la vista actual (se calcula al abrir)
}

/** Botón de la cabecera: comparte la vista exacta que se tiene en pantalla (filtros y territorio van en el enlace). */
export default function Compartir({ texto, url }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [copia, setCopia] = useState<"" | "ok" | "error">("");
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const afuera = (ev: PointerEvent) => { if (!caja.current?.contains(ev.target as Node)) setAbierto(false); };
    const escape = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation(); // que no cierre además la ficha
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", afuera);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      document.removeEventListener("keydown", escape, true);
    };
  }, [abierto]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setCopia("ok");
    } catch {
      setCopia("error");
    }
  };

  return (
    <div className="compartir" ref={caja}
      onBlur={(ev) => { if (ev.relatedTarget && !caja.current?.contains(ev.relatedTarget as Node)) setAbierto(false); }}>
      <button ref={boton} type="button" className="tema" aria-expanded={abierto} aria-controls="menu-compartir"
        onClick={() => { setCopia(""); setAbierto(!abierto); }}>
        Compartir
      </button>
      {abierto && (
        <div className="compartir-menu" id="menu-compartir">
          <p>{texto}</p>
          <ul>
            {enlacesCompartir(texto, url()).map((e) => (
              <li key={e.nombre}>
                <a href={e.href} target="_blank" rel="noopener noreferrer" onClick={() => setAbierto(false)}>{e.nombre}</a>
              </li>
            ))}
            <li><button type="button" onClick={copiar}>{copia === "ok" ? "Enlace copiado" : "Copiar enlace"}</button></li>
          </ul>
          {copia === "error" && (
            <label>Copia el enlace a mano<input readOnly value={url()} onFocus={(ev) => ev.target.select()} /></label>
          )}
          <span className="visualmente-oculto" role="status">{copia === "ok" ? "Enlace copiado" : ""}</span>
        </div>
      )}
    </div>
  );
}
