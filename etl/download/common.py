"""Utilidades compartidas por los descargadores.

Cada descarga queda en data/raw/<fuente>/<YYYY-MM-DD>/ sin modificar y se registra
en data/raw/<fuente>/manifest.json con URL, fecha, tamaño y sha256. El hash permite
detectar si la fuente publicó algo nuevo y evitar reprocesar lo que no cambió.
"""
from __future__ import annotations

import datetime as dt
import gzip
import hashlib
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw"
UA = "Mozilla/5.0 (dashboard-delitos-chile; descarga de datos publicos)"
TODAY = dt.date.today().isoformat()


def http(url: str, data: list[tuple[str, str]] | dict | None = None, timeout: int = 180,
         retries: int = 3, headers: dict | None = None) -> bytes:
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    h = {"User-Agent": UA, **(headers or {})}
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, data=body, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"Fallo al descargar {url}: {last}")


def sha256(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


class Manifest:
    def __init__(self, fuente: str):
        self.dir = RAW / fuente
        self.dir.mkdir(parents=True, exist_ok=True)
        self.path = self.dir / "manifest.json"
        self.data = json.loads(self.path.read_text()) if self.path.exists() else {"fuente": fuente, "archivos": {}}

    def last_hash(self, key: str) -> str | None:
        hist = self.data["archivos"].get(key, [])
        return hist[-1]["sha256"] if hist else None

    def save_file(self, key: str, content: bytes, filename: str, url: str, extra: dict | None = None,
                  compress: bool = False) -> tuple[Path, bool]:
        """Guarda el archivo si cambió respecto a la última versión. Devuelve (ruta, es_nuevo).

        compress=True lo guarda como .gz (mismo contenido, comprimido); el sha256 es del original.
        """
        h = sha256(content)
        hist = self.data["archivos"].setdefault(key, [])
        if hist and hist[-1]["sha256"] == h:
            hist[-1]["verificado"] = TODAY
            ruta = ROOT / hist[-1]["ruta"]
            if not ruta.exists():  # CI parte sin data/raw: se restaura el archivo en su ruta registrada
                ruta.parent.mkdir(parents=True, exist_ok=True)
                ruta.write_bytes(gzip.compress(content, 9) if compress else content)
            return ruta, False
        out = self.dir / TODAY / (filename + (".gz" if compress else ""))
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(gzip.compress(content, 9) if compress else content)
        hist.append({"descargado": TODAY, "verificado": TODAY, "url": url, "bytes": len(content),
                     "sha256": h, "ruta": str(out.relative_to(ROOT)), **(extra or {})})
        return out, True

    def tiene_local(self, key: str, url: str) -> bool:
        """True si la última versión registrada vino de esta misma URL y su archivo está en disco."""
        hist = self.data["archivos"].get(key)
        return bool(hist) and hist[-1]["url"] == url and (ROOT / hist[-1]["ruta"]).exists()

    def write(self) -> None:
        self.path.write_text(json.dumps(self.data, ensure_ascii=False, indent=1))
