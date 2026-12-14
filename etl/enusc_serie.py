"""ENUSC → serie regional larga 2008-2025 desde la base interanual del INE.

Sigue el "Manual de usuario de BD interanual - ENUSC 2008-2025" del INE:
  - Series de tiempo: factores 2008-2019 para 2008-2018 y factores 2019-2025 desde 2019
    (nota 5 del manual), filtrando las 102 comunas históricas (com102 == 1).
  - Región: `region` (15 regiones) hasta 2017; `region16` desde 2018 (Ñuble existe desde 2018;
    antes queda dentro de Biobío). En 2014 la muestra solo es representativa a nivel nacional.
  - Desde 2023 cambió el marco muestral: comparar con 2008-2022 es "solo referencial".
  - Diseño: estratos `varstrat`, conglomerados `conglomerado`; estratos con una sola UPM no
    aportan varianza (survey.lonely.psu = "certainty").

Estimación (como survey::svymean): proporción de razón en el dominio y varianza por
linealización de Taylor con UPM dentro de estratos. Calidad según el paquete `calidad` del INE
(assess, esquema "chile"): n < 60 o gl < 9 → no fiable; si no, error estándar mayor que
p^(2/3)/9 (o (1-p)^(2/3)/9 si p > 0,5) → poco fiable; si no, fiable. n = casos del dominio,
gl = UPM menos estratos del dominio. Intervalo de 95 % en escala logit con t de Student de gl
grados de libertad: así reproduce exacto los tabulados regionales 2025 del INE (ver tests).

Salida: enusc_serie_regional.parquet (anio, cut [0 = país], indicador, valor, inf, sup, se, n, gl, calidad)
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from lib import raw_file, write

# indicador: (nombre en la base, unidad)
INDICADORES = {
    "PAD": ("pad", "persona"),
    "PADB": ("padb", "persona"),
    "PED": ("ped", "persona"),
    "VH_DMCS": ("vh_dmcs", "hogar"),
    "RVI": ("rvi", "hogar"),
    "RPS": ("rps", "hogar"),
    "RFV": ("rfv", "hogar"),
    "HUR": ("hur", "hogar"),
}
Z = 1.959963984540054


def cuantil_t(gl: int) -> float:
    """Cuantil 0,975 de la t de Student (expansión de Cornish-Fisher; error < 3e-4 para gl >= 9)."""
    v, z = max(gl, 1), Z
    return (z + (z**3 + z) / (4 * v) + (5 * z**5 + 16 * z**3 + 3 * z) / (96 * v**2)
            + (3 * z**7 + 19 * z**5 + 17 * z**3 - 15 * z) / (384 * v**3))


def leer() -> pd.DataFrame:
    f = raw_file("ine_enusc", r"bases de datos > 2025 > .*interanual.*\.csv$")
    d = pd.read_csv(f, sep=";", decimal=",", na_values=["NA"], low_memory=False)
    return d.rename(columns={"año": "anio"})


def estimar(d: pd.DataFrame, y: str, w: str, dominio: pd.Series) -> dict:
    """Proporción de `y` en el dominio, con su error estándar de diseño, n, gl e IC logit."""
    x = d[[y, w, "varstrat", "conglomerado"]].copy()
    x["dom"] = dominio.to_numpy() & x[y].notna().to_numpy()
    x[y] = x[y].fillna(0)
    wd = x[w] * x["dom"]
    N = wd.sum()
    if N <= 0:
        return {}
    p = float((wd * x[y]).sum() / N)
    x["z"] = wd * (x[y] - p) / N
    upm = x.groupby(["varstrat", "conglomerado"], sort=False)["z"].sum().reset_index()
    g = upm.groupby("varstrat")["z"]
    nh, media = g.transform("size"), g.transform("mean")
    upm["c"] = np.where(nh > 1, nh / (nh - 1).clip(lower=1) * (upm["z"] - media) ** 2, 0.0)
    se = float(np.sqrt(upm["c"].sum()))
    en = x[x["dom"]]
    n = int(len(en))
    gl = int(en.groupby(["varstrat", "conglomerado"]).ngroups - en["varstrat"].nunique())
    if 0 < p < 1:
        lg, s, q = np.log(p / (1 - p)), se / (p * (1 - p)), cuantil_t(gl)
        inf, sup = 1 / (1 + np.exp(-(lg - q * s))), 1 / (1 + np.exp(-(lg + q * s)))
    else:
        inf = sup = p
    umbral = (min(p, 1 - p)) ** (2 / 3) / 9
    calidad = "no_fiable" if n < 60 or gl < 9 else ("poco_fiable" if se > umbral else "fiable")
    return {"valor": p * 100, "inf": inf * 100, "sup": sup * 100, "se": se * 100, "n": n, "gl": gl, "calidad": calidad}


def serie(d: pd.DataFrame) -> pd.DataFrame:
    filas = []
    for anio, a in d.groupby("anio"):
        a = a[a["com102"] == 1].reset_index(drop=True)
        sufijo = "2008_2019" if anio <= 2018 else "2019_2025"
        reg = a["region16"] if anio >= 2018 else a["region"]
        cuts = [0] + ([] if anio == 2014 else sorted(int(r) for r in reg.dropna().unique()))
        for ind, (var, unidad) in INDICADORES.items():
            w = f"fact_{'pers' if unidad == 'persona' else 'hog'}_{sufijo}"
            for cut in cuts:
                dom = pd.Series(True, index=a.index) if cut == 0 else (reg == cut)
                e = estimar(a, var, w, dom)
                if e:
                    filas.append({"anio": int(anio), "cut": cut, "indicador": ind, **e})
    return pd.DataFrame(filas)


def main() -> None:
    s = serie(leer())
    write(s, "enusc_serie_regional")
    print(f"   serie regional: {len(s)} estimaciones, {s.anio.min()}-{s.anio.max()}, "
          f"{(s.calidad != 'fiable').sum()} poco o no fiables")


if __name__ == "__main__":
    main()
