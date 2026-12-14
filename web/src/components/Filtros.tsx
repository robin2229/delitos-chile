import type { Familia, IndicadorEnusc } from "../data";
import type { Mes } from "../calc";
import type { Estado } from "../url";
import { MESES } from "../formato";
import { anioDe } from "../percepcion";

interface Props {
  catalogo: Familia[];
  indicadores: IndicadorEnusc[];
  inicio: Mes;
  fin: Mes;
  estado: Estado;
  onCambio: (c: Partial<Estado>) => void;
}

const igual = (a: Mes, b: Mes) => a[0] === b[0] && a[1] === b[1];
const restar = ([a, m]: Mes, n: number): Mes => {
  const t = a * 12 + (m - 1) - n;
  return [Math.floor(t / 12), (t % 12) + 1];
};
const antes = (a: Mes, b: Mes) => a[0] * 12 + a[1] < b[0] * 12 + b[1];

/** Períodos rápidos: últimos 12 meses y cada año (el año en curso, hasta el último mes publicado). */
function presets(inicio: Mes, fin: Mes) {
  const out: { id: string; nombre: string; desde: Mes; hasta: Mes }[] = [
    { id: "u12", nombre: "Últimos 12 meses", desde: restar(fin, 11), hasta: fin },
  ];
  for (let a = fin[0]; a >= inicio[0]; a--) {
    const h: Mes = a === fin[0] ? fin : [a, 12];
    out.push({ id: `a${a}`, nombre: a === fin[0] && fin[1] < 12 ? `${a} (enero a ${MESES[fin[1] - 1]})` : `${a}`, desde: [a, 1], hasta: h });
  }
  return out;
}

function SelectorMes({ etiqueta, valor, inicio, fin, onCambio }: { etiqueta: string; valor: Mes; inicio: Mes; fin: Mes; onCambio: (m: Mes) => void }) {
  const anios: number[] = [];
  for (let a = fin[0]; a >= inicio[0]; a--) anios.push(a);
  const limitar = (m: Mes): Mes => (antes(m, inicio) ? inicio : antes(fin, m) ? fin : m);
  return (
    <fieldset className="mes">
      <legend>{etiqueta}</legend>
      <select aria-label={`${etiqueta}: mes`} value={valor[1]} onChange={(e) => onCambio(limitar([valor[0], +e.target.value]))}>
        {MESES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
      </select>
      <select aria-label={`${etiqueta}: año`} value={valor[0]} onChange={(e) => onCambio(limitar([+e.target.value, valor[1]]))}>
        {anios.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
    </fieldset>
  );
}

/** Selector de indicador ENUSC y año (solo los años en que existe el indicador). */
function FiltroEnusc({ indicadores, estado, onCambio }: Pick<Props, "indicadores" | "estado" | "onCambio">) {
  const ind = indicadores.find((i) => i.id === estado.indicador) ?? indicadores[0];
  const anio = anioDe(ind, estado.anioEnusc);
  return (
    <>
      <label className="campo campo-ancho">
        <span>Indicador de la encuesta</span>
        <select value={ind.id} onChange={(e) => onCambio({ indicador: e.target.value })}>
          {indicadores.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
        </select>
      </label>
      <fieldset className="segmentado">
        <legend>Año de la encuesta</legend>
        {ind.anios.map((a) => (
          <label key={a}>
            <input type="radio" name="anio-enusc" value={a} checked={anio === a} onChange={() => onCambio({ anioEnusc: a })} />
            <span>{a}</span>
          </label>
        ))}
      </fieldset>
    </>
  );
}

export default function Filtros(props: Props) {
  const { estado: e, onCambio } = props;
  const p = { ...props, desde: e.desde, hasta: e.hasta, delito: e.delito, metrica: e.metrica, nivel: e.nivel, onCambio };
  const ps = presets(p.inicio, p.fin);
  const mapaPercepcion = e.vista === "mapa" && e.capa === "enusc";
  const verMetrica = (e.vista === "mapa" && e.capa === "cead") || e.vista === "ranking";
  const verNivel = e.vista === "mapa" || e.vista === "ranking";
  const actual = ps.find((x) => igual(x.desde, p.desde) && igual(x.hasta, p.hasta))?.id ?? "otro";
  const sangria = " ";

  return (
    <div className="filtros">
      {!mapaPercepcion && (<>
      <label className="campo">
        <span>Período</span>
        <select
          value={actual}
          onChange={(e) => {
            const x = ps.find((y) => y.id === e.target.value);
            if (x) p.onCambio({ desde: x.desde, hasta: x.hasta });
            else p.onCambio({ desde: restar(p.hasta, 2) });
          }}
        >
          {ps.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          <option value="otro">Elegir meses…</option>
        </select>
      </label>
      {actual === "otro" && (
        <div className="rango">
          <SelectorMes etiqueta="Desde" valor={p.desde} inicio={p.inicio} fin={p.fin}
            onCambio={(m) => p.onCambio(antes(p.hasta, m) ? { desde: m, hasta: m } : { desde: m })} />
          <SelectorMes etiqueta="Hasta" valor={p.hasta} inicio={p.inicio} fin={p.fin}
            onCambio={(m) => p.onCambio(antes(m, p.desde) ? { desde: m, hasta: m } : { hasta: m })} />
        </div>
      )}

      <label className="campo campo-ancho">
        <span>Delito</span>
        <select value={p.delito} onChange={(e) => p.onCambio({ delito: e.target.value })}>
          <option value="robos">Todos los robos</option>
          <option value="todos">Todos los delitos</option>
          {p.catalogo.map((f) => (
            <optgroup key={f.codigo} label={f.nombre}>
              <option value={`f${f.codigo}`}>{f.nombre} (todos)</option>
              {f.grupos.map((g) => {
                // Grupos con un único subgrupo homónimo se muestran una sola vez.
                const solo = g.delitos.length === 1 && g.delitos[0].nombre === g.nombre;
                const unico = f.grupos.length === 1 && g.nombre === f.nombre;
                return [
                  !unico && <option key={`g${g.codigo}`} value={`g${g.codigo}`}>{sangria}{g.nombre}</option>,
                  ...(solo ? [] : g.delitos.map((d) => (
                    <option key={`d${d.codigo}`} value={`d${d.codigo}`}>{sangria}{unico ? "" : sangria}{d.nombre}</option>
                  ))),
                ];
              })}
            </optgroup>
          ))}
        </select>
      </label>
      </>)}

      {e.vista === "mapa" && (
        <fieldset className="segmentado">
          <legend>El mapa muestra</legend>
          {([["cead", "Casos policiales"], ["enusc", "Percepción (encuesta)"]] as const).map(([v, n]) => (
            <label key={v}>
              <input type="radio" name="capa" value={v} checked={e.capa === v} onChange={() => onCambio({ capa: v })} />
              <span>{n}</span>
            </label>
          ))}
        </fieldset>
      )}

      {(mapaPercepcion || e.vista === "percepcion") && <FiltroEnusc indicadores={props.indicadores} estado={e} onCambio={onCambio} />}

      {verMetrica && <fieldset className="segmentado">
        <legend>Mostrar</legend>
        {([["tasa", "Tasa"], ["casos", "Casos"], ["variacion", "Variación"]] as const).map(([v, n]) => (
          <label key={v}>
            <input type="radio" name="metrica" value={v} checked={p.metrica === v} onChange={() => p.onCambio({ metrica: v })} />
            <span>{n}</span>
          </label>
        ))}
      </fieldset>}

      {verNivel && <fieldset className="segmentado">
        <legend>Ver por</legend>
        {([["comuna", "Comunas"], ["region", "Regiones"]] as const).map(([v, n]) => (
          <label key={v}>
            <input type="radio" name="nivel" value={v} checked={p.nivel === v} onChange={() => p.onCambio({ nivel: v })} />
            <span>{n}</span>
          </label>
        ))}
      </fieldset>}

    </div>
  );
}
