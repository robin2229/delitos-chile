"""Utilidades comunes del ETL: rutas, lectura de manifests y normalización de nombres."""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
ETL = ROOT / "etl"


def norm(s: object) -> str:
    """Nombre normalizado para cruzar y buscar: sin tildes, minúsculas, solo letras/dígitos."""
    s = re.sub(r"['\u2019\u00b4`]", "", str(s))  # apóstrofos: O'Higgins, O´Higgins, O’Higgins
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def manifest(fuente: str) -> dict:
    return json.loads((RAW / fuente / "manifest.json").read_text())


def raw_files(fuente: str, patron: str = ".*") -> dict[str, Path]:
    """Última versión descargada de cada archivo de una fuente cuya clave calza con `patron`."""
    out = {}
    for clave, hist in manifest(fuente)["archivos"].items():
        if re.search(patron, clave, re.I):
            out[clave] = ROOT / hist[-1]["ruta"]
    return out


def raw_file(fuente: str, patron: str) -> Path:
    f = raw_files(fuente, patron)
    if len(f) != 1:
        raise LookupError(f"Se esperaba 1 archivo de {fuente} que calce con {patron!r}; hay {len(f)}: {list(f)}")
    return next(iter(f.values()))


def fecha_descarga(fuente: str, patron: str = ".*") -> dict:
    """Fechas de descarga y de última verificación (para la sección 'Acerca de los datos')."""
    hs = [h[-1] for k, h in manifest(fuente)["archivos"].items() if re.search(patron, k, re.I)]
    return {"descargado": max(h["descargado"] for h in hs), "verificado": max(h["verificado"] for h in hs)}


def write(df: pd.DataFrame, nombre: str) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    p = OUT / f"{nombre}.parquet"
    df.to_parquet(p, index=False, compression="zstd")
    return p


def read(nombre: str) -> pd.DataFrame:
    return pd.read_parquet(OUT / f"{nombre}.parquet")
