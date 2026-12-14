"""JSON livianos para el front (búsqueda, catálogo, metadatos) y comparación CEAD vs INE.

Los datos pesados quedan en Parquet; el front los leerá con DuckDB-WASM o con JSON
precalculados por vista, que se definen en la fase del mapa.
"""
from __future__ import annotations

import datetime as dt
import json

import pandas as pd

from lib import OUT, fecha_descarga, read


def comparacion_cead_ine() -> pd.DataFrame:
    """Totales anuales nacionales: casos policiales CEAD vs denuncias + detenciones INE.

    Son definiciones distintas (el CEAD consolida Carabineros + PDI con su propia
    clasificación; el INE publica cada institución por separado y Carabineros incluye
    detenciones en flagrancia, la PDI solo denuncias). La diferencia se documenta, no se corrige.
    """
    d = read("delitos_comuna_mes")
    meses = d.groupby("anio").mes.nunique()
    cead = d[d.anio.isin(meses[meses == 12].index)].groupby("anio").casos.sum().rename("cead_casos")
    ine = read("ine_regional_anual")
    ine = ine[(ine.cut_region == 0) & ine.medida.isin(["denuncias", "detenciones"])]
    ine = ine.pivot_table(index="anio", columns=["institucion", "medida"], values="valor", aggfunc="sum")
    ine.columns = [f"ine_{a}_{b}" for a, b in ine.columns]
    df = pd.concat([cead, ine], axis=1, join="inner")
    df["ine_total"] = df.filter(like="ine_").sum(axis=1)
    df["dif_pct"] = (df.cead_casos / df.ine_total - 1) * 100
    return df.reset_index()


def main() -> None:
    j = OUT / "json"
    j.mkdir(parents=True, exist_ok=True)

    t = read("territorios")
    r = read("regiones")
    busqueda = (
        [{"tipo": "region", "cut": int(x.cut_region), "nombre": x.region_corto, "n": x.nombre_normalizado}
         for x in r.itertuples()]
        + [{"tipo": "comuna", "cut": int(x.cut_comuna), "nombre": x.nombre_comuna, "region": x.region_corto,
            "cut_region": int(x.cut_region), "n": x.nombre_normalizado} for x in t.itertuples()]
    )
    (j / "territorios.json").write_text(json.dumps(busqueda, ensure_ascii=False, separators=(",", ":")))

    cat = read("delitos_catalogo")
    arbol = [{"codigo": int(f), "nombre": gf.nombre_familia.iloc[0],
              "grupos": [{"codigo": int(g), "nombre": gg.nombre_grupo.iloc[0],
                          "delitos": [{"codigo": int(c), "nombre": n} for c, n in zip(gg.delito, gg.nombre_delito)]}
                         for g, gg in gf.groupby("grupo", sort=False)]}
             for f, gf in cat.groupby("familia", sort=False)]
    (j / "delitos_catalogo.json").write_text(json.dumps(arbol, ensure_ascii=False, separators=(",", ":")))

    comp = comparacion_cead_ine()
    comp.to_csv(OUT / "validacion_cead_vs_ine.csv", index=False)

    pob = read("poblacion_comuna_anio")
    meta = {
        "generado": dt.datetime.now().isoformat(timespec="seconds"),
        "cead": json.loads((OUT / "cead_meta.json").read_text()),
        "enusc": json.loads((OUT / "enusc_meta.json").read_text()),
        "poblacion": {"base": pob.base.iloc[0], "anios": [int(pob.anio.min()), int(pob.anio.max())],
                      **fecha_descarga("ine_poblacion", r"comunas")},
        "ine_policiales": {"anios": [int(x) for x in read("ine_regional_anual").anio.agg(["min", "max"])],
                           **fecha_descarga("ine_policiales", r"\.xlsx?$")},
        "homicidios": {"anios": [int(x) for x in read("homicidios_region_anio").anio.agg(["min", "max"])],
                       "anio_comunal": int(read("homicidios_comuna_anio").anio.max()),
                       **fecha_descarga("homicidios")},
        "geo": {"fuente": "BCN", **fecha_descarga("bcn_geo", "comunas"),
                "sin_poligono": sorted(set(t.cut_comuna) - _cuts_geo())},
    }
    (j / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    print(f"exportar: {len(busqueda)} entradas de búsqueda; CEAD vs INE:\n{comp.round(1).to_string(index=False)}")


def _cuts_geo() -> set[int]:
    topo = json.loads((OUT / "geo" / "chile.topojson").read_text())
    return {g["properties"]["cut_comuna"] for g in topo["objects"]["comunas"]["geometries"]}


if __name__ == "__main__":
    main()
