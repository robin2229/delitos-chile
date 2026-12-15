"""El descargador debe funcionar en CI, donde data/raw/ parte vacío pero los manifest están en git."""
from __future__ import annotations

import gzip
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "etl" / "download"))
import common  # noqa: E402


def _manifest(tmp_path, monkeypatch):
    monkeypatch.setattr(common, "ROOT", tmp_path)
    monkeypatch.setattr(common, "RAW", tmp_path / "data" / "raw")
    return common.Manifest("prueba")


def test_contenido_igual_y_archivo_ausente_se_restaura(tmp_path, monkeypatch):
    m = _manifest(tmp_path, monkeypatch)
    ruta, nuevo = m.save_file("a", b"hola", "a.txt", "https://x/a", compress=True)
    assert nuevo and ruta.exists()
    ruta.unlink()  # como en CI: el manifest dice que existe, pero no está en disco

    ruta2, nuevo2 = m.save_file("a", b"hola", "a.txt", "https://x/a", compress=True)
    assert not nuevo2, "mismo contenido: no es una versión nueva"
    assert ruta2 == ruta and gzip.decompress(ruta2.read_bytes()) == b"hola"
    assert len(m.data["archivos"]["a"]) == 1


def test_contenido_distinto_es_version_nueva(tmp_path, monkeypatch):
    m = _manifest(tmp_path, monkeypatch)
    m.save_file("a", b"v1", "a.txt", "https://x/a")
    _, nuevo = m.save_file("a", b"v2", "a.txt", "https://x/a")
    assert nuevo and len(m.data["archivos"]["a"]) == 2


def test_tiene_local_exige_archivo_en_disco(tmp_path, monkeypatch):
    m = _manifest(tmp_path, monkeypatch)
    ruta, _ = m.save_file("a", b"x", "a.txt", "https://x/a?v=1")
    assert m.tiene_local("a", "https://x/a?v=1")
    assert not m.tiene_local("a", "https://x/a?v=2")  # URL versionada distinta: hay que bajar
    ruta.unlink()
    assert not m.tiene_local("a", "https://x/a?v=1")  # CI: hay que bajarlo aunque la URL sea igual


def test_datos_sin_publicar_siguen_pendientes(tmp_path, monkeypatch):
    import publicado

    monkeypatch.setattr(publicado, "PUBLICADO", tmp_path / "publicado.json")
    datos = {"cead": {"casos": "a"}, "ine": {"enusc": "b"}}
    monkeypatch.setattr(publicado, "huella", lambda: datos)
    assert publicado.pendientes(datos, publicado.leer()) == ["cead", "ine"]  # nunca se ha publicado
    publicado.marcar()
    assert publicado.pendientes(datos, publicado.leer()) == []
    nuevos = {**datos, "cead": {"casos": "a2"}}
    for _ in range(2):  # la publicación falló: la semana siguiente sigue pendiente
        assert publicado.pendientes(nuevos, publicado.leer()) == ["cead"]
