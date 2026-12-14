"""Corre todos los descargadores y resume qué cambió.

Pensado para ejecutarse de forma programada: cada descargador compara contra su
manifest.json y solo guarda lo que cambió. El código de salida es 0 siempre que no haya
errores; el resumen indica si hay datos nuevos para regenerar data/processed/.

Uso: python etl/download/run_all.py [--sin-cead]
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
RAW = HERE.parents[1] / "data" / "raw"


def huella() -> dict:
    out = {}
    for m in RAW.glob("*/manifest.json"):
        d = json.loads(m.read_text())
        out[m.parent.name] = {k: v[-1]["sha256"] for k, v in d["archivos"].items()}
    return out


def main() -> int:
    antes = huella()
    pasos = [["bcn.py"], ["ine.py"], ["homicidios.py"]] + ([] if "--sin-cead" in sys.argv else [["cead.py"]])
    errores = []
    for p in pasos:
        print(f"== {p[0]}", flush=True)
        r = subprocess.run([sys.executable, str(HERE / p[0]), *p[1:]])
        if r.returncode:
            errores.append(p[0])
    despues = huella()
    cambios = {f: sorted(k for k, h in hs.items() if antes.get(f, {}).get(k) != h) for f, hs in despues.items()}
    cambios = {f: ks for f, ks in cambios.items() if ks}
    print("\nResumen de cambios:", json.dumps({f: len(ks) for f, ks in cambios.items()}, ensure_ascii=False) or "ninguno")
    (RAW / "ultimo_resumen.json").write_text(json.dumps({"cambios": cambios, "errores": errores}, ensure_ascii=False, indent=1))
    return 1 if errores else 0


if __name__ == "__main__":
    sys.exit(main())
