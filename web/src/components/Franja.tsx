import type { Metrica, Valor } from "../calc";
import type { Region } from "../data";
import * as fmt from "../formato";

interface Props {
  regiones: Region[]; // orden norte → sur
  valores: Map<number, Valor>;
  metrica: Metrica;
  seleccion: number | null;
  onRegion: (cut: number) => void;
  onLugar: (cut: number) => void; // islas y Antártica
}

/** Chile de norte a sur: cada región con una barra de su valor. Sirve para navegar y como perfil del país. */
export default function Franja({ regiones, valores, metrica, seleccion, onRegion, onLugar }: Props) {
  const v = (cut: number) => {
    const x = valores.get(cut);
    if (!x) return null;
    return metrica === "casos" ? x.casos : metrica === "tasa" ? x.tasa : x.variacion;
  };
  const xs = regiones.map((r) => v(r.cut)).filter((x): x is number => x !== null);
  const max = Math.max(...xs.map(Math.abs), 1e-9);
  const divergente = metrica === "variacion";

  return (
    <nav className="franja" aria-label="Regiones de norte a sur">
      <ol>
        {regiones.map((r) => {
          const x = v(r.cut);
          const ancho = x === null ? 0 : (Math.abs(x) / max) * (divergente ? 50 : 100);
          return (
            <li key={r.cut}>
              <button type="button" aria-current={seleccion === r.cut ? "true" : undefined} onClick={() => onRegion(r.cut)}>
                <span className="franja-nombre">{r.corto}</span>
                <span className="franja-valor">{fmt.valor(metrica, x)}</span>
                <span className={`franja-barra${divergente ? " div" : ""}`} aria-hidden="true">
                  <i
                    className={divergente && x !== null && x < 0 ? "baja" : divergente ? "alza" : ""}
                    style={divergente ? { width: `${ancho}%`, [x !== null && x < 0 ? "right" : "left"]: "50%" } : { width: `${ancho}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="franja-lugares">
        <span>Ir a</span>
        <button type="button" onClick={() => onLugar(5201)}>Isla de Pascua</button>
        <button type="button" onClick={() => onLugar(5104)}>Juan Fernández</button>
        <button type="button" onClick={() => onLugar(12202)}>Antártica</button>
        <button type="button" onClick={() => onLugar(0)}>Todo Chile</button>
      </p>
    </nav>
  );
}
