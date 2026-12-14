# Modelo de datos (`data/processed/`)

Todo se regenera con `python etl/run_all.py` desde `data/raw/`. La llave territorial es siempre el **CUT**
(código único territorial): comuna de 4 o 5 dígitos, región de 1 o 2 (`cut_region = cut_comuna // 1000`).
`0` significa "total país".

## Tablas (Parquet)

| Tabla | Grano | Columnas principales |
|---|---|---|
| `territorios` | comuna (346) | `cut_comuna`, `nombre_comuna` (INE), `nombre_cead`, `cut_provincia`, `nombre_provincia`, `cut_region`, `nombre_region`, `region_corto`, `nombre_normalizado` |
| `regiones` | región (16) | `cut_region`, `nombre_region`, `region_corto`, `nombre_normalizado`, `orden` (norte → sur) |
| `delitos_catalogo` | subgrupo (48) | `familia`, `nombre_familia` (8), `grupo`, `nombre_grupo` (23), `delito`, `nombre_delito` |
| `delitos_comuna_mes` | comuna × mes × subgrupo | `cut_comuna`, `anio`, `mes`, `familia`, `grupo`, `delito`, `casos`, `fuente`, `poblacion`, `tasa_100k`, `variacion_interanual` |
| `cead_region_mes` | región × mes × subgrupo | total regional oficial del CEAD (solo para validar) |
| `poblacion_comuna_anio` | comuna × año | `cut_comuna`, `anio` (2002–2035), `poblacion`, `base` ("2017") |
| `percepcion_territorio` | territorio × año × indicador × categoría | `nivel` (pais/region/comuna), `cut`, `anio`, `indicador`, `titulo`, `unidad` (persona/hogar), `categoria`, `valor_pct`, `ic_inf`, `ic_sup`, `se_aprox`, `cv_aprox`, `n_muestral`, `calidad`, `confiable`, `subpoblacion`, `fuente` |
| `enusc_comunal_experimental` | comuna (136) | SAE 2024: `valor_pct`, `ic_inf`, `ic_sup`, `cv_log`, `tipo_estimacion`, `experimental` |
| `enusc_serie_regional` | año × territorio × indicador | serie ENUSC 2008-2025 de la base interanual: `anio`, `cut` (0 = país), `indicador`, `valor`, `inf`, `sup`, `se`, `n`, `gl`, `calidad` |
| `enusc_microdatos` | año × territorio × indicador | ENUSC 2023 y 2025 calculado desde los microdatos ("inseguro solo en su casa" de noche y de día; no tabulado por el INE), en el formato de `percepcion_territorio`: `nivel`, `cut`, `anio`, `indicador`, `titulo`, `unidad`, `valor_pct`, `ic_inf`, `ic_sup`, `se`, `n_muestral`, `gl`, `calidad`, `fuente` = microdatos. El ETL verifica que PCOS calculado igual calce con el tabulado en todos los territorios |
| `homicidios_region_anio` | región × año | víctimas de homicidio consumado (informe oficial, Tabla 1): `anio`, `cut_region`, `victimas` |
| `homicidios_comuna_anio` | comuna × año | víctimas del año comunal; solo comunas con víctimas (las demás = 0): `anio`, `cut_comuna`, `victimas` |
| `ine_regional_anual` | institución × medida × año × región | `institucion` (carabineros/pdi), `medida` (denuncias, detenciones, personas_detenidas, victimas), `anio`, `cut_region` (0 = total), `valor`, `publicacion` |

### Reglas de `delitos_comuna_mes`

- Solo el nivel **subgrupo** (`delito`). Grupos y familias se obtienen sumando: el ETL verifica que
  coincidan con las filas de grupo y familia que publica el CEAD.
- Las filas con `casos = 0` son ceros reales, no datos faltantes. La serie se corta en el último mes publicado
  (`cead_meta.json`), porque el CEAD rellena con 0 los meses futuros.
- `tasa_100k` = casos / población del año × 100.000 (población comunal base 2017).
- `variacion_interanual` = casos / casos del mismo mes del año anterior − 1. Queda vacía si el año anterior
  tuvo 0 casos o no hay año anterior (2005).
- Para tasas de períodos o agregados, sumar casos y dividir por la población, no promediar tasas.

### Reglas de `percepcion_territorio`

- Solo comunas de la muestra de cada año (136); las demás **no tienen fila** (no se imputa nada).
- `calidad` viene de la nota oficial del INE: `fiable`, `poco_fiable`, `no_fiable`, `cero_muestral`.
- `se_aprox` y `cv_aprox` se derivan del IC; `n_muestral` no se publica por comuna (vacío).
- Comparar 2023 con 2025: el INE lo hace en sus síntesis comunales 2025 para todos los indicadores del sitio
  (ver el comentario de `INDICADORES` en `etl/web.py`). `titulo_distinto_2023_2025` en `enusc_meta.json` es solo
  una alerta: el título del tabulado cambia a veces sin que cambie la pregunta (PCOS).

## JSON para el front (`data/processed/json/`)

- `territorios.json`: índice de búsqueda (16 regiones y 346 comunas, con nombre normalizado).
- `delitos_catalogo.json`: árbol familia → grupo → delito.
- `meta.json`: cobertura y fechas de descarga de cada fuente (sección "Acerca de los datos").

## Datos que publica el sitio (`web/public/data/`, generados por `etl/web.py`)

- `casos.gz.bin` + `cubo.json`: cubo denso Uint16 [comuna][delito][mes] de casos CEAD, como gzip de dos planos de bytes (bajos y luego altos; el navegador lo rearma en `web/src/cubo.ts`), y sus índices
  (orden de comunas y delitos, primer y último mes, población por año).
- `percepcion.json`: solo los indicadores ENUSC que son proporciones con intervalo de confianza
  (`indicadores[]` con `comparable` entre 2023 y 2025 y `propio: true` si sale de `enusc_microdatos`); `valores[año][indicador][cut] = [valor, ic_inf, ic_sup, calidad]`
  con calidad `f` fiable, `p` poco fiable, `n` no fiable, `c` cero muestral; `sae` es la estimación experimental
  para comunas fuera de la muestra (no se pinta en el mapa).
- `carabineros.json`: evaluación de Carabineros (ENUSC 2025, 6 aspectos) y presencia en el barrio; por territorio
  e indicador, el reparto completo de respuestas `[valor, ic_inf, ic_sup, calidad]` en el orden de `escala` +
  `sin_respuesta`. No se suman categorías (la suma no tiene IC publicado); 2023 comunal no trae estos tabulados.
- `ine.json`: estadísticas policiales anuales del INE por región (`regiones[cut][medida]` = valores por año, cut 0 = país);
  medidas `den`/`det`/`pd`/`vic` + `_c` (Carabineros) o `_p` (PDI). Sin dato = `null` (la PDI no separa Ñuble antes de 2019).
- `homicidios.json`: víctimas de homicidio consumado del Informe Nacional (Centro para la Prevención de Homicidios,
  Observatorio de Homicidios, validado por el Ministerio Público). `regiones[cut]` = víctimas por año (cut 0 = país) y
  `comunas[cut]` = víctimas de `anio_comunal` (si una comuna no está, tuvo 0). Se lee del PDF con `pdftotext`; el ETL
  valida que las regiones sumen el total nacional y las comunas su región. El front calcula las tasas con la población
  del resto del sitio (calzan con la Tabla 2 del informe, test).
- `serie_enusc.json`: serie regional larga ENUSC 2008-2025 (`valores[indicador][cut]` = `[valor, ic_inf, ic_sup, calidad]`
  por año, o `null`). Se calcula en `etl/enusc_serie.py` desde la base interanual del INE siguiendo su manual: 102 comunas
  históricas (`com102`), factores 2008-2019 hasta 2018 y 2019-2025 desde 2019, `region` hasta 2017 y `region16` desde 2018.
  Error estándar por linealización (UPM en estratos, estratos de una UPM sin varianza), IC logit con t de gl grados de
  libertad y calidad con las reglas del paquete `calidad` del INE (n ≥ 60, gl ≥ 9, se ≤ p^(2/3)/9). Reproduce exacto los
  tabulados regionales 2025 (test). `null`: 2014 regional y Ñuble antes de 2018. `quiebre` = 2023 (nuevo marco muestral).
- `territorios.json`, `delitos_catalogo.json`, `meta.json` y `chile.topo.json` (con extensión .json para que Cloudflare la comprima), copiados de `data/processed`.

El front calcula todo lo demás (tasas, variaciones, tasa móvil de 12 meses, rankings, desglose por delito)
desde el cubo, en `web/src/calc.ts`. Vistas: mapa con ficha, ranking, comparador (hasta 4 territorios),
percepción vs. casos y "Acerca de los datos"; cada una descarga su tabla en CSV (`;`, coma decimal).

## Geometrías (`data/processed/geo/chile.topojson`)

Capas `comunas` (345, propiedad `cut_comuna`), `regiones` (16, `cut_region`) y `sin_demarcar` (Campo de Hielo Sur).
Antártica (12202) no tiene polígono en la BCN y se muestra aparte.

## Validaciones (`tests/test_etl.py`)

- Las 346 comunas cruzan contra la geometría; la única sin polígono es Antártica.
- La suma de comunas cuadra exacto con el total oficial del CEAD de cada región, en cada mes y subgrupo.
- No hay meses duplicados ni faltantes. Ñuble viene completa antes de 2018.
- Las equivalencias de nombres (Aysén/Aisén, Marchigüe/Marchihue, Llay-Llay/Llaillay, La Calera/Calera, …)
  están en `etl/ref/` y tienen tests.
- INE: las regiones suman el total publicado. CEAD vs INE: la diferencia queda en `validacion_cead_vs_ine.csv`.
