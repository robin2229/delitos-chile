import { useEffect, useRef, useState } from "react";
import { enlacesCompartir } from "../compartir";

interface Props {
  texto: string; // qué se está viendo, p. ej. "Todos los robos en Ñuñoa, oct 2025 – sep 2026"
  url: () => string; // enlace a la vista actual (se calcula al abrir)
  historia?: () => Promise<File>; // imagen vertical de la vista actual; sin ella no se ofrece Instagram
}

/** Botón de la cabecera: comparte la vista exacta que se tiene en pantalla (filtros y territorio van en el enlace). */
export default function Compartir({ texto, url, historia }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [copia, setCopia] = useState<"" | "ok" | "error">("");
  const [estadoHist, setEstadoHist] = useState<"" | "generando" | "error">("");
  const [imagen, setImagen] = useState<{ archivo: File; src: string } | null>(null);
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

  useEffect(() => () => { if (imagen) URL.revokeObjectURL(imagen.src); }, [imagen]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setCopia("ok");
    } catch {
      setCopia("error");
    }
  };

  const preparar = async () => {
    if (!historia || estadoHist === "generando") return;
    setEstadoHist("generando");
    try {
      const archivo = await historia();
      setImagen({ archivo, src: URL.createObjectURL(archivo) });
      setEstadoHist("");
    } catch {
      setEstadoHist("error");
    }
  };

  // La imagen ya está lista cuando se toca este botón: los navegadores solo abren el menú de compartir
  // como respuesta inmediata a un toque. Cancelar el menú también rechaza la promesa, y no es un error.
  const enviar = () => { if (imagen) navigator.share({ files: [imagen.archivo] }).catch(() => {}); };
  const enCelular = !!imagen && window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [imagen.archivo] });

  const botonCopiar = (
    <button type="button" onClick={copiar}>{copia === "ok" ? "Enlace copiado" : "Copiar enlace"}</button>
  );

  return (
    <div className="compartir" ref={caja}
      onBlur={(ev) => { if (ev.relatedTarget && !caja.current?.contains(ev.relatedTarget as Node)) setAbierto(false); }}>
      <button ref={boton} type="button" className="tema" aria-expanded={abierto} aria-controls="menu-compartir"
        onClick={() => { setCopia(""); setEstadoHist(""); setImagen(null); setAbierto(!abierto); }}>
        Compartir
      </button>
      {abierto && (
        <div className="compartir-menu" id="menu-compartir">
          {imagen ? (
            <>
              <img className="compartir-previa" src={imagen.src} alt={`Vista previa de la historia: ${texto}`} />
              <p>
                {enCelular
                  ? "Elige Instagram en el menú y luego Historia."
                  : "Instagram publica historias desde el celular: descarga la imagen y pásala al teléfono, o abre este sitio ahí."}
                {" "}Para que la historia lleve al sitio, copia el enlace y pégalo con el sticker Enlace.
              </p>
              <ul>
                {enCelular && <li><button type="button" autoFocus onClick={enviar}>Abrir menú para elegir Instagram</button></li>}
                <li><a href={imagen.src} download={imagen.archivo.name}>Descargar imagen</a></li>
                <li>{botonCopiar}</li>
                <li><button type="button" autoFocus={!enCelular} onClick={() => setImagen(null)}>Volver</button></li>
              </ul>
            </>
          ) : (
            <>
              <p>{texto}</p>
              <ul>
                {enlacesCompartir(texto, url()).slice(0, 1).map((e) => <Red key={e.nombre} {...e} alIr={() => setAbierto(false)} />)}
                {historia && (
                  <li>
                    <button type="button" onClick={preparar} aria-busy={estadoHist === "generando"}>
                      {estadoHist === "generando" ? "Preparando historia…" : estadoHist === "error" ? "No se pudo; reintentar" : "Historia de Instagram"}
                    </button>
                  </li>
                )}
                {enlacesCompartir(texto, url()).slice(1).map((e) => <Red key={e.nombre} {...e} alIr={() => setAbierto(false)} />)}
                <li>{botonCopiar}</li>
              </ul>
            </>
          )}
          {copia === "error" && (
            <label>Copia el enlace a mano<input readOnly value={url()} onFocus={(ev) => ev.target.select()} /></label>
          )}
          <span className="visualmente-oculto" role="status">
            {copia === "ok" ? "Enlace copiado" : imagen ? "Imagen para la historia lista" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

function Red({ nombre, href, alIr }: { nombre: string; href: string; alIr: () => void }) {
  return <li><a href={href} target="_blank" rel="noopener noreferrer" onClick={alIr}>{nombre}</a></li>;
}
