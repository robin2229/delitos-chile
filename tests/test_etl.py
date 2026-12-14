"""Tests del ETL: corren sobre data/processed/ (generar antes con `python etl/run_all.py`)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "etl"))
from lib import OUT, norm, read  # noqa: E402
from territorios import cut_comuna, cut_region  # noqa: E402

ANTARTICA = 12202


@pytest.fixture(scope="session")
def terr() -> pd.DataFrame:
    return read("territorios")


@pytest.fixture(scope="session")
def delitos() -> pd.DataFrame:
    return read("delitos_comuna_mes")


@pytest.fixture(scope="session")
def topo() -> dict:
    return json.loads((OUT / "geo" / "chile.topojson").read_text())


# ---------- territorios y equivalencias ----------

def test_territorios_completos(terr):
    assert len(terr) == 346
    assert terr.cut_comuna.is_unique
    assert terr.cut_region.nunique() == 16
    assert (terr.cut_comuna // 1000 == terr.cut_region).all()
    assert read("regiones").cut_region.nunique() == 16


def test_nombre_normalizado(terr):
    assert norm("Ñuñoa") == "nunoa"
    assert norm("O´Higgins") == norm("O'Higgins") == norm("OHiggins")
    assert (terr.nombre_normalizado == terr.nombre_comuna.map(norm)).all()


@pytest.mark.parametrize("nombre,cut", [
    ("Aysén", 11201), ("Aisén", 11201), ("AYSEN", 11201),
    ("Marchigüe", 6204), ("Marchihue", 6204),
    ("Llay-Llay", 5703), ("Llaillay", 5703),
    ("La Calera", 5502), ("Calera", 5502), ("CALERA", 5502),
    ("Paiguano", 4105), ("Paihuano", 4105),
    ("Treguaco", 16207), ("Trehuaco", 16207),
    ("Coyhaique", 11101), ("Coihaique", 11101),
    ("Tiltil", 13303), ("Til Til", 13303),
    ("Ñuñoa", 13120), ("NUNOA", 13120),
    ("Santiago", 13101), ("Antártica", ANTARTICA),
])
def test_equivalencias_comunas(nombre, cut):
    assert cut_comuna(nombre) == cut


def test_equivalencia_valida_region():
    assert cut_comuna("Calera", region=5) == 5502
    with pytest.raises(KeyError):
        cut_comuna("Calera", region=13)


@pytest.mark.parametrize("nombre,cut", [
    ("Región Metropolitana de Santiago", 13), ("Metropolitana", 13), ("O´HIGGINS", 6),
    ("Región del Libertador General Bernardo O'Higgins", 6), ("Bío-Bío", 8), ("Biobío", 8),
    ("Aysén del Gral.Ibañez del Campo", 11), ("Ñuble", 16), ("LA ARAUCANÍA", 9), ("Magallanes", 12),
])
def test_equivalencias_regiones(nombre, cut):
    assert cut_region(nombre) == cut


# ---------- geometrías ----------

def test_geo_sin_comunas_huerfanas(terr, topo):
    cuts = [g["properties"]["cut_comuna"] for g in topo["objects"]["comunas"]["geometries"]]
    assert len(cuts) == len(set(cuts)), "polígonos duplicados"
    assert set(cuts) <= set(terr.cut_comuna), "polígonos sin comuna en la tabla maestra"
    # Única comuna sin polígono en la BCN: Antártica (se muestra aparte en el mapa).
    assert set(terr.cut_comuna) - set(cuts) == {ANTARTICA}


def test_geo_regiones_y_sin_demarcar(topo):
    regs = {g["properties"]["cut_region"] for g in topo["objects"]["regiones"]["geometries"]}
    assert regs == set(range(1, 17))
    assert len(topo["objects"]["sin_demarcar"]["geometries"]) == 1


def test_geo_liviano():
    assert (OUT / "geo" / "chile.topojson").stat().st_size < 3e6


# ---------- CEAD ----------

def test_delitos_sin_duplicados(delitos):
    assert not delitos.duplicated(["cut_comuna", "delito", "anio", "mes"]).any()


def test_delitos_todas_las_comunas_y_meses(delitos, terr):
    assert set(delitos.cut_comuna.unique()) == set(terr.cut_comuna)
    meta = json.loads((OUT / "cead_meta.json").read_text())
    ua, um = map(int, meta["ultimo_mes"].split("-"))
    n_meses = (ua - 2005) * 12 + um
    n_delitos = read("delitos_catalogo").delito.nunique()
    assert len(delitos) == 346 * n_meses * n_delitos
    cuenta = delitos.groupby(["cut_comuna", "delito"]).size()
    assert (cuenta == n_meses).all(), "series con meses faltantes"


def test_delitos_valores(delitos):
    assert (delitos.casos >= 0).all()
    assert delitos.mes.between(1, 12).all()
    cat = read("delitos_catalogo")
    assert set(delitos.delito.unique()) == set(cat.delito)
    # La jerarquía de la tabla de hechos es la del catálogo.
    m = delitos[["delito", "grupo", "familia"]].drop_duplicates().merge(cat, on="delito", suffixes=("", "_cat"))
    assert (m.grupo == m.grupo_cat).all() and (m.familia == m.familia_cat).all()


def test_ultimo_mes_no_es_cero(delitos):
    meta = json.loads((OUT / "cead_meta.json").read_text())
    ua, um = map(int, meta["ultimo_mes"].split("-"))
    ult = delitos[(delitos.anio == ua) & (delitos.mes == um)].casos.sum()
    assert ult > 0.5 * delitos[delitos.anio == ua - 1].groupby("mes").casos.sum().mean()


def test_nuble_completo_antes_de_2018(delitos, terr):
    """Ñuble (región 16) se creó en 2018, pero el CEAD reasigna la serie: debe venir completa."""
    nuble = delitos[delitos.cut_comuna.isin(terr[terr.cut_region == 16].cut_comuna)]
    por_anio = nuble.groupby("anio").casos.sum()
    assert (por_anio.loc[2005:2017] > 0).all()
    # Sin quiebre en 2018: el salto respecto de 2017 es del orden de las variaciones normales.
    assert 0.7 < por_anio.loc[2018] / por_anio.loc[2017] < 1.3


def test_totales_region_cuadran_con_suma_de_comunas(delitos, terr):
    p = OUT / "cead_region_mes.parquet"
    if not p.exists():
        pytest.skip("no hay totales regionales del CEAD descargados")
    reg = pd.read_parquet(p)
    suma = (delitos.merge(terr[["cut_comuna", "cut_region"]], on="cut_comuna")
            .groupby(["cut_region", "anio", "mes", "delito"]).casos.sum())
    oficial = reg.set_index(["cut_region", "anio", "mes", "delito"]).casos
    comp = pd.concat([suma.rename("suma"), oficial.rename("oficial")], axis=1, join="inner")
    assert len(comp) == len(oficial)
    dif = comp[comp.suma != comp.oficial]
    assert dif.empty, f"{len(dif)} celdas no cuadran, p. ej.:\n{dif.head()}"


def test_regiones_validadas_cubren_el_pais():
    p = OUT / "cead_region_mes.parquet"
    if not p.exists():
        pytest.skip("no hay totales regionales del CEAD descargados")
    faltan = set(range(1, 17)) - set(pd.read_parquet(p).cut_region.unique())
    if faltan:
        pytest.xfail(f"faltan totales regionales del CEAD para validar: {sorted(faltan)}")


# ---------- población y tasas ----------

def test_poblacion_para_todos(delitos):
    assert delitos.poblacion.notna().all()
    assert (delitos.poblacion > 0).all()


def test_tasa_y_variacion(delitos):
    x = delitos.sample(20000, random_state=1)
    assert np.allclose(x.tasa_100k, x.casos / x.poblacion * 1e5, rtol=1e-5)
    # Variación nula en el primer año (no hay año anterior) o cuando el año anterior tuvo 0 casos.
    assert delitos[delitos.anio == 2005].variacion_interanual.isna().all()
    s = delitos[(delitos.cut_comuna == 13101) & (delitos.delito == 60401)].set_index(["anio", "mes"]).casos
    v = delitos[(delitos.cut_comuna == 13101) & (delitos.delito == 60401)].set_index(["anio", "mes"]).variacion_interanual
    assert v.loc[(2024, 3)] == pytest.approx(s.loc[(2024, 3)] / s.loc[(2023, 3)] - 1, rel=1e-5)


def test_poblacion_razonable():
    pob = read("poblacion_comuna_anio")
    total = pob[pob.anio == 2024].poblacion.sum()
    assert 19e6 < total < 21.5e6


# ---------- ENUSC ----------

@pytest.fixture(scope="session")
def percepcion() -> pd.DataFrame:
    return read("percepcion_territorio")


def test_percepcion_rangos(percepcion):
    p = percepcion.dropna(subset=["valor_pct"])
    assert p.valor_pct.between(0, 100).all()
    ic = p.dropna(subset=["ic_inf", "ic_sup"])
    assert (ic.ic_inf <= ic.valor_pct + 1e-9).all() and (ic.valor_pct <= ic.ic_sup + 1e-9).all()
    assert set(p.calidad) <= {"fiable", "poco_fiable", "no_fiable", "cero_muestral"}
    assert (p.confiable == (p.calidad == "fiable")).all()


def test_percepcion_solo_comunas_de_la_muestra(percepcion, terr):
    com = percepcion[percepcion.nivel == "comuna"]
    assert set(com.cut) <= set(terr.cut_comuna)
    for anio, g in com.groupby("anio"):
        # Comunas fuera de la muestra no aparecen (nunca se imputan): ~136 de 346.
        assert 100 < g.cut.nunique() < 200, anio
    assert not percepcion.duplicated(["nivel", "cut", "anio", "indicador", "categoria"]).any()


def test_percepcion_indicadores_minimos(percepcion):
    for anio in (2023, 2025):
        ind = set(percepcion[percepcion.anio == anio].indicador)
        assert {"PAD", "PADC", "PADB", "PCOS"} <= ind, anio
    assert "PED" in set(percepcion[percepcion.anio == 2025].indicador)


def test_percepcion_nacional_coincide_con_publicado(percepcion):
    # Cifra publicada por el INE: ENUSC 2023, PAD nacional = 87,7 %.
    v = percepcion.query("anio == 2023 and indicador == 'PAD' and nivel == 'pais'").valor_pct.item()
    assert v == pytest.approx(87.66, abs=0.01)


def test_sae_experimental(terr):
    s = read("enusc_comunal_experimental")
    assert len(s) == 136 and s.cut_comuna.is_unique and set(s.cut_comuna) <= set(terr.cut_comuna)
    assert s.experimental.all()
    assert (s.ic_inf <= s.valor_pct).all() and (s.valor_pct <= s.ic_sup).all()


# ---------- INE ----------

def test_ine_regiones_suman_total():
    d = read("ine_regional_anual")
    tot = d[d.cut_region == 0].set_index(["institucion", "medida", "anio"]).valor
    suma = d[d.cut_region > 0].groupby(["institucion", "medida", "anio"]).valor.sum()
    comp = pd.concat([tot, suma], axis=1, keys=["tot", "suma"], join="inner")
    assert len(comp) > 50
    assert np.allclose(comp.tot, comp.suma), comp[~np.isclose(comp.tot, comp.suma)]


def test_cead_vs_ine_documentado():
    c = pd.read_csv(OUT / "validacion_cead_vs_ine.csv")
    assert len(c) >= 10
    # Definiciones distintas: se documenta la diferencia; si se dispara, algo se rompió en el ETL.
    assert c.dif_pct.abs().max() < 15, c


# ---------- salidas para el front ----------

def test_json_front():
    j = OUT / "json"
    busq = json.loads((j / "territorios.json").read_text())
    assert sum(x["tipo"] == "comuna" for x in busq) == 346
    assert sum(x["tipo"] == "region" for x in busq) == 16
    meta = json.loads((j / "meta.json").read_text())
    assert meta["geo"]["sin_poligono"] == [ANTARTICA]
    assert {"cead", "enusc", "poblacion", "ine_policiales"} <= set(meta)


def test_percepcion_web_solo_proporciones_con_intervalo():
    """El sitio usa indicadores ENUSC con valor e IC en comuna, región y país, sin imputar comunas."""
    import web

    d = web.percepcion()
    for ind in d["indicadores"]:
        for a in ind["anios"]:
            vals = d["valores"][str(a)][ind["id"]]
            assert "0" in vals, (ind["id"], a)
            assert sum(1 for c in vals if int(c) >= 1000) == 136, (ind["id"], a)
            assert sum(1 for c in vals if 0 < int(c) < 100) == 16, (ind["id"], a)
            for v, lo, hi, q in vals.values():
                assert q in "fpnc"
                if v is not None and lo is not None and hi is not None:
                    assert lo - 0.05 <= v <= hi + 0.05, (ind["id"], a, v, lo, hi)
    # Comparable solo tiene sentido con dos años; los que el INE compara en sus síntesis 2025 lo están.
    comp = {ind["id"]: ind["comparable"] for ind in d["indicadores"] if len(ind["anios"]) > 1}
    assert all(comp.values()), comp
    assert {"PCOS", "PADC", "VH_DC", "DEN_VHDC"} <= comp.keys()


def test_ine_web_regiones_suman_pais_y_vacios_en_null():
    """ine.json: 16 regiones + país; las regiones suman el país donde todas tienen dato; nunca ceros inventados."""
    import web

    d = web.ine()
    assert sorted(int(c) for c in d["regiones"]) == list(range(17))
    for clave in web.MEDIDAS_INE:
        for k, _ in enumerate(d["anios"]):
            regs = [d["regiones"][str(c)][clave][k] for c in range(1, 17)]
            pais = d["regiones"]["0"][clave][k]
            if None not in regs:
                assert sum(regs) == pais, (clave, d["anios"][k])
    assert d["regiones"]["16"]["den_p"][d["anios"].index(2018)] is None


def test_carabineros_web_reparto_completo_con_intervalos():
    """carabineros.json: 6 aspectos + presencia, categorías en orden fijo, sin categorías inesperadas."""
    import web

    d = web.carabineros()
    assert [a["id"] for a in d["aspectos"]] == list(web.ASPECTOS_CARAB)
    assert len(d["valores"]) == 1 + 16 + 136
    for cut, inds in d["valores"].items():
        assert set(inds) == set(web.ASPECTOS_CARAB) | {"PRESENCIA_CARABINEROS"}, cut
        for ind, es in inds.items():
            n = len(d["escala_presencia" if ind == "PRESENCIA_CARABINEROS" else "escala"]) + len(d["sin_respuesta"])
            assert len(es) == n, (cut, ind)


def test_estimador_enusc_reproduce_tabulados_regionales_2025():
    """El estimador de la serie larga da lo mismo que los tabulados oficiales 2025 del INE
    (valor, intervalo logit-t y calidad), usando el factor 2023-2025 y las 136 comunas."""
    from enusc_serie import estimar, leer

    d = leer()
    a = d[d.anio == 2025].reset_index(drop=True)
    tab = read("percepcion_territorio")
    tab = tab[(tab.anio == 2025) & (tab.cut < 100)]
    for ind, var in [("PAD", "pad"), ("PADB", "padb"), ("PED", "ped")]:
        for cut in [0, 1, 11, 13, 16]:
            dom = pd.Series(True, index=a.index) if cut == 0 else a.region16 == cut
            e = estimar(a, var, "fact_pers_2023_2025", dom)
            o = tab[(tab.indicador == ind) & (tab.cut == cut)].iloc[0]
            assert round(e["valor"], 1) == round(o.valor_pct, 1), (ind, cut)
            assert abs(e["inf"] - o.ic_inf) <= 0.051 and abs(e["sup"] - o.ic_sup) <= 0.051, (ind, cut)
            assert e["calidad"] == o.calidad, (ind, cut)


def test_serie_enusc_regional():
    s = read("enusc_serie_regional")
    assert s.anio.min() == 2008 and s.anio.max() == 2025
    assert set(s[s.anio == 2014].cut) == {0}, "2014 solo tiene representatividad nacional"
    assert s[s.cut == 16].anio.min() == 2018, "Ñuble existe desde 2018"
    assert s.calidad.isin(["fiable", "poco_fiable", "no_fiable"]).all()
    assert ((s.inf <= s.valor) & (s.valor <= s.sup)).all()
    # Victimización DMCS nacional publicada por el INE (base interanual, 102 comunas).
    pais = s[(s.cut == 0) & (s.indicador == "VH_DMCS")].set_index("anio").valor.round(1)
    assert pais[2016] == 27.3 and pais[2017] == 28.0 and pais[2020] == 19.2 and pais[2021] == 16.9
    web = json.loads((OUT.parent.parent / "web" / "public" / "data" / "serie_enusc.json").read_text())
    assert len(web["anios"]) == 18 and web["quiebre"] == 2023
    assert web["valores"]["PAD"]["8"][web["anios"].index(2014)] is None


def test_enusc_microdatos_reproduce_tabulados_y_exporta_inseguro_en_casa():
    import enusc_microdatos as em
    t, valid = em.calcular()
    # PCOS calculado desde los microdatos = tabulado oficial del INE en todos los territorios (2023 y 2025).
    of = read("percepcion_territorio")
    of = of[(of.indicador == "PCOS") & of.categoria.isna()]
    m = valid.merge(of, on=["anio", "cut"], suffixes=("", "_ine"))
    assert len(m) == len(valid) == 2 * (1 + 16 + 136)
    assert (m.valor_pct - m.valor_pct_ine).abs().max() < 0.01
    assert (m.ic_inf - m.ic_inf_ine).abs().max() < 0.06 and (m.ic_sup - m.ic_sup_ine).abs().max() < 0.06
    assert (m.calidad == m.calidad_ine).all()
    # Lo exportado: mismos territorios que la muestra, proporciones dentro de su intervalo.
    x = read("enusc_microdatos")
    assert set(x.indicador) == {"PCASA_NOCHE", "PCASA_DIA"} and set(x.anio) == {2023, 2025}
    assert ((x.ic_inf <= x.valor_pct) & (x.valor_pct <= x.ic_sup)).all()
    noche = x[(x.indicador == "PCASA_NOCHE") & (x.cut == 0)].set_index("anio").valor_pct.round(1)
    assert noche[2023] == 24.1 and noche[2025] == 21.7
    web = json.loads((OUT.parent.parent / "web" / "public" / "data" / "percepcion.json").read_text())
    ind = {i["id"]: i for i in web["indicadores"]}
    assert ind["PCASA_NOCHE"]["propio"] and ind["PCASA_NOCHE"]["anios"] == [2023, 2025]
    assert "propio" not in ind["PCOS"]
    assert len(web["valores"]["2025"]["PCASA_NOCHE"]) == 1 + 16 + 136


def test_homicidios_informe_oficial():
    r = read("homicidios_region_anio")
    c = read("homicidios_comuna_anio")
    pais = r.groupby("anio").victimas.sum()
    # Totales nacionales del Informe Nacional de Víctimas de Homicidios Consumados 2025 (Tabla 1).
    assert pais.to_dict() == {2018: 845, 2019: 924, 2020: 1115, 2021: 906, 2022: 1330, 2023: 1249, 2024: 1209, 2025: 1091}
    assert r.cut_region.nunique() == 16
    anio = c.anio.max()
    assert c.victimas.sum() == pais[anio], "las comunas suman el total nacional del año comunal"
    v = c.set_index("cut_comuna").victimas
    assert v[13201] == 46 and v[13101] == 44 and v[13112] == 40  # Puente Alto, Santiago, La Pintana
