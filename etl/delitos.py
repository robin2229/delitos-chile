"""CEAD → tabla de hechos delitos_comuna_mes.

Cada archivo crudo del CEAD (uno por comuna, y uno por región para validar) es una tabla
HTML con 65 filas de delitos × (años × 12 meses). La tabla mezcla familias, grupos y
subgrupos, y omite niveles cuando un grupo tiene un único hijo con el mismo nombre; por eso
la jerarquía se reconstruye recorriendo el catálogo en orden y consumiendo filas por
nombre. Luego se valida que los subgrupos sumen sus grupos y los grupos sus familias.

Salidas:
  delitos_catalogo.parquet   familia → grupo → subgrupo (códigos y nombres)
  delitos_comuna_mes.parquet cut_comuna, anio, mes, familia, grupo, delito, casos, fuente,
                             poblacion, tasa_100k, variacion_interanual
  cead_region_mes.parquet    totales regionales publicados por el CEAD (solo validación)
  cead_meta.json             último mes publicado y fechas de descarga
"""
from __future__ import annotations

import gzip
import html
import json
import re
from pathlib import Path

import numpy as np
import pandas as pd

from lib import OUT, fecha_descarga, norm, raw_file, raw_files, read, write

FUENTE = "CEAD"
_TR = re.compile(r"<tr[^>]*>(.*?)</tr>", re.S)
_TD = re.compile(r"<t[hd][^>]*>(.*?)</t[hd]>", re.S)


def catalogo() -> pd.DataFrame:
    cat = json.loads(raw_file("cead", r"^catalogo$").read_text())["delitos"]
    nombres = {d["codigo"]: d["nombre"] for d in cat}
    filas = []
    for d in cat:
        if d["nivel"] != "subgrupo":
            continue
        c = d["codigo"]
        g, f = c[:3], c[:1] if not c.startswith("99") else "99"
        filas.append({"familia": int(f), "nombre_familia": nombres[f], "grupo": int(g), "nombre_grupo": nombres[g],
                      "delito": int(c), "nombre_delito": d["nombre"]})
    df = pd.DataFrame(filas)
    # Cada grupo debe pertenecer a una familia del catálogo y cada subgrupo a un grupo.
    assert set(str(x) for x in df.grupo) <= set(nombres) and set(str(x) for x in df.familia) <= set(nombres)
    return df


def _filas(path: Path) -> tuple[list[tuple[int, int]], list[tuple[str, np.ndarray]]]:
    s = gzip.decompress(path.read_bytes()).decode("utf-8", "ignore")
    rows = [[" ".join(html.unescape(re.sub(r"<[^>]+>", "", c)).split()) for c in _TD.findall(r)] for r in _TR.findall(s)]
    i_anios = next(i for i, r in enumerate(rows)
                   if len(r) >= 2 and r[0] == "" and all(re.fullmatch(r"(19|20)\d\d", x) for x in r[1:]))
    anios = [int(a) for a in rows[i_anios][1:]]
    i_mes = next(i for i, r in enumerate(rows) if r and r[0] == "DELITOS O FALTAS")
    meses = [int(m) for m in rows[i_mes][1:]]
    if meses != list(range(1, 13)) * len(anios):
        raise ValueError(f"{path.name}: encabezado de meses inesperado")
    cols = [(a, m) for a in anios for m in range(1, 13)]
    datos = []
    for r in rows[i_mes + 1:]:
        if len(r) != len(cols) + 1:
            continue
        v = np.array([float(x.replace(".", "").replace(",", ".")) for x in r[1:]])
        if not np.all(v == np.round(v)):
            raise ValueError(f"{path.name}: valores no enteros en {r[0]!r}")
        datos.append((r[0], v.astype(np.int64)))
    return cols, datos


def parsear(path: Path, cat: pd.DataFrame) -> tuple[list[tuple[int, int]], dict[int, np.ndarray]]:
    """Devuelve las columnas (año, mes) y un arreglo de casos por código de subgrupo (delito)."""
    cols, datos = _filas(path)
    pos = 0

    def tomar(nombre: str):
        nonlocal pos
        if pos < len(datos) and norm(datos[pos][0]) == norm(nombre):
            pos += 1
            return datos[pos - 1][1]
        return None

    sub: dict[int, np.ndarray] = {}
    grupos_pub, familias_pub = {}, {}
    for f, df_f in cat.groupby("familia", sort=False):
        familias_pub[f] = tomar(df_f.nombre_familia.iloc[0])
        for g, df_g in df_f.groupby("grupo", sort=False):
            grupos_pub[g] = tomar(df_g.nombre_grupo.iloc[0])
            for d, nd in zip(df_g.delito, df_g.nombre_delito):
                v = tomar(nd)
                if v is None:
                    # El CEAD omite el subgrupo cuando es el único del grupo y se llama igual.
                    if len(df_g) == 1 and grupos_pub[g] is not None:
                        v = grupos_pub[g]
                    else:
                        raise ValueError(f"{path.name}: falta el subgrupo {d} {nd!r}")
                sub[d] = v
    if pos != len(datos):
        raise ValueError(f"{path.name}: {len(datos) - pos} filas sin asignar (desde {datos[pos][0]!r})")

    # Validación: los subgrupos suman su grupo y los grupos su familia, donde el CEAD los publica.
    for g, df_g in cat.groupby("grupo"):
        tot = sum(sub[d] for d in df_g.delito)
        if grupos_pub[g] is not None and not np.array_equal(tot, grupos_pub[g]):
            raise ValueError(f"{path.name}: los subgrupos no suman el grupo {g}")
    for f, df_f in cat.groupby("familia"):
        tot = sum(sub[d] for d in df_f.delito)
        if familias_pub[f] is not None and not np.array_equal(tot, familias_pub[f]):
            raise ValueError(f"{path.name}: los grupos no suman la familia {f}")
    return cols, sub


def _largo(cols, sub: dict[int, np.ndarray], **claves) -> pd.DataFrame:
    n = len(cols)
    anio = np.array([a for a, _ in cols], dtype=np.int16)
    mes = np.array([m for _, m in cols], dtype=np.int8)
    partes = [pd.DataFrame({**{k: v for k, v in claves.items()}, "anio": anio, "mes": mes,
                            "delito": np.full(n, d, dtype=np.int32), "casos": v.astype(np.int32)})
              for d, v in sub.items()]
    return pd.concat(partes, ignore_index=True)


def ultimo_mes_publicado(nacional: pd.Series) -> tuple[int, int]:
    """Último (año, mes) con casos a nivel nacional. Los meses no publicados vienen en 0."""
    con_datos = nacional[nacional > 0]
    a, m = con_datos.index.max()
    huecos = nacional[(nacional.index <= (a, m)) & (nacional == 0)]
    if len(huecos):
        raise ValueError(f"Meses en 0 a nivel nacional antes del último publicado: {list(huecos.index)}")
    return int(a), int(m)


def _sin_versiones_viejas(archivos: dict[str, Path]) -> dict[str, Path]:
    """Una región puede estar como archivo completo (region_13) o en tramos (region_13@2005-2010).
    Si hay ambas formas, se usa la descarga más reciente (la carpeta de cada archivo es su fecha)."""
    grupos: dict[str, dict[str, Path]] = {}
    for k, p in archivos.items():
        grupos.setdefault(k.split("@")[0], {})[k] = p
    out = {}
    for base, ks in grupos.items():
        enteros = {k: p for k, p in ks.items() if "@" not in k}
        tramos = {k: p for k, p in ks.items() if "@" in k}
        fecha = lambda d: max(p.parent.parent.name for p in d.values()) if d else ""  # data/raw/cead/<fecha>/casos/x
        out.update(tramos if tramos and fecha(tramos) > fecha(enteros) else enteros or tramos)
    return out


def main() -> None:
    cat = catalogo()
    terr = read("territorios")
    archivos = raw_files("cead", r"^casos/")

    comunas, regiones = [], []
    for clave, path in sorted(_sin_versiones_viejas(archivos).items()):
        cols, sub = parsear(path, cat)
        cod = clave.split("/", 1)[1]
        if cod.startswith("region_"):
            regiones.append(_largo(cols, sub, cut_region=np.int16(cod.split("@")[0].split("_")[1])))
        else:
            comunas.append(_largo(cols, sub, cut_comuna=np.int32(cod)))
    df = pd.concat(comunas, ignore_index=True)
    faltan = set(terr.cut_comuna) - set(df.cut_comuna.unique())
    if faltan:
        raise ValueError(f"Faltan archivos CEAD de {len(faltan)} comunas: {sorted(faltan)[:10]}")

    nacional = df.groupby(["anio", "mes"]).casos.sum()
    ua, um = ultimo_mes_publicado(nacional)
    corte = (df.anio < ua) | ((df.anio == ua) & (df.mes <= um))
    df = df[corte].reset_index(drop=True)

    df = df.merge(cat[["delito", "grupo", "familia"]], on="delito", how="left", validate="many_to_one")
    df["fuente"] = pd.Categorical([FUENTE] * len(df))

    # Población (base 2017) y tasas.
    pob = read("poblacion_comuna_anio")[["cut_comuna", "anio", "poblacion"]]
    df = df.merge(pob, on=["cut_comuna", "anio"], how="left", validate="many_to_one")
    df["tasa_100k"] = (df.casos / df.poblacion * 1e5).astype("float32")

    # Variación interanual contra el mismo mes del año anterior (nula si el año anterior tuvo 0 casos).
    prev = df[["cut_comuna", "delito", "anio", "mes", "casos"]].copy()
    prev["anio"] = prev.anio + 1
    df = df.merge(prev.rename(columns={"casos": "casos_anio_anterior"}), on=["cut_comuna", "delito", "anio", "mes"],
                  how="left")
    with np.errstate(divide="ignore", invalid="ignore"):
        var = (df.casos - df.casos_anio_anterior) / df.casos_anio_anterior
    df["variacion_interanual"] = var.where(df.casos_anio_anterior > 0).astype("float32")
    df = df.drop(columns="casos_anio_anterior")

    df = df[["cut_comuna", "anio", "mes", "familia", "grupo", "delito", "casos", "fuente",
             "poblacion", "tasa_100k", "variacion_interanual"]]
    df = df.sort_values(["cut_comuna", "delito", "anio", "mes"]).reset_index(drop=True)
    write(cat, "delitos_catalogo")
    write(df, "delitos_comuna_mes")

    if regiones:
        reg = pd.concat(regiones, ignore_index=True)
        reg = reg[(reg.anio < ua) | ((reg.anio == ua) & (reg.mes <= um))]
        write(reg.reset_index(drop=True), "cead_region_mes")

    meta = {"fuente": FUENTE, "primer_mes": f"{df.anio.min()}-01", "ultimo_mes": f"{ua}-{um:02d}",
            "comunas": int(df.cut_comuna.nunique()), "filas": int(len(df)),
            **fecha_descarga("cead", r"^casos/")}
    (OUT / "cead_meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f"CEAD: {meta['comunas']} comunas, {meta['primer_mes']} → {meta['ultimo_mes']}, {len(df):,} filas; "
          f"{len({int(r.cut_region.iloc[0]) for r in regiones})} regiones con total oficial para validar")


if __name__ == "__main__":
    main()
