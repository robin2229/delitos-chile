"""ENUSC → percepcion_territorio (tabulados comunales oficiales 2023 y 2025) y SAE comunal.

Los tabulados comunales traen, por indicador, una fila por país, región y comuna de la
muestra con: estimación, límites del IC 95 % y una columna Notas con la evaluación de
calidad del INE:
  1 = poco fiable (CV entre 15 % y 30 %), 2 = no fiable (n < 60, gl < 9 o CV > 30 %),
  3 = cero muestral, 4 = estimación sobre una subpoblación (informativa, no es de calidad).
Las comunas vienen por nombre, sin CUT: se resuelven con territorios.cut_comuna().

Los tabulados no publican error estándar, CV ni n por comuna. Se guardan `se_aprox` y
`cv_aprox` derivados del ancho del IC (IC/2/1,96), marcados como aproximados; la
confiabilidad se toma siempre de la nota oficial del INE, no de esta aproximación.

Salidas: percepcion_territorio.parquet, enusc_comunal_experimental.parquet, enusc_meta.json
"""
from __future__ import annotations

import json
import re

import numpy as np
import openpyxl
import pandas as pd

from lib import OUT, fecha_descarga, norm, raw_file, raw_files, write
from territorios import cut_comuna, cut_region

CALIDAD = {"1": "poco_fiable", "2": "no_fiable", "3": "cero_muestral"}


def _txt(x) -> str:
    return "" if x is None else str(x).strip()


def _hoja(ws, anio: int) -> tuple[dict, list[dict]] | None:
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    try:
        h = next(i for i, r in enumerate(rows) if norm(_txt(r[0])) == "region" and norm(_txt(r[1])) == "comuna")
    except StopIteration:
        return None
    head = [norm(_txt(x)) for x in rows[h]]
    i_cat = head.index("categoria") if "categoria" in head else None
    i_val = head.index("total")
    assert head[i_val + 1: i_val + 4] == ["inferior", "superior", "notas"], head

    if anio >= 2025:
        m = re.search(r"^(.*)\[([A-Z0-9_]+)\]\s*$", _txt(rows[0][1]), re.S)
        titulo, codigo = m.group(1).strip(), m.group(2)
    else:
        titulo, codigo = _txt(rows[1][0]), _txt(rows[2][0])
    info = {"indicador": codigo, "titulo": " ".join(titulo.split()),
            "unidad": "hogar" if "hogar" in titulo.lower() else "persona"}

    out = []
    for r in rows[h + 1:]:
        reg, com = _txt(r[0]), _txt(r[1])
        val = r[i_val]
        if not reg or not isinstance(val, (int, float)):
            continue
        if norm(com) == "total nacional":
            nivel, cut = "pais", 0
        elif norm(com) == "total regional":
            nivel, cut = "region", cut_region(reg)
        else:
            nivel, cut = "comuna", cut_comuna(com, region=cut_region(reg))
        notas = {n.strip() for n in re.split(r"[;,\s]+", _txt(r[i_val + 3])) if n.strip()}
        out.append({"nivel": nivel, "cut": cut, "categoria": _txt(r[i_cat]) if i_cat is not None else None,
                    "valor": float(val), "ic_inf": r[i_val + 1], "ic_sup": r[i_val + 2], "notas": ";".join(sorted(notas))})
    return info, out


def tabulados() -> pd.DataFrame:
    partes = []
    for clave, path in raw_files("ine_enusc", r"tabulados comunales").items():
        anio = int(re.search(r"(20\d\d)", clave).group(1))
        wb = openpyxl.load_workbook(path, read_only=True)
        for sn in wb.sheetnames:
            r = _hoja(wb[sn], anio)
            if r is None:
                continue
            info, filas = r
            df = pd.DataFrame(filas)
            df["anio"], df["hoja"] = anio, sn
            for k, v in info.items():
                df[k] = v
            partes.append(df)
    df = pd.concat(partes, ignore_index=True)

    for c in ("valor", "ic_inf", "ic_sup"):
        df[c] = pd.to_numeric(df[c], errors="coerce") * 100  # proporción → porcentaje
    df = df.rename(columns={"valor": "valor_pct"})
    notas = df.notas.str.split(";")
    df["calidad"] = [next((CALIDAD[n] for n in ("3", "2", "1") if n in ns), "fiable") for ns in notas]
    df["confiable"] = df.calidad == "fiable"
    df["subpoblacion"] = notas.map(lambda ns: "4" in ns)
    df["se_aprox"] = (df.ic_sup - df.ic_inf) / (2 * 1.96)
    df["cv_aprox"] = (df.se_aprox / df.valor_pct).where(df.valor_pct > 0)
    df["n_muestral"] = pd.array([pd.NA] * len(df), dtype="Int64")  # no publicado por comuna en los tabulados
    df["fuente"] = "tabulado"
    cols = ["nivel", "cut", "anio", "indicador", "titulo", "unidad", "categoria", "valor_pct", "ic_inf", "ic_sup",
            "se_aprox", "cv_aprox", "n_muestral", "calidad", "confiable", "subpoblacion", "notas", "fuente", "hoja"]
    df = df[cols].sort_values(["anio", "indicador", "categoria", "nivel", "cut"], na_position="first")
    return df.reset_index(drop=True)


def sae() -> pd.DataFrame:
    df = pd.read_excel(raw_file("ine_enusc_sae", r"tabulados sae.*\.xlsx$"), header=2, dtype={0: str})
    df.columns = ["cut", "nombre", "valor", "ic_inf", "ic_sup", "tipo_estimacion", "cv_log"]
    df = df[df.cut.astype(str).str.strip().str.fullmatch(r"\d{4,5}")].copy()
    df["cut_comuna"] = df.cut.astype(int)
    for c in ("valor", "ic_inf", "ic_sup"):
        df[c] = df[c].astype(float) * 100
    # Verifica que el nombre calce con el CUT (detecta códigos corridos).
    mal = [(c, n) for c, n in zip(df.cut_comuna, df.nombre) if cut_comuna(n) != c]
    if mal:
        raise ValueError(f"SAE: nombre y CUT no calzan: {mal}")
    df["tipo_estimacion"] = df.tipo_estimacion.str.strip()
    df["anio"], df["indicador"] = 2024, "VHDV"
    df["titulo"] = "Porcentaje de hogares víctimas de delitos violentos"
    df["experimental"] = True
    return df[["cut_comuna", "anio", "indicador", "titulo", "valor", "ic_inf", "ic_sup", "cv_log", "tipo_estimacion",
               "experimental"]].rename(columns={"valor": "valor_pct"}).reset_index(drop=True)


def _titulos(t: pd.DataFrame) -> dict[int, dict[str, str]]:
    return {a: dict(zip(g.indicador, g.titulo.map(norm))) for a, g in t.groupby("anio")}


def _mismo_titulo(t: pd.DataFrame) -> set[str]:
    ti = _titulos(t)
    return {k for k in ti.get(2023, {}) if ti.get(2025, {}).get(k) == ti[2023][k]}


def _titulo_distinto(t: pd.DataFrame) -> set[str]:
    ti = _titulos(t)
    return {k for k in ti.get(2023, {}) if k in ti.get(2025, {}) and ti[2025][k] != ti[2023][k]}


def main() -> None:
    t = tabulados()
    write(t, "percepcion_territorio")
    s = sae()
    write(s, "enusc_comunal_experimental")
    meta = {
        "tabulados": {int(a): {"comunas": int(g[g.nivel == "comuna"].cut.nunique()), "indicadores": int(g.indicador.nunique())}
                      for a, g in t.groupby("anio")},
        "sae": {"anio": 2024, "comunas": int(len(s))},
        # Solo informativo: el título del tabulado puede cambiar sin que cambie la pregunta (p. ej. PCOS).
        # La comparabilidad que usa el sitio se revisó contra los diccionarios y las síntesis del INE (etl/web.py).
        "mismo_titulo_2023_2025": sorted(_mismo_titulo(t)),
        "titulo_distinto_2023_2025": sorted(_titulo_distinto(t)),
        **fecha_descarga("ine_enusc", r"tabulados comunales"),
    }
    (OUT / "enusc_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print("ENUSC:", json.dumps(meta["tabulados"]), f"| SAE: {len(s)} comunas")


if __name__ == "__main__":
    main()
