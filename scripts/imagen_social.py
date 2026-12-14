"""Imagen para compartir el enlace (web/public/social.png, 1200 × 630) y el ícono del sitio.

Mapa de comunas del Gran Santiago (ventana urbana) y de Chile continental coloreadas por tasa de robos de los últimos
12 meses (misma definición y paleta que el sitio). No lleva cifras ni fechas para que siga siendo válida
aunque los datos se actualicen cada semana. Se rehace a mano cuando cambie el diseño:

    .venv/bin/python scripts/imagen_social.py

Necesita Google Chrome (lo usa sin ventana para pasar el HTML a PNG).
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "etl"))
from lib import read  # noqa: E402

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
AZUL = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]  # web/src/colores.ts
GRUPOS_ROBO = [201, 202, 601, 602, 603]  # web/src/calc.ts
FUENTES = ROOT / "web" / "node_modules" / "@fontsource" / "atkinson-hyperlegible" / "files"
# Ventana urbana del Gran Santiago (lon0, lat0, lon1, lat1); las comunas se recortan en el borde.
VENTANA_SANTIAGO = (-70.86, -33.64, -70.46, -33.33)


def anillos(topo: dict, objeto: str) -> dict[int, list[list[tuple[float, float]]]]:
    """Polígonos (lon, lat) por CUT desde un TopoJSON cuantizado."""
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcos = []
    for arco in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arco:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcos.append(pts)

    def anillo(ids):
        out = []
        for i in ids:
            a = arcos[i] if i >= 0 else arcos[~i][::-1]
            out.extend(a if not out else a[1:])
        return out

    res: dict[int, list] = {}
    for g in topo["objects"][objeto]["geometries"]:
        cut = int(g["properties"].get("cut_comuna") or g["properties"]["cut_region"])
        polis = g["arcs"] if g["type"] == "MultiPolygon" else [g["arcs"]] if g["type"] == "Polygon" else []
        res.setdefault(cut, []).extend(anillo(r) for p in polis for r in p)
    return res


def tasas() -> dict[int, float]:
    """Robos por 100.000 habitantes, últimos 12 meses con datos."""
    d = read("delitos_comuna_mes")
    d = d[d.grupo.isin(GRUPOS_ROBO)]
    t = d.anio * 12 + d.mes
    d = d[t > t.max() - 12]
    casos = d.groupby("cut_comuna").casos.sum()
    pob = read("poblacion_comuna_anio")
    pob = pob[pob.anio == int(d.anio.max())].set_index("cut_comuna").poblacion
    return (casos / pob.reindex(casos.index) * 1e5).dropna().to_dict()


def svg_mapa(polis: dict, color: dict, caja: tuple, ancho: float, alto: float, borde: str, trazo: float) -> str:
    """Proyección equirectangular con corrección de latitud media, centrada en la caja."""
    lon0, lat0, lon1, lat1 = caja
    k = np.cos(np.radians((lat0 + lat1) / 2))
    esc = min(ancho / ((lon1 - lon0) * k), alto / (lat1 - lat0))
    ox = (ancho - (lon1 - lon0) * k * esc) / 2
    oy = (alto - (lat1 - lat0) * esc) / 2
    partes = []
    for cut, rings in polis.items():
        if cut not in color:
            continue
        d = "".join("M" + "L".join(f"{ox + (x - lon0) * k * esc:.1f},{oy + (lat1 - y) * esc:.1f}" for x, y in r) + "Z" for r in rings)
        partes.append(f'<path d="{d}" fill="{color[cut]}" stroke="{borde}" stroke-width="{trazo}" stroke-linejoin="round"/>')
    return f'<svg width="{ancho}" height="{alto}" viewBox="0 0 {ancho} {alto}" style="overflow:hidden">{"".join(partes)}</svg>'


def caja_de(polis: dict, cuts) -> tuple:
    xs = [x for c in cuts for r in polis[c] for x, _ in r]
    ys = [y for c in cuts for r in polis[c] for _, y in r]
    return min(xs), min(ys), max(xs), max(ys)


def html(topo: dict) -> str:
    comunas = anillos(topo, "comunas")
    t = tasas()
    cortes = np.quantile(list(t.values()), np.linspace(0, 1, len(AZUL) + 1)[1:-1])
    color = {c: AZUL[int(np.searchsorted(cortes, v, side="right"))] for c, v in t.items() if c in comunas}
    rm = {c: comunas[c] for c in color if c // 1000 == 13}
    # Chile continental: fuera Isla de Pascua y Juan Fernández (al oeste de -78°).
    cont = {c: [r for r in rr if min(x for x, _ in r) > -78] for c, rr in comunas.items()}
    cont = {c: rr for c, rr in cont.items() if rr}
    caja_chile = caja_de(cont, [c for c in cont if c in color])
    mapa_gs = svg_mapa(rm, color, VENTANA_SANTIAGO, 500, 630, "#ffffff", 1.4)
    mapa_cl = svg_mapa(cont, color, caja_chile, 120, 560, "#ffffff", 0.15)
    leyenda = "".join(f'<i style="background:{c}"></i>' for c in AZUL)
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: A; font-weight: 400; src: url("{(FUENTES / 'atkinson-hyperlegible-latin-400-normal.woff2').as_uri()}"); }}
@font-face {{ font-family: A; font-weight: 700; src: url("{(FUENTES / 'atkinson-hyperlegible-latin-700-normal.woff2').as_uri()}"); }}
* {{ margin: 0; box-sizing: border-box; }}
body {{ width: 1200px; height: 630px; background: #eef0ef; font-family: A, sans-serif; color: #16191d; overflow: hidden; }}
.tarjeta {{ position: absolute; inset: 0; display: grid; grid-template-columns: 540px 1fr 150px; }}
.texto {{ padding: 64px 0 56px 64px; display: flex; flex-direction: column; }}
h1 {{ font-size: 64px; line-height: 1.02; letter-spacing: -0.02em; font-weight: 700; }}
p.bajada {{ margin-top: 26px; font-size: 25px; line-height: 1.35; color: #3b4148; max-width: 430px; }}
.leyenda {{ margin-top: auto; font-size: 17px; color: #59616a; }}
.leyenda div {{ display: flex; gap: 3px; margin: 8px 0 4px; }}
.leyenda i {{ width: 34px; height: 12px; border-radius: 2px; }}
.pie {{ margin-top: 28px; font-size: 19px; color: #16191d; }}
.pie b {{ font-weight: 700; }}
.gs {{ display: flex; align-items: center; justify-content: center; overflow: hidden; }}
.cl {{ display: flex; align-items: center; justify-content: center; background: #e4e7e6; }}
.rotulo {{ position: absolute; font-size: 15px; color: #59616a; }}
.rotulo.fondo {{ background: #eef0efe6; padding: 3px 8px; border-radius: 4px; color: #16191d; }}
</style></head><body><div class="tarjeta">
<div class="texto">
  <h1>Delitos en Chile por comuna</h1>
  <p class="bajada">Casos policiales, percepción de inseguridad y victimización en las 346 comunas, con datos oficiales. Se actualiza cada semana.</p>
  <div class="leyenda">Robos por habitante, últimos 12 meses<div>{leyenda}</div>menos&nbsp;&nbsp;→&nbsp;&nbsp;más</div>
  <div class="pie"><b>delitos-chile.protonproducciones.cl</b><br>Desarrollado por Robin de Protón Producciones</div>
</div>
<div class="gs">{mapa_gs}</div>
<div class="cl">{mapa_cl}</div>
</div>
<span class="rotulo fondo" style="left:556px;bottom:14px">Gran Santiago</span>
<span class="rotulo" style="right:12px;bottom:10px">Chile continental</span>
</body></html>"""


ICONO = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7" fill="#0e3d7e"/>
<rect x="6" y="6" width="9" height="9" rx="1.5" fill="#cce3fd"/>
<rect x="17" y="6" width="9" height="9" rx="1.5" fill="#6aabf1"/>
<rect x="6" y="17" width="9" height="9" rx="1.5" fill="#338ced"/>
<rect x="17" y="17" width="9" height="9" rx="1.5" fill="#9dc8f7"/>
</svg>
"""


def main() -> None:
    topo = json.loads((ROOT / "data" / "processed" / "geo" / "chile.topojson").read_text())
    destino = ROOT / "web" / "public"
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "social.html"
        f.write_text(html(topo))
        png = destino / "social.png"
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                        f"--screenshot={png}", "--window-size=1200,630", "--virtual-time-budget=2000", f.as_uri()],
                       check=True, capture_output=True)
    (destino / "icono.svg").write_text(ICONO)
    print(f"{png.relative_to(ROOT)} ({png.stat().st_size / 1e3:.0f} KB) y web/public/icono.svg")


if __name__ == "__main__":
    main()
