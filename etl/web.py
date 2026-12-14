"""Datos para el front (web/public/data/), generados desde data/processed/.

- casos.bin   cubo denso Uint16 little-endian [comuna][delito][mes] con los casos CEAD.
              ~8,7 MB sin comprimir, ~1,8 MB con gzip (el hosting lo comprime). Con él, el
              navegador calcula cualquier combinación de período × delito × territorio.
- cubo.json   índices del cubo: orden de comunas y delitos, primer y último mes, población
              por comuna y año, regiones.
- territorios.json, delitos_catalogo.json, meta.json, chile.topojson (copias).
"""
from __future__ import annotations

import json
import shutil

import numpy as np

from lib import OUT, ROOT, read

DEST = ROOT / "web" / "public" / "data"


def main() -> None:
    DEST.mkdir(parents=True, exist_ok=True)
    d = read("delitos_comuna_mes")
    terr = read("territorios")
    cat = read("delitos_catalogo")
    comunas = terr.cut_comuna.tolist()  # orden norte → sur
    delitos = cat.delito.tolist()       # orden del catálogo
    a0, m0 = int(d.anio.min()), 1
    ua = int(d.anio.max())
    um = int(d[d.anio == ua].mes.max())
    n_meses = (ua - a0) * 12 + um

    if d.casos.max() > np.iinfo(np.uint16).max:
        raise ValueError("casos excede Uint16: cambiar el tipo del cubo")
    ic = {c: i for i, c in enumerate(comunas)}
    idl = {x: i for i, x in enumerate(delitos)}
    cubo = np.zeros((len(comunas), len(delitos), n_meses), dtype="<u2")
    t = (d.anio.to_numpy() - a0) * 12 + d.mes.to_numpy() - 1
    cubo[d.cut_comuna.map(ic).to_numpy(), d.delito.map(idl).to_numpy(), t] = d.casos.to_numpy()
    (DEST / "casos.bin").write_bytes(cubo.tobytes())

    pob = read("poblacion_comuna_anio")
    anios = list(range(a0, ua + 1))
    pt = pob[pob.anio.isin(anios)].pivot(index="cut_comuna", columns="anio", values="poblacion").loc[comunas, anios]
    regiones = read("regiones").sort_values("orden")
    indice = {
        "inicio": [a0, m0], "fin": [ua, um], "meses": n_meses,
        "comunas": comunas, "delitos": delitos,
        "region_de_comuna": terr.cut_region.tolist(),
        "anios_poblacion": anios, "poblacion": pt.to_numpy().astype(int).tolist(),
        "regiones": [{"cut": int(r.cut_region), "nombre": r.nombre_region, "corto": r.region_corto}
                     for r in regiones.itertuples()],
    }
    (DEST / "cubo.json").write_text(json.dumps(indice, ensure_ascii=False, separators=(",", ":")))

    for f in ("territorios.json", "delitos_catalogo.json", "meta.json"):
        shutil.copy(OUT / "json" / f, DEST / f)
    shutil.copy(OUT / "geo" / "chile.topojson", DEST / "chile.topojson")
    print(f"web: cubo {cubo.shape} ({cubo.nbytes / 1e6:.1f} MB) → {DEST.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
