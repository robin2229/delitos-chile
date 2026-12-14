import { useId, useMemo, useState } from "react";
import type { EntradaBusqueda } from "../data";
import { buscar } from "../search";

interface Props {
  entradas: EntradaBusqueda[];
  onElegir: (e: EntradaBusqueda) => void;
  placeholder?: string;
  limpiar?: boolean; // vaciar el campo después de elegir (para agregar varios)
}

/** Combobox accesible: flechas para moverse, Enter para elegir, Escape para cerrar. */
export default function Buscador({ entradas, onElegir, placeholder = "Buscar región o comuna", limpiar }: Props) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const id = useId();
  const res = useMemo(() => buscar(q, entradas), [q, entradas]);
  const mostrar = abierto && q.trim().length > 0;

  const elegir = (e: EntradaBusqueda) => {
    onElegir(e);
    setQ(limpiar ? "" : e.nombre);
    setAbierto(false);
  };

  return (
    <div className="buscador">
      <label htmlFor={`${id}-q`} className="visualmente-oculto">{placeholder}</label>
      <input
        id={`${id}-q`}
        type="search"
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={mostrar}
        aria-controls={`${id}-lista`}
        aria-activedescendant={mostrar && res[activo] ? `${id}-${activo}` : undefined}
        value={q}
        onChange={(e) => { setQ(e.target.value); setActivo(0); setAbierto(true); }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setTimeout(() => setAbierto(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActivo((a) => Math.min(a + 1, res.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && res[activo]) { e.preventDefault(); elegir(res[activo]); }
          else if (e.key === "Escape") setAbierto(false);
        }}
      />
      {mostrar && (
        <ul id={`${id}-lista`} role="listbox" className="buscador-lista">
          {res.length === 0 && <li className="buscador-vacio">No hay regiones ni comunas con ese nombre.</li>}
          {res.map((e, i) => (
            <li
              key={`${e.tipo}${e.cut}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === activo}
              onMouseDown={(ev) => { ev.preventDefault(); elegir(e); }}
              onMouseEnter={() => setActivo(i)}
            >
              <span>{e.nombre}</span>
              <span className="buscador-tipo">{e.tipo === "region" ? "Región" : e.region}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
