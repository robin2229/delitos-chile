"""ENUSC → indicadores calculados desde los microdatos (2023 y 2025), para los que el INE no publica tabulado.

Mismo método que los tabulados oficiales (ver enusc_serie.estimar): proporción con varianza de diseño
(linealización de Taylor, estratos VarStrat y conglomerados Conglomerado), IC de 95 % en escala logit con t de
Student y calidad según el paquete `calidad` del INE. Personas: informante Kish (Kish == 1). Factores: Fact_Pers_Reg
para país y región, Fact_Pers_Com para comuna. Así se reproducen exacto los tabulados de PCOS en país, región y
comuna de ambos años (ver tests), con el mismo denominador que usa el INE: todas las personas Kish, también las
que responden "no aplica", "no sabe" o "no responde".

2023 se lee de la base "ENUSC 2023 (actualizacion 2025)", que es la que el INE compara con 2025. Ahí la comuna es
`enc_rpc` (CUT); en 2025 `enc_comuna` trae el nombre de la comuna.

Salida: enusc_microdatos.parquet, con las columnas de percepcion_territorio que usa el sitio.
"""
from __future__ import annotations

import zipfile

import numpy as np
import pandas as pd

from enusc_serie import estimar
from lib import raw_file, write
from territorios import cut_comuna

# indicador: (variable, categorías que cuentan, título)
INDICADORES = {
    "PCASA_NOCHE": ("P_INSEG_OSCURO_2", (1, 2),
                    "Proporción de personas que se sienten inseguras o muy inseguras solas en su casa cuando ya está oscuro"),
    "PCASA_DIA": ("P_INSEG_DIA_2", (1, 2),
                  "Proporción de personas que se sienten inseguras o muy inseguras solas en su casa durante el día"),
}
# Solo para validar contra los tabulados oficiales; no se exporta.
VALIDACION = ("P_INSEG_OSCURO_1", (1, 2))
COLUMNAS = ["Kish", "enc_region", "VarStrat", "Conglomerado", "Fact_Pers_Reg", "Fact_Pers_Com",
            VALIDACION[0], *(v for v, _, _ in INDICADORES.values())]


def leer(anio: int) -> pd.DataFrame:
    """Personas Kish del año, con columnas cut_region, cut_comuna, varstrat, conglomerado y los factores."""
    if anio == 2025:
        import pyreadr
        f = raw_file("ine_enusc", r"bases de datos > 2025 > base de datos - enusc 2025\.rds$")
        d = next(iter(pyreadr.read_r(str(f), use_objects=None).values()))
        d = d[COLUMNAS + ["enc_comuna"]]
    elif anio == 2023:
        f = raw_file("ine_enusc", r"bases de datos > 2023 > base de datos - enusc 2023 \(actualizacion 2025\)\.zip$")
        with zipfile.ZipFile(f) as z:
            csv = [n for n in z.namelist() if n.lower().endswith(".csv")]
            if len(csv) != 1:
                raise ValueError(f"ENUSC 2023: se esperaba un CSV en el zip, hay {csv}")
            with z.open(csv[0]) as fh:
                d = pd.read_csv(fh, sep=";", decimal=",", usecols=COLUMNAS + ["enc_rpc"], low_memory=False)
    else:
        raise ValueError(anio)
    d = d[d.Kish == 1].rename(columns={"VarStrat": "varstrat", "Conglomerado": "conglomerado"}).reset_index(drop=True)
    d["cut_region"] = d.enc_region.astype(int)
    if anio == 2025:
        mapa = {(n, r): cut_comuna(n, r) for n, r in d[["enc_comuna", "cut_region"]].drop_duplicates().itertuples(index=False)}
        d["cut_comuna"] = [mapa[k] for k in zip(d.enc_comuna, d.cut_region)]
    else:
        d["cut_comuna"] = d.enc_rpc.astype(int)
    if d[["varstrat", "conglomerado", "Fact_Pers_Reg", "Fact_Pers_Com"]].isna().any().any():
        raise ValueError(f"ENUSC {anio}: faltan variables de diseño o factores en personas Kish")
    return d


def indicadora(d: pd.DataFrame, var: str, si: tuple[int, ...]) -> pd.Series:
    """1 si la respuesta está en `si`; 0 en cualquier otra (incluye no aplica, no sabe y no responde)."""
    if d[var].isna().any():
        raise ValueError(f"{var}: hay personas Kish sin respuesta codificada")
    return d[var].isin(si).astype(float)


def estimaciones(d: pd.DataFrame, y: str) -> list[dict]:
    """País (cut 0), regiones y comunas de la muestra."""
    todos = pd.Series(True, index=d.index)
    filas = [("pais", 0, estimar(d, y, "Fact_Pers_Reg", todos))]
    filas += [("region", r, estimar(d, y, "Fact_Pers_Reg", d.cut_region == r)) for r in sorted(d.cut_region.unique())]
    filas += [("comuna", c, estimar(d, y, "Fact_Pers_Com", d.cut_comuna == c)) for c in sorted(d.cut_comuna.unique())]
    return [{"nivel": n, "cut": int(c), "valor_pct": e["valor"], "ic_inf": float(e["inf"]), "ic_sup": float(e["sup"]),
             "se": e["se"], "n_muestral": e["n"], "gl": e["gl"], "calidad": e["calidad"]} for n, c, e in filas]


def calcular(anios=(2023, 2025)) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(indicadores, validación PCOS) en el formato de percepcion_territorio."""
    salida, valid = [], []
    for anio in anios:
        d = leer(anio)
        d["_pcos"] = indicadora(d, *VALIDACION)
        valid += [{**f, "anio": anio, "indicador": "PCOS"} for f in estimaciones(d, "_pcos")]
        for cod, (var, si, titulo) in INDICADORES.items():
            d["_y"] = indicadora(d, var, si)
            salida += [{**f, "anio": anio, "indicador": cod, "titulo": titulo, "unidad": "persona",
                        "categoria": None, "fuente": "microdatos"} for f in estimaciones(d, "_y")]
    return pd.DataFrame(salida), pd.DataFrame(valid)


def validar(valid: pd.DataFrame) -> None:
    """PCOS calculado desde los microdatos debe calzar con el tabulado oficial en todos los territorios."""
    from lib import read
    oficial = read("percepcion_territorio")
    oficial = oficial[(oficial.indicador == "PCOS") & oficial.categoria.isna()][["anio", "cut", "valor_pct"]]
    m = valid.merge(oficial, on=["anio", "cut"], suffixes=("", "_ine"))
    if len(m) < 0.95 * len(valid):
        raise ValueError(f"Validación PCOS: solo {len(m)} de {len(valid)} territorios tienen tabulado")
    dif = (m.valor_pct - m.valor_pct_ine).abs()
    if dif.max() > 0.05:
        peor = m.loc[dif.idxmax()]
        raise ValueError(f"PCOS desde microdatos no calza con el tabulado: {peor.to_dict()}")
    print(f"  validación PCOS: {len(m)} territorios, diferencia máxima {dif.max():.3f} puntos")


def main() -> None:
    t, valid = calcular()
    validar(valid)
    t = t[["nivel", "cut", "anio", "indicador", "titulo", "unidad", "categoria", "valor_pct", "ic_inf", "ic_sup",
           "se", "n_muestral", "gl", "calidad", "fuente"]]
    if not np.isfinite(t.valor_pct).all():
        raise ValueError("enusc_microdatos: valores no finitos")
    write(t, "enusc_microdatos")
    for (cod, anio), g in t[t.nivel == "pais"].groupby(["indicador", "anio"]):
        print(f"  {cod} {anio}: país {g.valor_pct.iloc[0]:.1f} %")


if __name__ == "__main__":
    main()
