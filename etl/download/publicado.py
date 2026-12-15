"""Compara los datos descargados con los del último sitio publicado.

El resumen de run_all.py solo dice qué cambió en esa descarga. Si luego falla el ETL, un test o la
publicación, la corrida siguiente no vería cambios y los datos nuevos quedarían sin publicar. Por eso
se guarda la huella (sha256 de cada archivo) de lo que efectivamente se publicó.

Uso: python etl/download/publicado.py contar   # cuántas fuentes tienen datos sin publicar
     python etl/download/publicado.py marcar   # lo descargado ya está publicado
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from run_all import RAW, huella  # noqa: E402

PUBLICADO = RAW / "publicado.json"


def pendientes(actual: dict, publicado: dict) -> list[str]:
    return sorted(f for f, archivos in actual.items() if archivos != publicado.get(f))


def leer() -> dict:
    """Sin registro (o ilegible) todo cuenta como pendiente: publicar de más no hace daño."""
    try:
        return json.loads(PUBLICADO.read_text())
    except (FileNotFoundError, ValueError):
        return {}


def marcar() -> None:
    tmp = PUBLICADO.with_suffix(".tmp")
    tmp.write_text(json.dumps(huella(), ensure_ascii=False, indent=1))
    os.replace(tmp, PUBLICADO)


if __name__ == "__main__":
    orden = sys.argv[1:]
    if orden == ["contar"]:
        print(len(pendientes(huella(), leer())))
    elif orden == ["marcar"]:
        marcar()
    else:
        sys.exit(__doc__)
