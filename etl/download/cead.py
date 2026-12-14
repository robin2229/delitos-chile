"""Descarga casos policiales del CEAD (cead.minsegpublica.gob.cl).

Una consulta por comuna devuelve todos los años (2005 en adelante) x 12 meses x
familia/grupo/subgrupo. La respuesta es una tabla HTML con extensión .xls; se guarda
tal cual y se parsea en el ETL. Si se piden varias comunas juntas, el CEAD las suma,
por eso se consulta comuna por comuna.

También baja el total de cada región (sin filtro de comuna), que el ETL usa para
validar que la suma de las comunas cuadre con la cifra oficial.

Uso: python etl/download/cead.py [--tipo casos|denuncias|detenciones] [--comunas 13101,5101] [--sin-regiones] [--pausa 1.5]
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from common import Manifest, http  # noqa: E402

BASE = "https://cead.minsegpublica.gob.cl"
PAGE = BASE + "/estadisticas-delictuales/"
ENDPOINT = BASE + "/wp-content/themes/gobcl-wp-master/data/get_estadisticas_delictuales.php"
TIPOS = {"casos": "1,2", "denuncias": "2", "detenciones": "1", "aprehendidos": "3"}


def catalogo() -> dict:
    """Lee del formulario del CEAD la lista de territorios, delitos y años disponibles."""
    s = http(PAGE).decode("utf-8", "ignore")

    def options(sel_id):
        blk = re.search(rf'<select[^>]*id="{sel_id}"[^>]*>(.*?)</select>', s, re.S).group(1)
        return [(v, " ".join(html.unescape(re.sub("<[^>]+>", "", t)).split()))
                for v, t in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>(.*?)</option>', blk, re.S)]

    terr = options("territorial-select")
    delitos = options("delitos-select")
    temporal = options("temporalidad-select")
    anios = [int(v) for v, _ in temporal if len(v) == 4]
    # Orden del select: país (99), 16 regiones, 56 provincias, 346 comunas. Las comunas
    # tienen código CUT de 4-5 dígitos; región = cut // 1000.
    comunas = [{"cut": int(v), "nombre": t, "cut_region": int(v) // 1000} for v, t in terr if len(v) >= 4]
    regiones = [{"cut": int(v), "nombre": t} for v, t in terr if t.startswith("Región")]
    return {"anios": sorted(anios), "comunas": comunas, "regiones": regiones,
            "delitos": [{"codigo": v, "nombre": t, "nivel": {1: "familia", 2: "familia", 3: "grupo", 5: "subgrupo"}[len(v)]}
                        for v, t in delitos]}


def consulta(cut: int | None, cut_region: int, anios: list[int], subgrupos: list[str], tipo: str) -> list[tuple[str, str]]:
    d = [("medida", "1"), ("tipoVal", TIPOS[tipo]), ("seleccion", "2"), ("descarga", "true"),
         ("idReporte", "reportesEstadisticos-porDelito"), ("region[]", str(cut_region))]
    if cut is not None:
        d.append(("comuna[]", str(cut)))
    d += [("anio[]", str(a)) for a in anios]
    d += [("mes[]", str(m)) for m in range(1, 13)]
    d += [("subgrupo[]", s) for s in subgrupos]
    return d


TRAMO = 6  # años por consulta cuando hay que partir una región


def _bajar(cut, cut_region, anios, subgrupos, tipo, clave) -> bytes:
    body = http(ENDPOINT, consulta(cut, cut_region, anios, subgrupos, tipo), headers={"Referer": PAGE},
                timeout=300)
    if b"<table" not in body[:2000]:
        raise RuntimeError(f"Respuesta inesperada para {clave}: {body[:200]!r}")
    return body


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tipo", default="casos", choices=TIPOS)
    ap.add_argument("--comunas", help="lista de CUT separada por comas (por defecto, todas)")
    ap.add_argument("--sin-regiones", action="store_true", help="no bajar los totales regionales")
    ap.add_argument("--pausa", type=float, default=1.5, help="segundos entre consultas")
    a = ap.parse_args()

    man = Manifest("cead")
    cat = catalogo()
    man.save_file("catalogo", json.dumps(cat, ensure_ascii=False, indent=1).encode(), "catalogo.json", PAGE)
    subgrupos = [d["codigo"] for d in cat["delitos"] if d["nivel"] == "subgrupo"]
    comunas = cat["comunas"]
    if a.comunas:
        sel = {int(x) for x in a.comunas.split(",")}
        comunas = [c for c in comunas if c["cut"] in sel]
    print(f"CEAD: {len(comunas)} comunas, años {cat['anios'][0]}-{cat['anios'][-1]}, {len(subgrupos)} subgrupos, tipo={a.tipo}")

    # Unidades a consultar: cada comuna y, salvo --sin-regiones o --comunas, cada región completa.
    unidades = [(c["cut"], c["cut_region"], str(c["cut"]), c["nombre"]) for c in comunas]
    if not (a.sin_regiones or a.comunas):
        unidades += [(None, r["cut"], f"region_{r['cut']}", r["nombre"]) for r in cat["regiones"]]

    nuevos = 0
    for i, (cut, cut_region, clave, nombre) in enumerate(unidades, 1):
        # Las consultas grandes (p. ej. la Región Metropolitana completa) pueden agotar el tiempo
        # del servidor (504); en ese caso se parten en tramos de años: <clave>@<desde>-<hasta>.
        try:
            tramos = [(clave, cat["anios"], _bajar(cut, cut_region, cat["anios"], subgrupos, a.tipo, clave))]
        except RuntimeError as e:
            if cut is not None:
                raise
            print(f"  {clave}: {e}; se baja por tramos de {TRAMO} años")
            tramos = []
            for k in range(0, len(cat["anios"]), TRAMO):
                anios = cat["anios"][k:k + TRAMO]
                sub_clave = f"{clave}@{anios[0]}-{anios[-1]}"
                tramos.append((sub_clave, anios, _bajar(cut, cut_region, anios, subgrupos, a.tipo, sub_clave)))
        for k, anios, body in tramos:
            _, nuevo = man.save_file(f"{a.tipo}/{k}", body, f"{a.tipo}/{k}.xls", ENDPOINT,
                                     {"territorio": nombre, "anios": [anios[0], anios[-1]]}, compress=True)
            nuevos += nuevo
        if i % 25 == 0:
            man.write()
            print(f"  {i}/{len(unidades)} ({nuevos} con cambios)")
        time.sleep(a.pausa)
    man.write()
    print(f"Listo: {len(unidades)} consultas, {nuevos} archivos nuevos o modificados.")


if __name__ == "__main__":
    main()
