import { useCallback, useEffect, useMemo, useState } from "react";
import { cargarDatos, type Datos, type EntradaBusqueda } from "./data";
import { calcular, escala as crearEscala, nombreDelito, ranking, valorMetrica, type Mes } from "./calc";
import { DIVERGENTE, MAPA, SECUENCIAL, type Tema } from "./colores";
import { escribirUrl, leerUrl, type Estado } from "./url";
import * as fmt from "./formato";
import Mapa, { type Enfoque } from "./components/Mapa";
import Buscador from "./components/Buscador";
import Filtros from "./components/Filtros";
import Leyenda, { coloresPorClase } from "./components/Leyenda";
import Franja from "./components/Franja";
import Ficha from "./components/Ficha";

function temaInicial(): Tema {
  const t = document.documentElement.dataset.theme;
  if (t === "dark") return "oscuro";
  if (t === "light") return "claro";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

export default function App() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    cargarDatos().then(setDatos).catch((e: Error) => setError(e.message));
  }, []);

  if (error)
    return (
      <main className="estado">
        <h1>No se pudieron cargar los datos</h1>
        <p>{error}. Recargue la página; si sigue fallando, los archivos de datos no están publicados.</p>
      </main>
    );
  if (!datos)
    return (
      <main className="estado" aria-busy="true">
        <p>Cargando casos policiales de las 346 comunas…</p>
      </main>
    );
  return <Tablero datos={datos} />;
}

function Tablero({ datos }: { datos: Datos }) {
  const { cubo, catalogo } = datos;
  const fin = cubo.fin as Mes;
  const base: Estado = useMemo(() => {
    const t = fin[0] * 12 + fin[1] - 1 - 11;
    return { desde: [Math.floor(t / 12), (t % 12) + 1], hasta: fin, delito: "robos", metrica: "tasa", nivel: "comuna", territorio: null };
  }, [fin]);

  const [estado, setEstado] = useState<Estado>(() => leerUrl(location.hash, base));
  const [enfoque, setEnfoque] = useState<Enfoque | null>(() => (estado.territorio ? { cut: estado.territorio, n: 0 } : null));
  const [tema, setTema] = useState<Tema>(temaInicial);

  // Estado ↔ URL (compartible). replaceState para no llenar el historial con cada filtro.
  useEffect(() => {
    history.replaceState(null, "", escribirUrl(estado));
  }, [estado]);
  useEffect(() => {
    const f = () => setEstado(leerUrl(location.hash, base));
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, [base]);

  useEffect(() => {
    const v = tema === "oscuro" ? "dark" : "light";
    document.documentElement.dataset.theme = v;
    try {
      localStorage.setItem("tema", v);
    } catch {
      /* sin almacenamiento (modo privado): el tema dura solo esta visita */
    }
  }, [tema]);

  const r = useMemo(() => calcular(cubo, catalogo, estado), [cubo, catalogo, estado.desde, estado.hasta, estado.delito]);
  const lista = estado.nivel === "comuna" ? r.comunas : r.regiones;
  const esc = useMemo(() => crearEscala(lista.map((v) => valorMetrica(v, estado.metrica)), estado.metrica), [lista, estado.metrica]);
  const rampa = (esc.tipo === "divergente" ? DIVERGENTE : SECUENCIAL)[tema];
  const coloresClase = useMemo(() => coloresPorClase(esc, rampa), [esc, rampa]);
  const valores = useMemo(() => new Map([...r.comunas, ...r.regiones].map((v) => [v.cut, v])), [r]);
  const claseDe = useCallback((cut: number) => {
    const v = valores.get(cut);
    return v ? esc.clase(valorMetrica(v, estado.metrica)) : null;
  }, [valores, esc, estado.metrica]);

  const nombres = useMemo(() => {
    const m = new Map<number, { nombre: string; region?: string }>();
    for (const e of datos.busqueda) m.set(e.cut, { nombre: e.nombre, region: e.region });
    return m;
  }, [datos.busqueda]);

  const cambiar = (c: Partial<Estado>) => setEstado((e) => {
    const n = { ...e, ...c };
    // Si cambia el nivel, una selección del otro nivel deja de tener sentido en el mapa.
    if (c.nivel && c.nivel !== e.nivel && e.territorio !== null) {
      const esRegion = e.territorio < 100;
      if ((c.nivel === "comuna") === esRegion) n.territorio = null;
    }
    return n;
  });
  const seleccionar = (cut: number | null, enfocar = false) => {
    setEstado((e) => ({ ...e, territorio: cut }));
    if (enfocar && cut !== null) setEnfoque((f) => ({ cut, n: (f?.n ?? 0) + 1 }));
  };
  const elegirBusqueda = (e: EntradaBusqueda) => {
    // Buscar una región en vista comunal la muestra igual (resaltada y con su ficha).
    seleccionar(e.cut, true);
  };

  const delitoNombre = nombreDelito(estado.delito, catalogo);
  const periodoTxt = fmt.periodo(estado.desde, estado.hasta);
  const t = MAPA[tema];
  const haySinDato = lista.some((v) => valorMetrica(v, estado.metrica) === null);

  // Ficha
  const sel = estado.territorio;
  const vSel = sel !== null ? valores.get(sel) : undefined;
  let ficha = null;
  if (sel !== null && vSel) {
    const esComuna = sel >= 1000;
    const ci = esComuna ? cubo.comunas.indexOf(sel) : -1;
    const cutReg = esComuna ? cubo.region_de_comuna[ci] : sel;
    const rk = ranking(esComuna ? r.comunas : r.regiones, estado.metrica);
    const mismos = esComuna ? r.comunas.filter((_, i) => cubo.region_de_comuna[i] === cutReg) : [];
    const rkReg = esComuna ? ranking(mismos, estado.metrica) : undefined;
    ficha = (
      <Ficha
        nombre={nombres.get(sel)?.nombre ?? String(sel)}
        region={esComuna ? cubo.regiones.find((x) => x.cut === cutReg)?.nombre : undefined}
        esComuna={esComuna}
        valor={vSel}
        regionValor={esComuna ? valores.get(cutReg) : undefined}
        pais={r.pais}
        rankNacional={rk.get(sel)}
        totalNacional={rk.size}
        rankRegional={rkReg?.get(sel)}
        totalRegional={rkReg?.size}
        metrica={estado.metrica}
        delito={delitoNombre}
        periodo={periodoTxt}
        sinPoligono={datos.meta.geo.sin_poligono.includes(sel)}
        onCerrar={() => seleccionar(null)}
      />
    );
  }

  return (
    <div className="app">
      <header className="cabecera">
        <h1>Delitos en Chile</h1>
        <Buscador entradas={datos.busqueda} onElegir={elegirBusqueda} />
        <button type="button" className="tema" onClick={() => setTema(tema === "oscuro" ? "claro" : "oscuro")}
          aria-label={tema === "oscuro" ? "Usar modo claro" : "Usar modo oscuro"}>
          {tema === "oscuro" ? "Modo claro" : "Modo oscuro"}
        </button>
      </header>

      <Filtros
        catalogo={catalogo}
        inicio={cubo.inicio as Mes}
        fin={fin}
        desde={estado.desde}
        hasta={estado.hasta}
        delito={estado.delito}
        metrica={estado.metrica}
        nivel={estado.nivel}
        onCambio={cambiar}
      />

      <main className="cuerpo">
        <Franja
          regiones={cubo.regiones}
          valores={valores}
          metrica={estado.metrica}
          seleccion={sel}
          onRegion={(cut) => seleccionar(cut, true)}
          onLugar={(cut) => (cut === 0 ? (seleccionar(null), setEnfoque((f) => ({ cut: 0, n: (f?.n ?? 0) + 1 }))) : seleccionar(cut, true))}
        />
        <div className="zona-mapa">
          <Mapa
            datos={datos}
            nivel={estado.nivel}
            metrica={estado.metrica}
            tema={tema}
            colores={coloresClase}
            clase={claseDe}
            valores={valores}
            nombres={nombres}
            seleccion={sel}
            enfoque={enfoque}
            onSeleccionar={(cut) => seleccionar(cut)}
          />
          <Leyenda
            escala={esc}
            coloresClase={coloresClase}
            sinDato={t.sinDato}
            metrica={estado.metrica}
            titulo={`${delitoNombre}, ${periodoTxt}`}
            subtitulo={fmt.NOMBRE_METRICA[estado.metrica]}
            haySinDato={haySinDato}
          />
        </div>
        {ficha && <aside className="panel">{ficha}</aside>}
      </main>

      <footer className="pie">
        <p>
          Casos policiales del CEAD (denuncias y detenciones en flagrancia de Carabineros y PDI), hasta{" "}
          {fmt.MESES[fin[1] - 1]} de {fin[0]}. No incluye delitos que no se denuncian. Población: proyecciones del INE.
        </p>
      </footer>
    </div>
  );
}
