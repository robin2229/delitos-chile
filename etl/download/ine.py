"""Descarga archivos del INE (ine.gob.cl).

Las páginas del INE (Sitefinity) listan sus archivos con dos endpoints JSON por página:
  POST <pagina>/hijosCarpeta/  {idFolder}  -> subcarpetas
  POST <pagina>/getArchivos/   {idFolder}  -> documentos (Titulo, Tipo, Peso, Url)
Se recorre el árbol completo, se guarda el inventario (sirve para detectar archivos
nuevos) y se descargan solo los archivos que calzan con las reglas de SELECCION.

Uso: python etl/download/ine.py [--solo-inventario] [--incluir-grandes]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.parse

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from common import Manifest, http  # noqa: E402

BASE = "https://www.ine.gob.cl"
PAGINAS = {
    "policiales": "/estadisticas-por-tema/sociedad-y-condiciones-de-vida/estadisticas-policiales-y-judiciales",
    "enusc": "/estadisticas-por-tema/sociedad-y-condiciones-de-vida/seguridad-ciudadana",
    "enusc_sae": "/estadisticas-experimentales/seguridad-ciudadana",
    "poblacion": "/estadisticas-por-tema/demografia-y-poblacion/estimaciones-y-proyecciones-de-poblacion",
}

# (pagina, regex sobre "ruta > titulo.ext", motivo). Se evalúa en minúsculas.
SELECCION = [
    ("policiales", r"cuadros estad.*estad[ií]sticas policiales.*\.xlsx?$", "Denuncias/detenciones anuales INE (contexto y validación)"),
    ("enusc", r"cuadros estad.*tabulados (comunales|regionales)", "Tabulados oficiales ENUSC comunales y regionales"),
    ("enusc", r"manuales.*diccionario", "Libro de códigos de cada año"),
    ("enusc", r"bases de datos > 2025.*interanual.*\.csv$", "Base interanual 2008-2025 (serie regional larga)"),
    ("enusc", r"bases de datos > 2025 > base de datos - enusc 2025\.rds$", "Microdatos ENUSC 2025 en .rds (26 MB; indicadores que no están tabulados)"),
    ("enusc", r"bases de datos > 2023 > base de datos - enusc 2023 \(actualizacion 2025\)\.zip$", "Microdatos ENUSC 2023 con factores actualizados (comparables con 2025)"),
    ("enusc_sae", r"\.xlsx?$", "Estimaciones comunales experimentales (SAE)"),
    ("enusc_sae", r"metodol", "Metodología SAE"),
    ("poblacion", r"base 2017.*comunas\.csv$", "Proyecciones comunales base 2017 (2002-2035)"),
    ("poblacion", r"base 2024.*(base de datos|tabulados)\.xlsx$", "Proyecciones base Censo 2024 (regional)"),
    ("poblacion", r"base 2024.*comun", "Proyecciones comunales base 2024 (cuando se publiquen)"),
]
# Microdatos por año: muy grandes (CSV de 200-660 MB). Solo con --incluir-grandes.
GRANDES = [("enusc", r"bases de datos > (2023|2025) > .*(enusc 2025|actualizacion 2025|fe-actualizado).*\.(csv|zip)$",
            "Microdatos ENUSC 2023 y 2025 (para indicadores comunales que no estén tabulados)")]


def _post(pagina: str, ep: str, fid: str) -> dict:
    return json.loads(http(f"{BASE}{pagina}/{ep}/", {"idFolder": fid}, headers={"X-Requested-With": "XMLHttpRequest"}))


def inventario(pagina: str) -> list[dict]:
    s = http(BASE + pagina).decode("utf-8", "ignore")
    raices = [(re.sub(r"<[^>]+>|\s+", " ", s[m.end():m.end() + 200]).strip().split("  ")[0].strip(), m.group(1))
              for m in re.finditer(r'<[^>]*data-folder="([^"]+)"[^>]*>', s)]
    out: list[dict] = []

    def walk(fid, ruta):
        d = _post(pagina, "hijosCarpeta", fid)
        time.sleep(0.2)
        if d.get("folder"):
            for f in d["folder"]:
                walk(f["Id"], ruta + [f["Titulo"].strip()])
        else:
            for x in _post(pagina, "getArchivos", fid).get("documento") or []:
                out.append({"ruta": " > ".join(ruta), "titulo": x["Titulo"].strip(), "tipo": x["Tipo"].lower(),
                            "bytes": x["Peso"], "url": x["Url"].replace("http:", "https:")})
            time.sleep(0.2)

    for nombre, fid in raices:
        walk(fid, [nombre])
    return out


def nombre_archivo(doc: dict) -> str:
    base = re.sub(r"[^\w\-.]+", "_", f"{doc['ruta']}__{doc['titulo']}".lower(), flags=re.UNICODE).strip("_")
    return base[:180] + doc["tipo"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--solo-inventario", action="store_true")
    ap.add_argument("--incluir-grandes", action="store_true")
    a = ap.parse_args()
    reglas = SELECCION + (GRANDES if a.incluir_grandes else [])

    for clave, pagina in PAGINAS.items():
        man = Manifest(f"ine_{clave}")
        inv = inventario(pagina)
        _, cambio = man.save_file("inventario", json.dumps(inv, ensure_ascii=False, indent=1).encode(),
                                  "inventario.json", BASE + pagina)
        print(f"[{clave}] {len(inv)} archivos en el sitio{' (inventario cambió)' if cambio else ''}")
        if a.solo_inventario:
            man.write()
            continue
        for doc in inv:
            texto = f"{doc['ruta']} > {doc['titulo']}{doc['tipo']}".lower()
            motivo = next((m for p, rx, m in reglas if p == clave and re.search(rx, texto)), None)
            if not motivo:
                continue
            key = f"{doc['ruta']} > {doc['titulo']}{doc['tipo']}"
            # Evita volver a bajar archivos grandes si el INE no cambió su URL versionada (?sfvrsn=...).
            if man.tiene_local(key, doc["url"]):
                man.data["archivos"][key][-1]["verificado"] = __import__("common").TODAY
                continue
            url = urllib.parse.quote(doc["url"], safe=":/?&=%")
            body = http(url, timeout=900)
            _, nuevo = man.save_file(key, body, nombre_archivo(doc), doc["url"], {"motivo": motivo})
            print(f"   {'nuevo' if nuevo else 'igual'}: {key} ({len(body)/1e6:.1f} MB)")
            time.sleep(0.5)
        man.write()


if __name__ == "__main__":
    main()
