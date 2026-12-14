"""Proyecciones de población del INE → denominador de las tasas.

Comunal: base 2017 (2002-2035), la única publicada a nivel comunal. Cuando el INE publique la
base 2024 comunal, el descargador la bajará y aquí bastará con cambiar BASE_COMUNAL.

Salida: poblacion_comuna_anio.parquet (cut_comuna, anio, poblacion, base).
"""
from __future__ import annotations

import pandas as pd

from lib import raw_file, read, write

BASE_COMUNAL = ("2017", r"base 2017.*comunas\.csv$")


def main() -> None:
    base, patron = BASE_COMUNAL
    df = pd.read_csv(raw_file("ine_poblacion", patron), encoding="latin-1")
    cols = [c for c in df.columns if c.startswith("Poblacion ")]
    df = df.groupby("Comuna")[cols].sum()
    df.columns = [int(c.split()[-1]) for c in cols]
    df = df.stack().rename("poblacion").reset_index().rename(columns={"Comuna": "cut_comuna", "level_1": "anio"})
    df = df.astype({"cut_comuna": "int32", "anio": "int16", "poblacion": "int64"})
    df["base"] = base

    terr = set(read("territorios").cut_comuna)
    if set(df.cut_comuna) != terr:
        raise ValueError(f"Comunas de población ≠ territorios: {set(df.cut_comuna) ^ terr}")
    write(df, "poblacion_comuna_anio")
    print(f"población: {df.cut_comuna.nunique()} comunas, {df.anio.min()}-{df.anio.max()}, base {base}")


if __name__ == "__main__":
    main()
