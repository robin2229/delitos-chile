"""Límites de la BCN → TopoJSON liviano para el mapa.

La capa de comunas de la BCN viene en Web Mercator (EPSG:3857) y pesa 64 MB. Con mapshaper
se reproyecta a WGS84, se simplifica conservando la topología (las comunas vecinas comparten
borde, sin huecos ni traslapes) y se generan las regiones disolviendo las comunas, de modo que
los bordes regionales calcen exactamente con los comunales.

- El polígono con código 0 ("Zona sin demarcar", Campo de Hielo Sur) no es una comuna: va
  en una capa aparte para dibujarlo sin datos.
- Antártica (12202) no tiene polígono en la BCN: el front la muestra como recuadro aparte.

Requiere Node (usa `npx mapshaper`). Salida: data/processed/geo/chile.topojson con capas
comunas, regiones y sin_demarcar.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import zipfile

from lib import OUT, raw_file, read

MAPSHAPER = ["npx", "--yes", "mapshaper@0.6"]
SIMPLIFICAR = "4%"  # porcentaje de vértices que se conservan (visvalingam ponderado)


def main() -> None:
    destino = OUT / "geo"
    destino.mkdir(parents=True, exist_ok=True)
    salida = destino / "chile.topojson"
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(raw_file("bcn_geo", r"^comunas$")) as z:
            for n in z.namelist():
                if n.startswith("comunas."):
                    with z.open(n) as src, open(f"{tmp}/{n}", "wb") as dst:
                        shutil.copyfileobj(src, dst)
        cmd = MAPSHAPER + [
            "-i", f"{tmp}/comunas.shp", "encoding=utf8", "name=comunas",
            "-proj", "wgs84",
            "-simplify", SIMPLIFICAR, "weighted", "keep-shapes",
            "-clean",
            "-each", "cut_comuna=cod_comuna, cut_region=codregion",
            "-filter-fields", "cut_comuna,cut_region",
            # Zona sin demarcar → capa propia
            "-filter", "cut_comuna == 0", "+", "name=sin_demarcar",
            "-filter", "cut_comuna != 0", "target=comunas",
            # Regiones = disolución de comunas (bordes idénticos)
            "-dissolve", "cut_region", "target=comunas", "+", "name=regiones",
            "-o", str(salida), "format=topojson", "target=comunas,regiones,sin_demarcar",
            "quantization=100000", "combine-layers",
        ]
        subprocess.run(cmd, check=True)

    topo = json.loads(salida.read_text())
    cuts = {g["properties"]["cut_comuna"] for g in topo["objects"]["comunas"]["geometries"]}
    terr = set(read("territorios").cut_comuna)
    print(f"geo: {len(cuts)} comunas con polígono; sin polígono: {sorted(terr - cuts)}; "
          f"{salida.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
