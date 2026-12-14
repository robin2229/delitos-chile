"""Descarga el Informe Nacional de Víctimas de Homicidios Consumados (PDF).

Lo elabora el Centro para la Prevención de Homicidios y Delitos Violentos (Subsecretaría de
Prevención del Delito) con datos del Observatorio de Homicidios, validados por el Ministerio
Público; se publica en fiscaliadechile.cl. Es anual y cada edición tiene una URL nueva que no
se puede descubrir de forma automática: al salir el informe de un año nuevo, agregar su URL a
INFORMES (la edición más reciente trae la serie regional completa y las cifras comunales del año).

Uso: python etl/download/homicidios.py
"""
from __future__ import annotations

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from common import Manifest, http  # noqa: E402

INFORMES = {
    2025: "https://www.fiscaliadechile.cl/sites/default/files/2026-03/Informe%20de%20vi%CC%81ctimas%20de%20homicidios%20consumados%202025_VF.pdf",
}


def main() -> None:
    man = Manifest("homicidios")
    for anio, url in sorted(INFORMES.items()):
        body = http(url, timeout=300)
        if not body.startswith(b"%PDF"):
            raise RuntimeError(f"homicidios {anio}: la URL no devolvió un PDF")
        _, nuevo = man.save_file(f"informe {anio}", body, f"informe_homicidios_{anio}.pdf", url)
        print(f"   {'nuevo' if nuevo else 'igual'}: informe {anio} ({len(body) / 1e6:.1f} MB)")
    man.write()


if __name__ == "__main__":
    main()
