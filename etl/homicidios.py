"""Homicidios → víctimas de homicidio consumado por región (serie) y por comuna (último año).

Fuente: Informe Nacional de Víctimas de Homicidios Consumados (Centro para la Prevención de
Homicidios y Delitos Violentos, con datos del Observatorio de Homicidios validados por el
Ministerio Público). Cuenta víctimas, no casos policiales: por eso difiere de "Homicidios" del CEAD.

Se lee el PDF con `pdftotext -layout` (poppler) y se extraen:
  - Tabla 1: víctimas por región y año (2018 en adelante).
  - Tabla de cifras comunales: víctimas por comuna del último año. Solo lista comunas con al
    menos una víctima; las demás tuvieron cero.
Se valida que las comunas sumen lo mismo que su región y que las regiones sumen el total nacional.
Las tasas no se toman del informe: el front las calcula con la misma población que el resto del sitio.

Salidas: homicidios_region_anio.parquet (anio, cut_region, victimas)
         homicidios_comuna_anio.parquet (anio, cut_comuna, victimas)
"""
from __future__ import annotations

import re
import subprocess

import pandas as pd

from lib import manifest, ROOT, write
from territorios import cut_comuna, cut_region

NUM = r"\d{1,3}(?:\.\d{3})*"


def _entero(s: str) -> int:
    return int(s.replace(".", ""))


def texto(pdf) -> str:
    return subprocess.run(["pdftotext", "-layout", str(pdf), "-"], check=True, capture_output=True, text=True).stdout


def tabla_regiones(t: str) -> tuple[list[int], dict[str, list[int]], list[int]]:
    """Tabla 1: años, víctimas por región (nombre tal como viene) y total nacional."""
    ini = t.index("Tabla 1:")
    fin = t.index("Total nacional", ini)
    bloque = t[ini:t.index("\n", fin)].splitlines()
    anios = next([int(x) for x in re.findall(r"\b(20\d\d)\b", l)] for l in bloque if len(re.findall(r"\b20\d\d\b", l)) >= 5)
    filas: dict[str, list[int]] = {}
    total: list[int] = []
    previo = ""
    for i, l in enumerate(bloque):
        nums = re.findall(rf"(?<![\d.]){NUM}(?![\d.])", l)
        nombre = re.sub(rf"\s+{NUM}.*$", "", l).strip() if nums else l.strip()
        if len(nums) == len(anios) and not re.fullmatch(r"20\d\d", nums[0]):
            vals = [_entero(x) for x in nums]
            if not nombre:  # nombre partido en dos líneas: "Arica y" / números / "Parinacota"
                siguiente = bloque[i + 1].strip() if i + 1 < len(bloque) else ""
                nombre = f"{previo} {siguiente}".strip()
            if nombre.lower().startswith("total nacional"):
                total = vals
            else:
                filas[nombre] = vals
        previo = nombre if not nums else ""
    return anios, filas, total


def tabla_comunas(t: str) -> tuple[int, list[tuple[str, str, int]]]:
    """Cifras comunales: (año, [(región, comuna, víctimas)])."""
    ini = t.index("CIFRAS COMUNALES", t.index("Tabla 1:"))
    anio = int(re.search(r"CIFRAS COMUNALES (20\d\d)", t[ini:ini + 60]).group(1))
    filas = []
    for l in t[ini:].splitlines():
        partes = re.split(r"\s{2,}", l.strip())
        if len(partes) == 3 and re.fullmatch(r"\d+", partes[2]):
            filas.append((partes[0], partes[1], int(partes[2])))
    return anio, filas


def main() -> None:
    hist = manifest("homicidios")["archivos"]
    ultimo = max(hist, key=lambda k: int(k.split()[-1]))
    t = texto(ROOT / hist[ultimo][-1]["ruta"])

    anios, regiones, total = tabla_regiones(t)
    if len(regiones) != 16:
        raise ValueError(f"homicidios: se esperaban 16 regiones en la Tabla 1, hay {len(regiones)}: {list(regiones)}")
    reg = pd.DataFrame([{"anio": a, "cut_region": cut_region(n), "victimas": v}
                        for n, vals in regiones.items() for a, v in zip(anios, vals)])
    suma = reg.groupby("anio").victimas.sum()
    if suma.tolist() != total:
        raise ValueError(f"homicidios: las regiones suman {suma.tolist()} y el total nacional es {total}")

    anio_c, comunas = tabla_comunas(t)
    com = pd.DataFrame([{"anio": anio_c, "cut_comuna": cut_comuna(c, cut_region(r)), "victimas": v, "cut_region": cut_region(r)}
                        for r, c, v in comunas])
    if com.cut_comuna.duplicated().any():
        raise ValueError("homicidios: comuna repetida en las cifras comunales")
    por_region = com.groupby("cut_region").victimas.sum()
    esperado = reg[reg.anio == anio_c].set_index("cut_region").victimas
    dif = (por_region.reindex(esperado.index, fill_value=0) - esperado)
    if dif.any():
        raise ValueError(f"homicidios: comunas no suman su región en {anio_c}: {dif[dif != 0].to_dict()}")

    write(reg.sort_values(["anio", "cut_region"]), "homicidios_region_anio")
    write(com[["anio", "cut_comuna", "victimas"]].sort_values("cut_comuna"), "homicidios_comuna_anio")
    print(f"   homicidios: {anios[0]}-{anios[-1]} por región (país {anio_c}: {total[-1]}); "
          f"{len(com)} comunas con víctimas en {anio_c}")


if __name__ == "__main__":
    main()
