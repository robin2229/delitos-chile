"""Descarga capas vectoriales de la BCN (bcn.cl/siit/mapas_vectoriales).

Los enlaces de descarga llevan un número de versión en la ruta
(repositorio/10221/<id>/<version>/archivo.zip), así que se leen desde la página cada
vez: si la BCN publica una versión nueva, el enlace cambia y se baja de nuevo.

Capas: comunas (346, campo cod_comuna = CUT, UTM 19S), provincias y regiones.
"""
from __future__ import annotations

import re
import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from common import Manifest, http  # noqa: E402

PAGE = "https://www.bcn.cl/siit/mapas_vectoriales/index_html"
CAPAS = {"comunas": r"comunas[^\"/]*\.zip", "provincias": r"provincias[^\"/]*\.zip", "regiones": r"regiones[^\"/]*\.zip"}


def main() -> None:
    man = Manifest("bcn_geo")
    s = http(PAGE).decode("utf-8", "ignore")
    links = re.findall(r'href="(https://www\.bcn\.cl/obtienearchivo\?id=[^"]+\.zip)"', s)
    for capa, rx in CAPAS.items():
        url = next((u for u in links if re.search(rx, u, re.I)), None)
        if not url:
            raise RuntimeError(f"No se encontró el enlace de la capa {capa} en {PAGE}")
        if man.tiene_local(capa, url):
            print(f"{capa}: sin cambios ({url.rsplit('/', 3)[-3:]})")
            continue
        body = http(url, timeout=600)
        _, nuevo = man.save_file(capa, body, f"{capa}.zip", url)
        print(f"{capa}: {'nuevo' if nuevo else 'igual'} ({len(body)/1e6:.1f} MB)")
    man.write()


if __name__ == "__main__":
    main()
