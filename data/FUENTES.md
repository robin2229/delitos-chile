# Fuentes de datos

Inventario revisado el **2026-12-14**. Cada fuente se descarga con `etl/download/` y queda
registrada en `data/raw/<fuente>/manifest.json` (URL, fecha de descarga, última verificación,
bytes y sha256). Los archivos se guardan sin modificar en `data/raw/<fuente>/<fecha>/`.
Las respuestas HTML del CEAD se guardan comprimidas (`.gz`) con el contenido original.

Para actualizar todo: `python3 etl/download/run_all.py`. El resumen de lo que cambió queda en
`data/raw/ultimo_resumen.json`.

| Fuente | Carpeta | Descarga automática | Granularidad | Cobertura | Frecuencia de actualización |
|---|---|---|---|---|---|
| CEAD – casos policiales | `cead/` | Sí (endpoint del formulario) | Comuna × mes × subgrupo (+ total regional para validar) | ene-2005 → sep-2026 | Trimestral (último informe: ene–sep 2026) |
| INE – Estadísticas policiales | `ine_policiales/` | Sí (API de carpetas del sitio) | Nacional / regional, anual | 2013 → 2025 | Anual + avance semestral |
| INE – ENUSC tabulados | `ine_enusc/` | Sí | Comunal (136 comunas en 2023 y 2025) y regional | 2023, 2025 (comunal) | Anual (comunal cada 2 años) |
| INE – ENUSC base interanual | `ine_enusc/` | Sí | Regional (microdatos) | 2008 → 2025 | Anual |
| INE – SAE ENUSC (experimental) | `ine_enusc_sae/` | Sí | Comunal (136 comunas) | 2024 | Irregular |
| INE – Proyecciones de población | `ine_poblacion/` | Sí | Comuna (base 2017); región (base 2024) | 2002 → 2035 / 2050 | Cuando el INE publica una base nueva |
| BCN – Límites comunales | `bcn_geo/` | Sí | 346 polígonos | Versión del 2026-06-17 | Irregular |
| BCN – SIIT | — | Sí, falta afinar parámetros | Comunal | Varía por indicador | Varía |
| HDX | — | Descartada | — | — | — |

---

## 1. CEAD – Centro de Estudios y Análisis del Delito

- **Sitio:** https://cead.minsegpublica.gob.cl/estadisticas-delictuales/
  El dominio anterior (`cead.spd.gov.cl`) ya no existe: pasó al Ministerio de Seguridad Pública.
- **Cómo se descarga:** `etl/download/cead.py` envía un POST a
  `/wp-content/themes/gobcl-wp-master/data/get_estadisticas_delictuales.php` con los mismos
  parámetros que el botón "Descargar Excel" del sitio. Es una consulta por comuna con todos los años, los 12 meses
  y los 48 subgrupos. Si se piden varias comunas en una sola consulta, el CEAD devuelve la **suma**, no el detalle.
  La respuesta es una tabla HTML con extensión `.xls`.
- **Totales regionales:** además de las comunas, se baja el total de cada región (consulta sin filtro de
  comuna) para validar el ETL. La Región Metropolitana completa agota el tiempo del servidor (HTTP 504), así
  que el descargador la parte en tramos de 6 años (`region_13@2005-2010`, …).
  **Validado (2026-12-14):** la suma de las 346 comunas cuadra exacto con el total oficial de las 16 regiones en
  cada celda región × mes × subgrupo, de 2005-01 a 2026-09.
- **Catálogo:** `catalogo.json` (se lee del formulario en cada corrida) con 346 comunas,
  16 regiones, años y delitos.
- **Clasificación vigente:** 8 familias → 23 grupos → 48 subgrupos (códigos 1–7 y 99; 101…999;
  10101…99903). Es más fina que la "5 familias / 22 grupos + DMCS" que menciona el prompt original:
  hay que usar esta.
- **Medidas:** `medida=1` frecuencia, `2` tasa por 100.000 hab. (población que usa el CEAD).
  `tipoVal`: `1,2` casos policiales (denuncias + detenciones en flagrancia, opción por defecto),
  `2` solo denuncias, `1` solo detenciones, `3` aprehendidos. Hoy se descargan solo los **casos policiales**; el
  script acepta `--tipo` para bajar los otros.
- **Códigos territoriales:** CUT vigente, con Ñuble como región 16 y comunas 16xxx incluso para
  años anteriores a 2018. Hay que verificar en el ETL que la serie pre-2018 de Ñuble venga completa.
- **Limitaciones:**
  - Los meses aún no publicados vienen como **0**, no vacíos. El ETL debe recortar la serie al último mes
    publicado (hoy, septiembre de 2026) para no confundirlos con meses sin casos.
  - Los números vienen en formato chileno (`1.313,0000000000`).
  - En la tabla hay nombres repetidos entre niveles (p. ej. "Robos con violencia o intimidación" es grupo
    y subgrupo). El ETL debe usar el orden jerárquico del catálogo, no el nombre.
  - Cada archivo trae **65 filas**, no las 79 del catálogo (8 + 23 + 48). Algunos grupos que tienen un solo
    subgrupo con el mismo nombre (p. ej. "Lesiones leves") aparecen en una sola fila, y otros
    ("Robos con violencia o intimidación") aparecen dos veces. El parser tiene que reconstruir la jerarquía
    con el catálogo y validar que los subgrupos sumen el total de su grupo.
  - Clasifica por delito, no por objeto robado.
- **Actualización:** trimestral. Se detecta comparando el sha256 de cada comuna y el
  último mes con datos distintos de cero a nivel nacional.

## 2. INE – Estadísticas policiales y judiciales

- **Sitio:** https://www.ine.gob.cl/estadisticas-por-tema/sociedad-y-condiciones-de-vida/estadisticas-policiales-y-judiciales
- **Cómo se descarga:** `etl/download/ine.py` recorre los endpoints que usa la propia página
  (`POST …/hijosCarpeta/` y `POST …/getArchivos/`), guarda el inventario completo y baja los
  cuadros de estadísticas policiales (Carabineros y PDI) de 2013 a 2025.
- **Granularidad:** nacional y regional, anual (y avance del primer semestre).
- **Uso:** contexto nacional y regional, y validación cruzada contra el CEAD. Son definiciones
  distintas (el INE cuenta delitos registrados por institución, con clasificación ICCS), así que
  las diferencias se documentan, no se corrigen.
- **ETL:** se leen los cuadros "por región, según año" (denuncias, detenciones en flagrancia, personas detenidas
  y víctimas) de Carabineros y PDI. Cada publicación trae una serie de 10 años revisada; si un año aparece en
  varias, se usa la más reciente. Validado: las regiones suman el total nacional publicado en todos los años.
- **Particularidades:**
  - PDI publica Ñuble por separado solo desde 2018–2019; antes queda dentro de Biobío.
  - Carabineros 2013 incluye aprehendidos por orden judicial (excluidos desde la publicación 2023), por eso
    sus detenciones de 2013 son mucho más altas.
  - PDI excluye desde 2024 los "decretos que no especifican delito" en personas detenidas, sin revisar 2016–2023.
- **CEAD vs INE** (`data/processed/validacion_cead_vs_ine.csv`): los casos policiales del CEAD superan en
  **6–8 %** a la suma de denuncias y detenciones de Carabineros más denuncias de la PDI en 2014–2025, una
  diferencia estable entre años. En 2013 la diferencia es −0,5 % por el criterio de aprehendidos ya descrito.

## 3. INE – ENUSC (victimización y percepción)

- **Sitio:** https://www.ine.gob.cl/estadisticas-por-tema/sociedad-y-condiciones-de-vida/seguridad-ciudadana
- **Descargados:**
  - `Tabulados comunales - ENUSC 2025` (111 hojas, una por indicador, **136 comunas**): valor, límite
    inferior y superior del IC, columna **Notas** (calidad) y desagregación por sexo. La hoja
    "Índice" trae la evaluación de calidad por nivel y el N muestral (55.796 personas).
  - `Tabulados Comunales ENUSC 2023` (formato "Cuadro N"; mismas columnas TOTAL / Inferior / Superior / Notas).
  - Tabulados regionales 2023 y 2025.
  - Diccionarios de variables 2023, 2024 y 2025.
  - Base de datos interanual 2008–2025 (CSV, 69 MB) para la serie regional larga.
- **No descargados todavía (grandes):** microdatos ENUSC 2025 (CSV de 660 MB) y 2023 (225 MB).
  Solo hacen falta si un indicador comunal no está en los tabulados. Se bajan con
  `python3 etl/download/ine.py --incluir-grandes`.
- **Indicadores de percepción confirmados en los tabulados 2025:** PAD / PADC / PADB (aumento de la
  delincuencia en el país, la comuna y el barrio), PCOS (inseguridad al caminar de noche por el barrio), PED (espera ser
  víctima), P_INCIVILIDADES_1..7, P_DESORDENES_1..8, P_MOD_ACTIVIDADES_1..14 y victimización
  por tipo de delito (RPS, RFV, HUR, etc.).
- **Limitaciones:**
  - En los tabulados, las comunas vienen por **nombre**, sin código CUT. Requieren la tabla de equivalencias.
  - Es una encuesta urbana. Solo cubre las comunas de la muestra de cada año.
  - Columna "Notas" (calidad oficial del INE, al pie de cada cuadro): **1** = poco fiable (CV entre 15 % y 30 %);
    **2** = no fiable (n < 60, grados de libertad < 9 o CV > 30 %); **3** = cero muestral; **4** (solo 2023) =
    estimación sobre una subpoblación (informativa). El ETL guarda `calidad` y `confiable` a partir de esta nota.
  - Los tabulados **no publican error estándar, CV ni n por comuna**: solo el IC 95 %. El ETL guarda `se_aprox`
    y `cv_aprox` derivados del ancho del IC y deja `n_muestral` vacío. Si hace falta el valor exacto, se calcula
    desde los microdatos con el diseño muestral.
  - **Comparabilidad 2023 → 2025:** el mismo código no garantiza la misma pregunta. Ejemplo: `PCOS` en 2023 es
    "inseguro al caminar solo/a **por la calle** cuando está oscuro" y en 2025 "**por su barrio**". El ETL lista en
    `enusc_meta.json` los indicadores con título idéntico y los que cambiaron; falta contrastarlo con lo que
    declara el INE en la metodología 2025 antes de mostrar comparaciones.
  - La serie regional larga (2008–2025, base interanual) **aún no está procesada**: requiere calcular
    estimaciones ponderadas con su error estándar desde los microdatos.

## 4. INE – Estimaciones comunales experimentales (SAE ENUSC)

- **Sitio:** https://www.ine.gob.cl/estadisticas-experimentales/seguridad-ciudadana
- **Descargado:** `Tabulados SAE - ENUSC 2024 VHDV`, que estima la proporción de hogares víctimas de delitos
  violentos en **136 comunas**, con código comunal, IC, tipo de estimación (directa y sintética, o solo sintética)
  y CV logarítmico, junto con la metodología y la ficha técnica.
- **Uso:** capa de victimización comunal marcada como **experimental**.
- Hay un solo indicador y un solo año (2024).

## 5. INE – Proyecciones de población

- **Sitio:** https://www.ine.gob.cl/estadisticas-por-tema/demografia-y-poblacion/estimaciones-y-proyecciones-de-poblacion
- **Descargados:** comunas base 2017 (2002–2035, CSV), y país y regiones base Censo 2024 (2002–2050).
- **Limitación importante:** las proyecciones **comunales con base en el Censo 2024 aún no están
  publicadas**. Por ahora las tasas comunales usan la base 2017. El descargador ya busca
  "base 2024 … comun…" y la bajará apenas aparezca. Cuando eso pase, conviene recalcular
  las tasas y mostrar qué base se usó.

## 6. BCN – Límites comunales

- **Sitio:** https://www.bcn.cl/siit/mapas_vectoriales/index_html
- **Descargados:** `comunas.zip`, `provincias.zip` y `regiones.zip` (shapefile en **Web Mercator, EPSG:3857**,
  versión del 2026-06-17). Campo de llave: `cod_comuna` (CUT).
- **Cruce con el CEAD:** 345 de 346 comunas coinciden por CUT.
  - **Antártica Chilena (12202)** no tiene polígono en la capa de la BCN. Hay que mostrarla como un marcador o
    recuadro aparte.
  - La BCN incluye un polígono con código 0, "Zona sin demarcar" (Campo de Hielo Sur), que no corresponde a una comuna.
- **ETL (`etl/geo.py`):** mapshaper reproyecta a WGS84, simplifica conservando la topología y disuelve las
  comunas para obtener las regiones (bordes idénticos). Resultado: `data/processed/geo/chile.topojson`, de
  1,3 MB, con las capas `comunas`, `regiones` y `sin_demarcar`.

## 7. BCN – SIIT Estadísticas Territoriales

- **Sitio:** https://www.bcn.cl/siit/estadisticasterritoriales
- La mayoría de sus series de seguridad **re-publican** datos del CEAD y la ENUSC. El dato propio que
  puede aportar es el **Índice de Vulnerabilidad Socio Delictual** (tema 230, año 2023), además de armas inscritas
  y estadísticas de la Fiscalía.
- **Automatizable:** sí. `POST /siit/estadisticasterritoriales/servicio/GenerarConsulta` redirige a
  `resultados-consulta?id=N`, que ofrece descargas en `.csv`, `.json` y `.xls`, sin captcha. Falta
  identificar el parámetro que selecciona las comunas (sin él la consulta vuelve vacía).
- **Estado:** pendiente y de prioridad baja.

## 8. Humanitarian Data Exchange (HDX)

- **Descartada.** Los datasets que hay corresponden solo a Santiago, 2018–2020, y vienen del propio CEAD.
  El CEAD entrega lo mismo para todo el país desde 2005.
