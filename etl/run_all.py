"""Regenera todo data/processed/ desde data/raw/ (idempotente).

Uso: python etl/run_all.py [--sin-geo]
     python etl/run_all.py --descargar   # baja primero las fuentes (etl/download/run_all.py)
"""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

PASOS = ["territorios", "poblacion", "delitos", "enusc", "enusc_serie", "enusc_microdatos", "ine_policiales", "homicidios", "geo", "exportar", "web"]


def main() -> int:
    if "--descargar" in sys.argv:
        r = subprocess.run([sys.executable, str(HERE / "download" / "run_all.py")])
        if r.returncode:
            print("La descarga terminó con errores; se procesa lo que haya en data/raw/.")
    pasos = [p for p in PASOS if not (p == "geo" and "--sin-geo" in sys.argv)]
    for p in pasos:
        t = time.time()
        print(f"== {p}", flush=True)
        __import__(p).main()
        print(f"   ({time.time() - t:.1f} s)", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
