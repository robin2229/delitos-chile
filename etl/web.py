"""Datos para el front (web/public/data/), generados desde data/processed/.

- casos.gz.bin  cubo denso Uint16 [comuna][delito][mes] con los casos CEAD, guardado como gzip de dos
              planos de bytes (primero todos los bytes bajos, luego todos los altos: los altos son casi
              todos cero y comprimen mucho mejor). ~8,7 MB sin comprimir, ~1,5 MB en el archivo. Se
              comprime aquí porque Cloudflare Pages no comprime application/octet-stream; el navegador lo
              descomprime (DecompressionStream) y rearma el Uint16Array (web/src/cubo.ts). Con él, el
              navegador calcula cualquier combinación de período × delito × territorio.
- cubo.json   índices del cubo: orden de comunas y delitos, primer y último mes, población
              por comuna y año, regiones.
- percepcion.json  indicadores ENUSC (proporciones con IC) por año, indicador y territorio,
              más la estimación SAE experimental para comunas fuera de la muestra.
- carabineros.json  ENUSC: evaluación del trabajo de Carabineros (6 aspectos) y presencia en el barrio,
              con el reparto completo de respuestas y el IC de cada categoría.
- serie_enusc.json  serie regional larga ENUSC 2008-2025 (base interanual del INE, 102 comunas históricas).
- homicidios.json  víctimas de homicidio consumado (informe oficial): por región y año, y por comuna del último año.
- ine.json    estadísticas policiales anuales del INE por región (denuncias, detenciones, víctimas).
- territorios.json, delitos_catalogo.json, meta.json (copias) y chile.topo.json (copia de chile.topojson con
              extensión .json para que Cloudflare la sirva comprimida).
"""
from __future__ import annotations

import gzip
import json
import shutil

import numpy as np
import pandas as pd

from lib import OUT, ROOT, read

DEST = ROOT / "web" / "public" / "data"

# Indicadores ENUSC que muestra el sitio. Solo los que el INE publica como una proporción con
# intervalo de confianza en comuna, región y país: sumar categorías (p. ej. "bueno" + "muy bueno")
# daría un valor sin error estándar conocido. `categoria` elige la fila cuando el tabulado de ese
# año viene desagregado por respuesta. `comparable`: el INE compara 2023 con 2025 en sus síntesis comunales
# 2025 (prueba de diferencias con diseño complejo) y la pregunta es la misma en los diccionarios de variables
# de ambos años. Ojo: el título del tabulado puede cambiar sin que cambie la pregunta (PCOS dice "por la calle"
# en 2023 y "por su barrio" en 2025, pero en los dos años se preguntó P_INSEG_OSCURO_1, "por su barrio").
# La Nota Técnica N°2 (2025) ajustó cuatro indicadores de denuncia (violentos, robos no violentos, económicos
# y ciberdelitos); ninguno se usa aquí. DEN_VHDC (delitos consultados) no cambió.
# PCASA_*: cálculo propio desde los microdatos (enusc_microdatos.py), con el método del INE y validado contra sus
# tabulados; 2023 sale de la base "actualizacion 2025", la que el INE compara con 2025, y la pregunta es la misma.
INDICADORES = [
    ("PCOS", "Se siente inseguro caminando de noche", "persona", {}, True),
    ("PCASA_NOCHE", "Se siente inseguro solo en su casa de noche", "persona", {}, True),
    ("PCASA_DIA", "Se siente inseguro solo en su casa de día", "persona", {}, True),
    ("PADC", "Cree que la delincuencia aumentó en su comuna", "persona", {}, True),
    ("PADB", "Cree que la delincuencia aumentó en su barrio", "persona", {}, True),
    ("PAD", "Cree que la delincuencia aumentó en el país", "persona", {}, True),
    ("PED", "Cree que será víctima de un delito en los próximos 12 meses", "persona", {}, False),
    ("VH_DC", "Hogares víctimas de algún delito en el último año", "hogar", {}, True),
    ("DEN_VHDC", "Hogares víctimas que denunciaron", "hogar", {}, True),
    ("P_INCIVILIDADES_7", "Dice que en su barrio siempre hay balaceras o disparos", "persona", {2025: "Siempre"}, True),
    ("P_DESORDENES_4", "Dice que en su barrio siempre hay consumo de alcohol o drogas en la calle", "persona", {2025: "Siempre"}, True),
]
CALIDAD = {"fiable": "f", "poco_fiable": "p", "no_fiable": "n", "cero_muestral": "c"}


def percepcion() -> dict:
    """percepcion.json: valores[año][indicador][cut] = [valor, ic_inf, ic_sup, calidad] (pct, 1 decimal).

    cut 0 = país, < 100 = región, resto = comuna. Las comunas fuera de la muestra no aparecen.
    Incluye la estimación experimental SAE (victimización por delitos violentos, por comuna).
    """
    p = pd.concat([read("percepcion_territorio"), read("enusc_microdatos")], ignore_index=True)
    propios = set(read("enusc_microdatos").indicador)
    r1 = lambda x: None if x != x else round(float(x), 1)  # noqa: E731 (NaN → None)
    indicadores, valores = [], {}
    for cod, nombre, unidad, cats, comparable in INDICADORES:
        sub = p[p.indicador == cod]
        anios = sorted(int(a) for a in sub.anio.unique())
        if not anios:
            raise ValueError(f"percepcion: {cod} no está en percepcion_territorio")
        preguntas = {}
        for a in anios:
            s = sub[sub.anio == a]
            s = s[s.categoria == cats[a]] if a in cats else s[s.categoria.isna()]
            if s.empty or s[s.nivel == "pais"].empty:
                raise ValueError(f"percepcion: {cod} {a} sin fila de país (categoría {cats.get(a)})")
            if s.duplicated(["nivel", "cut"]).any():
                raise ValueError(f"percepcion: {cod} {a} tiene filas duplicadas por territorio")
            preguntas[str(a)] = s.titulo.iloc[0] + (f" (respuesta: {cats[a]})" if a in cats else "")
            valores.setdefault(str(a), {})[cod] = {
                str(int(x.cut)): [r1(x.valor_pct), r1(x.ic_inf), r1(x.ic_sup), CALIDAD[x.calidad]]
                for x in s.itertuples()
            }
        indicadores.append({"id": cod, "nombre": nombre, "unidad": unidad, "anios": anios,
                            "comparable": comparable, "pregunta": preguntas,
                            **({"propio": True} if cod in propios else {})})
    sae = read("enusc_comunal_experimental")
    return {
        "indicadores": indicadores,
        "valores": valores,
        "sae": {
            "anio": int(sae.anio.iloc[0]),
            "nombre": "Hogares víctimas de delitos violentos (estimación experimental)",
            "valores": {str(int(x.cut_comuna)): [r1(x.valor_pct), r1(x.ic_inf), r1(x.ic_sup)] for x in sae.itertuples()},
        },
    }


# Evaluación de Carabineros (ENUSC 2025). El INE publica cada categoría de respuesta con su intervalo;
# sumar "bueno" + "muy bueno" daría un valor sin intervalo conocido, así que el sitio muestra el reparto
# completo. La ENUSC 2023 comunal no trae estos tabulados: no hay comparación entre años.
ASPECTOS_CARAB = {
    "EVAL_CARAB_COMUNA_1": "Patrullaje y vigilancia de las calles",
    "EVAL_CARAB_COMUNA_2": "Coordinación y comunicación con los vecinos",
    "EVAL_CARAB_COMUNA_3": "Prevención de delitos y faltas",
    "EVAL_CARAB_COMUNA_4": "Control del tráfico de drogas",
    "EVAL_CARAB_COMUNA_5": "Control del tránsito",
    "EVAL_CARAB_COMUNA_6": "Control de armas",
}
ESCALA_CARAB = ["Muy malo", "Malo", "Ni bueno ni malo", "Bueno", "Muy bueno"]
ESCALA_PRESENCIA = ["Disminuyó", "Se mantuvo", "Aumentó"]
SIN_RESPUESTA = ["No sabe", "No responde"]


def carabineros() -> dict:
    """carabineros.json: valores[cut][indicador] = [[valor, ic_inf, ic_sup, calidad] por categoría], en el orden
    de `escala` (o `escala_presencia`) seguido de `sin_respuesta`. Solo comunas de la muestra, regiones y país."""
    p = read("percepcion_territorio")
    r1 = lambda x: None if x != x else round(float(x), 1)  # noqa: E731
    ids = {**{k: ESCALA_CARAB for k in ASPECTOS_CARAB}, "PRESENCIA_CARABINEROS": ESCALA_PRESENCIA}
    s = p[p.indicador.isin(ids)]
    anios = sorted(s.anio.unique())
    if len(anios) != 1:
        raise ValueError(f"carabineros: se esperaba un solo año, hay {anios}")
    valores: dict[str, dict[str, list]] = {}
    for (ind, cut), g in s.groupby(["indicador", "cut"]):
        cats = ids[ind] + SIN_RESPUESTA
        extra = set(g.categoria) - set(cats)
        if extra:
            raise ValueError(f"carabineros: {ind} trae categorías inesperadas {extra}")
        fila = g.set_index("categoria")
        valores.setdefault(str(int(cut)), {})[ind] = [
            [r1(fila.at[c, "valor_pct"]), r1(fila.at[c, "ic_inf"]), r1(fila.at[c, "ic_sup"]), CALIDAD[fila.at[c, "calidad"]]]
            if c in fila.index else None
            for c in cats
        ]
    return {
        "anio": int(anios[0]),
        "aspectos": [{"id": k, "nombre": v} for k, v in ASPECTOS_CARAB.items()],
        "escala": ESCALA_CARAB,
        "escala_presencia": ESCALA_PRESENCIA,
        "sin_respuesta": SIN_RESPUESTA,
        "valores": valores,
    }


# Medidas de ine_regional_anual que usa el sitio: clave corta → (institución, medida).
MEDIDAS_INE = {
    "den_c": ("carabineros", "denuncias"),
    "det_c": ("carabineros", "detenciones"),
    "pd_c": ("carabineros", "personas_detenidas"),
    "vic_c": ("carabineros", "victimas"),
    "den_p": ("pdi", "denuncias"),
    "pd_p": ("pdi", "personas_detenidas"),
    "vic_p": ("pdi", "victimas"),
}


def ine() -> dict:
    """ine.json: regiones[cut][medida] = valores por año (null si el INE no lo publica; cut 0 = país).

    La PDI no separa Ñuble de Biobío antes de 2019: esos años quedan en null, nunca en cero.
    """
    d = read("ine_regional_anual")
    anios = list(range(int(d.anio.min()), int(d.anio.max()) + 1))
    out: dict[str, dict[str, list]] = {}
    for clave, (inst, med) in MEDIDAS_INE.items():
        s = d[(d.institucion == inst) & (d.medida == med)]
        if s.empty:
            raise ValueError(f"ine: falta {inst}/{med} en ine_regional_anual")
        if s.duplicated(["anio", "cut_region"]).any():
            raise ValueError(f"ine: {inst}/{med} tiene filas duplicadas")
        t = s.pivot(index="cut_region", columns="anio", values="valor").reindex(columns=anios)
        for cut, fila in t.iterrows():
            out.setdefault(str(int(cut)), {})[clave] = [None if v != v else int(v) for v in fila]
    return {"anios": anios, "publicacion": int(d.publicacion.max()), "regiones": out}


# Serie larga: nombre y unidad de cada indicador de enusc_serie_regional (ver etl/enusc_serie.py).
SERIE_ENUSC = [
    ("VH_DMCS", "Hogares víctimas de delitos de mayor connotación social", "hogar"),
    ("PAD", "Cree que la delincuencia aumentó en el país", "persona"),
    ("PADB", "Cree que la delincuencia aumentó en su barrio", "persona"),
    ("PED", "Cree que será víctima de un delito en los próximos 12 meses", "persona"),
    ("RVI", "Hogares víctimas de robo con violencia o intimidación", "hogar"),
    ("RPS", "Hogares víctimas de robo por sorpresa", "hogar"),
    ("RFV", "Hogares víctimas de robo con fuerza en la vivienda", "hogar"),
    ("HUR", "Hogares víctimas de hurto", "hogar"),
]


def serie_enusc() -> dict:
    """serie_enusc.json: valores[indicador][cut] = [valor, inf, sup, calidad] por año, o null.

    null: 2014 (sin representatividad regional) y Ñuble antes de 2018 (estaba dentro de Biobío).
    """
    s = read("enusc_serie_regional")
    r1 = lambda x: round(float(x), 1)  # noqa: E731
    anios = list(range(int(s.anio.min()), int(s.anio.max()) + 1))
    faltan = {i for i, _, _ in SERIE_ENUSC} ^ set(s.indicador.unique())
    if faltan:
        raise ValueError(f"serie_enusc: indicadores sin calzar {faltan}")
    valores: dict[str, dict[str, list]] = {}
    for (ind, cut), g in s.groupby(["indicador", "cut"]):
        por = {int(x.anio): [r1(x.valor), r1(x.inf), r1(x.sup), CALIDAD[x.calidad]] for x in g.itertuples()}
        valores.setdefault(ind, {})[str(int(cut))] = [por.get(a) for a in anios]
    return {
        "anios": anios,
        "quiebre": 2023,  # nuevo marco muestral: comparar con años anteriores es solo referencial
        "indicadores": [{"id": i, "nombre": n, "unidad": u} for i, n, u in SERIE_ENUSC],
        "valores": valores,
    }


def homicidios() -> dict:
    """homicidios.json: regiones[cut] = víctimas por año (cut 0 = país); comunas[cut] = víctimas del año comunal.

    Las comunas que no aparecen tuvieron cero víctimas ese año (el informe solo lista las que tuvieron).
    """
    r = read("homicidios_region_anio")
    c = read("homicidios_comuna_anio")
    anios = list(range(int(r.anio.min()), int(r.anio.max()) + 1))
    t = r.pivot(index="cut_region", columns="anio", values="victimas").reindex(columns=anios)
    if t.isna().any().any():
        raise ValueError("homicidios: faltan años en alguna región")
    regiones = {str(int(cut)): [int(v) for v in fila] for cut, fila in t.iterrows()}
    regiones["0"] = [int(v) for v in t.sum()]
    anio_c = int(c.anio.max())
    return {"anios": anios, "regiones": regiones, "anio_comunal": anio_c,
            "comunas": {str(int(x.cut_comuna)): int(x.victimas) for x in c[c.anio == anio_c].itertuples()}}


def main() -> None:
    DEST.mkdir(parents=True, exist_ok=True)
    d = read("delitos_comuna_mes")
    terr = read("territorios")
    cat = read("delitos_catalogo")
    comunas = terr.cut_comuna.tolist()  # orden norte → sur
    delitos = cat.delito.tolist()       # orden del catálogo
    a0, m0 = int(d.anio.min()), 1
    ua = int(d.anio.max())
    um = int(d[d.anio == ua].mes.max())
    n_meses = (ua - a0) * 12 + um

    if d.casos.max() > np.iinfo(np.uint16).max:
        raise ValueError("casos excede Uint16: cambiar el tipo del cubo")
    ic = {c: i for i, c in enumerate(comunas)}
    idl = {x: i for i, x in enumerate(delitos)}
    cubo = np.zeros((len(comunas), len(delitos), n_meses), dtype="<u2")
    t = (d.anio.to_numpy() - a0) * 12 + d.mes.to_numpy() - 1
    cubo[d.cut_comuna.map(ic).to_numpy(), d.delito.map(idl).to_numpy(), t] = d.casos.to_numpy()
    plano = cubo.ravel()
    (DEST / "casos.gz.bin").write_bytes(gzip.compress(
        (plano & 0xFF).astype(np.uint8).tobytes() + (plano >> 8).astype(np.uint8).tobytes(), compresslevel=9, mtime=0))
    (DEST / "casos.bin").unlink(missing_ok=True)

    pob = read("poblacion_comuna_anio")
    anios = list(range(a0, ua + 1))
    pt = pob[pob.anio.isin(anios)].pivot(index="cut_comuna", columns="anio", values="poblacion").loc[comunas, anios]
    regiones = read("regiones").sort_values("orden")
    indice = {
        "inicio": [a0, m0], "fin": [ua, um], "meses": n_meses,
        "comunas": comunas, "delitos": delitos,
        "region_de_comuna": terr.cut_region.tolist(),
        "anios_poblacion": anios, "poblacion": pt.to_numpy().astype(int).tolist(),
        "regiones": [{"cut": int(r.cut_region), "nombre": r.nombre_region, "corto": r.region_corto}
                     for r in regiones.itertuples()],
    }
    (DEST / "cubo.json").write_text(json.dumps(indice, ensure_ascii=False, separators=(",", ":")))

    (DEST / "percepcion.json").write_text(json.dumps(percepcion(), ensure_ascii=False, separators=(",", ":")))

    (DEST / "carabineros.json").write_text(json.dumps(carabineros(), ensure_ascii=False, separators=(",", ":")))
    (DEST / "ine.json").write_text(json.dumps(ine(), ensure_ascii=False, separators=(",", ":")))
    (DEST / "homicidios.json").write_text(json.dumps(homicidios(), ensure_ascii=False, separators=(",", ":")))
    (DEST / "serie_enusc.json").write_text(json.dumps(serie_enusc(), ensure_ascii=False, separators=(",", ":")))

    for f in ("territorios.json", "delitos_catalogo.json", "meta.json"):
        shutil.copy(OUT / "json" / f, DEST / f)
    shutil.copy(OUT / "geo" / "chile.topojson", DEST / "chile.topo.json")
    (DEST / "chile.topojson").unlink(missing_ok=True)
    print(f"web: cubo {cubo.shape} ({cubo.nbytes / 1e6:.1f} MB) → {DEST.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
