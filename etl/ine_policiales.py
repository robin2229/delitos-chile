"""INE – Estadísticas policiales → ine_regional_anual.

De cada publicación anual (Carabineros y PDI) se leen los cuadros "por región, según año"
(denuncias, detenciones en flagrancia, personas detenidas y víctimas). Cada publicación trae
una serie de 10 años revisada; cuando un año aparece en varias publicaciones se usa la más
reciente. Los avances semestrales (-1s) se omiten.

Salida: ine_regional_anual.parquet (institucion, medida, anio, cut_region, valor, publicacion).
cut_region = 0 es el total nacional publicado en el mismo cuadro.
"""
from __future__ import annotations

import re
import warnings

import pandas as pd

from lib import norm, raw_files, write
from territorios import cut_region

MEDIDAS = [  # (regex sobre el título normalizado, medida o None si se toma de la fila)
    (r"denuncias y detenciones", None),
    (r"personas detenidas", "personas_detenidas"),
    (r"victimas", "victimas"),
    (r"denuncias", "denuncias"),
]


def _institucion(archivo: str, capitulo: str) -> str | None:
    c = norm(capitulo)
    if c.endswith(" cch"):
        return "carabineros"
    if c.endswith(" pdi"):
        return "pdi"
    a = norm(archivo)
    return "carabineros" if " cch " in f" {a} " else "pdi" if " pdi " in f" {a} " else None


def _cuadro(df: pd.DataFrame, archivo: str, publicacion: int) -> list[dict]:
    textos = [str(x) for x in df.iloc[:4, 0] if isinstance(x, str)]
    titulo = next((t for t in textos if t.upper().startswith("CUADRO")), None)
    if not titulo:
        return []
    tn = norm(titulo)
    if not re.search(r"\bpor region\b.*\bsegun\b.*\bano\b", tn) or "familia" in tn:
        return []
    medida = next((m for rx, m in MEDIDAS if re.search(rx, tn)), "x")
    if medida == "x":
        return []
    inst = _institucion(archivo, next((t for t in textos if t.upper().startswith("CAP")), ""))
    if inst is None:
        return []
    h = next(i for i in range(len(df)) if any(norm(x) == "total" for x in df.iloc[i] if isinstance(x, str)))
    regiones = {}
    for j, x in enumerate(df.iloc[h]):
        if isinstance(x, str) and j > 0:
            x = re.sub(r"/\d+\s*$", "", x)  # marcas de nota al pie: "Ñuble/3"
            if norm(x) == "total":
                regiones[j] = 0  # total nacional publicado (para validar la suma de regiones)
                continue
            try:
                regiones[j] = cut_region(x)
            except KeyError:
                pass  # Total, variación, "sin información"…
    out = []
    for i in range(h + 1, len(df)):
        etiqueta = df.iat[i, 0]
        m = re.fullmatch(r"\s*(?:([A-Za-zÁÉÍÓÚáéíóú ]+?)\s+)?(\d{4})(?:/\d+)?\s*", str(etiqueta))
        if not m:
            continue
        med = medida or {"denuncias": "denuncias", "detenciones": "detenciones"}.get(norm(m.group(1) or ""))
        if not med:
            continue
        for j, cut in regiones.items():
            v = pd.to_numeric(df.iat[i, j], errors="coerce")
            if pd.notna(v):
                out.append({"institucion": inst, "medida": med, "anio": int(m.group(2)), "cut_region": cut,
                            "valor": float(v), "publicacion": publicacion, "archivo": archivo})
    return out


def main() -> None:
    warnings.filterwarnings("ignore", module="openpyxl")
    filas = []
    for clave, path in raw_files("ine_policiales", r"\.xlsx?$").items():
        if re.search(r"-1s|siniestros", clave, re.I):
            continue
        # Año de la publicación: el del nombre del archivo, no el de la carpeta ("2013-2022__…_cch_2015").
        publicacion = max(int(a) for a in re.findall(r"(20\d\d)", path.name.rsplit("__", 1)[-1]))
        for hoja, df in pd.read_excel(path, sheet_name=None, header=None).items():
            if hoja.strip().isdigit():
                filas += _cuadro(df, path.name, publicacion)
    df = pd.DataFrame(filas)
    llave = ["institucion", "medida", "anio", "cut_region"]
    choques = df[df.duplicated(llave + ["publicacion"], keep=False)]
    if len(choques):
        raise ValueError(f"Cuadros duplicados en una misma publicación:\n{choques.head()}")
    df = df.sort_values("publicacion", kind="stable").drop_duplicates(llave, keep="last")
    df = df.sort_values(["institucion", "medida", "anio", "cut_region"]).reset_index(drop=True)
    write(df, "ine_regional_anual")
    print("INE policiales:")
    print(df.groupby(["institucion", "medida"]).agg(desde=("anio", "min"), hasta=("anio", "max"), filas=("valor", "size")))


if __name__ == "__main__":
    main()
