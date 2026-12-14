"""Tabla maestra de territorios (CUT como llave de todo).

Base: catálogo del CEAD (346 comunas, 16 regiones), nombres oficiales y provincias de las
proyecciones de población del INE. Las variantes de nombre entre fuentes se resuelven con
etl/ref/equivalencias_*.csv (tabla explícita y testeada) más la comparación normalizada.

Salida: territorios.parquet (comunas), regiones.parquet.
"""
from __future__ import annotations

import json

import pandas as pd

from lib import ETL, norm, raw_file, write

# Nombres oficiales de región (DPA) y nombre corto para la interfaz.
REGIONES = {
    15: ("Región de Arica y Parinacota", "Arica y Parinacota"),
    1: ("Región de Tarapacá", "Tarapacá"),
    2: ("Región de Antofagasta", "Antofagasta"),
    3: ("Región de Atacama", "Atacama"),
    4: ("Región de Coquimbo", "Coquimbo"),
    5: ("Región de Valparaíso", "Valparaíso"),
    13: ("Región Metropolitana de Santiago", "Metropolitana"),
    6: ("Región del Libertador General Bernardo O'Higgins", "O'Higgins"),
    7: ("Región del Maule", "Maule"),
    16: ("Región de Ñuble", "Ñuble"),
    8: ("Región del Biobío", "Biobío"),
    9: ("Región de La Araucanía", "La Araucanía"),
    14: ("Región de Los Ríos", "Los Ríos"),
    10: ("Región de Los Lagos", "Los Lagos"),
    11: ("Región de Aysén del General Carlos Ibáñez del Campo", "Aysén"),
    12: ("Región de Magallanes y de la Antártica Chilena", "Magallanes"),
}
# Orden norte → sur, para listados.
ORDEN_REGIONES = list(REGIONES)


def _alias_regiones() -> dict[str, int]:
    df = pd.read_csv(ETL / "ref" / "equivalencias_regiones.csv")
    out = {norm(a): int(c) for a, c in zip(df.alias, df.cut_region)}
    for cut, (largo, corto) in REGIONES.items():
        out[norm(largo)] = out[norm(corto)] = cut
    return out


_ALIAS_REG = None


def cut_region(nombre: str) -> int:
    """CUT de región a partir de cualquier variante de nombre ('Región del Bío-Bío', 'RM'…)."""
    global _ALIAS_REG
    _ALIAS_REG = _ALIAS_REG or _alias_regiones()
    n = norm(nombre)
    if n in _ALIAS_REG:
        return _ALIAS_REG[n]
    for pref in ("region de la ", "region del ", "region de ", "region "):
        if n.startswith(pref) and n[len(pref):] in _ALIAS_REG:
            return _ALIAS_REG[n[len(pref):]]
    raise KeyError(f"Región desconocida: {nombre!r}")


def construir() -> tuple[pd.DataFrame, pd.DataFrame]:
    cat = json.loads(raw_file("cead", r"^catalogo$").read_text())
    pob = pd.read_csv(raw_file("ine_poblacion", r"base 2017.*comunas\.csv$"), encoding="latin-1")
    ine = pob.drop_duplicates("Comuna").set_index("Comuna")
    ine.columns = [norm(c).replace(" ", "_") for c in ine.columns]

    filas = []
    for c in cat["comunas"]:
        cut = c["cut"]
        nombre = ine.at[cut, "nombre_comuna"] if cut in ine.index else c["nombre"]
        filas.append({
            "cut_comuna": cut,
            "nombre_comuna": nombre,
            "nombre_cead": c["nombre"],
            "cut_provincia": int(ine.at[cut, "provincia"]),
            "nombre_provincia": ine.at[cut, "nombre_provincia"],
            "cut_region": c["cut_region"],
            "nombre_region": REGIONES[c["cut_region"]][0],
            "region_corto": REGIONES[c["cut_region"]][1],
        })
    t = pd.DataFrame(filas)
    t["nombre_normalizado"] = t.nombre_comuna.map(norm)
    t["orden_region"] = t.cut_region.map(ORDEN_REGIONES.index)
    t = t.sort_values(["orden_region", "cut_comuna"]).drop(columns="orden_region").reset_index(drop=True)

    r = pd.DataFrame([{"cut_region": k, "nombre_region": v[0], "region_corto": v[1], "nombre_normalizado": norm(v[1]),
                       "orden": i} for i, (k, v) in enumerate(REGIONES.items())])
    return t, r


def equivalencias(t: pd.DataFrame) -> dict[str, int]:
    """nombre normalizado → CUT. Incluye nombres oficiales, del CEAD y alias explícitos."""
    eq = {}
    for cut, a, b in zip(t.cut_comuna, t.nombre_comuna, t.nombre_cead):
        eq[norm(a)] = cut
        eq[norm(b)] = cut
    alias = pd.read_csv(ETL / "ref" / "equivalencias_comunas.csv")
    for a, cut in zip(alias.alias, alias.cut_comuna):
        n = norm(a)
        if n in eq and eq[n] != cut:
            raise ValueError(f"Alias {a!r} → {cut} contradice el nombre oficial ({eq[n]})")
        if cut not in set(t.cut_comuna):
            raise ValueError(f"Alias {a!r} apunta a un CUT inexistente: {cut}")
        eq[n] = int(cut)
    return eq


_EQ = None


def cut_comuna(nombre: str, region: int | None = None) -> int:
    """CUT de una comuna a partir de su nombre en cualquier fuente. Si se da la región, se verifica."""
    global _EQ
    if _EQ is None:
        from lib import read
        _EQ = (equivalencias(read("territorios")), read("territorios").set_index("cut_comuna").cut_region.to_dict())
    eq, reg = _EQ
    n = norm(nombre)
    if n not in eq:
        raise KeyError(f"Comuna desconocida: {nombre!r}")
    cut = eq[n]
    if region is not None and reg[cut] != region:
        raise KeyError(f"La comuna {nombre!r} ({cut}) no pertenece a la región {region}")
    return cut


def main() -> None:
    t, r = construir()
    equivalencias(t)  # valida los alias
    write(t, "territorios")
    write(r, "regiones")
    print(f"territorios: {len(t)} comunas, {t.cut_region.nunique()} regiones")


if __name__ == "__main__":
    main()
