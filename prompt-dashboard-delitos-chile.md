# Prompt para Claude Code — Dashboard interactivo de delitos en Chile

## Objetivo

Construir un **dashboard web interactivo de todo Chile** con:

- Un **mapa navegable** (zoom, pan) con **mapa de calor por comuna** (coropleta) de denuncias / casos policiales por robos y otros delitos.
- Un **buscador con autocompletado** por **región** y **comuna** que haga zoom y abra la ficha del territorio.
- El **máximo nivel de detalle disponible en fuentes públicas agregadas**: región → comuna, por año y mes, por familia / grupo / tipo de delito.

**No se necesita detalle por caso** (dirección, coordenadas, hora exacta). Todo trabaja con datos agregados.

---

## Fuentes de datos (usar todas las que sea posible)

| # | Fuente | Qué aporta | Granularidad | Uso en el dashboard |
|---|--------|------------|--------------|---------------------|
| 1 | **CEAD – Subsecretaría de Prevención del Delito** (https://cead.spd.gov.cl) | Casos policiales (Carabineros + PDI) por delito | Año, mes, región, comuna; 5 familias / 22 grupos delictuales + DMCS | **Fuente principal** del mapa y los gráficos |
| 2 | **INE – Estadísticas de Seguridad y Justicia** (https://www.ine.gob.cl/estadisticas/sociales/seguridad-publica-y-justicia/estadisticas-policiales-y-judiciales) | Denuncias, detenciones y víctimas por institución; clasificación ICCS | Anual, nacional / regional | Panel de contexto nacional y regional |
| 3 | **INE – ENUSC + estadísticas experimentales comunales (SAE)** (https://www.ine.gob.cl/estadisticas-experimentales/seguridad-ciudadana) | Victimización (incluye delitos no denunciados) | Regional; comunal experimental | Capa "victimización" y comparación denuncia vs. victimización |
| 4 | **BCN – SIIT Estadísticas Territoriales** (https://www.bcn.cl/siit/estadisticasterritoriales) | Series comunales de seguridad, población y otras variables | Comunal / regional | Población y variables de contexto para tasas |
| 5 | **Humanitarian Data Exchange (HDX)** — dataset CEAD de robo por sorpresa 2018–2020 | Serie histórica limpia | Comunal | Validación cruzada / respaldo histórico |
| 6 | **INE – Proyecciones de población por comuna** | Denominador para tasas | Comunal, anual | Calcular tasa por 100.000 habitantes |
| 6b | **ENUSC – percepción de inseguridad** (https://www.ine.gob.cl/ENUSC) — tabulados, síntesis de resultados y **microdatos** de cada versión | Percepción de aumento de la delincuencia (país, comuna, barrio), sensación de inseguridad (al caminar de noche, en casa, en el barrio), exposición a incivilidades, evaluación de las policías | **Comunal** en ENUSC 2023 (136 comunas) y 2025 (2.ª medición comunal); **regional** en los demás años | **Capa "percepción"** del mapa y ficha de comuna (ver sección abajo) |
| 7 | **Límites comunales GeoJSON** (BCN mapas vectoriales / IDE Chile, o un repo público confiable de GeoJSON de comunas de Chile) | Geometrías | Comuna (346) y región (16) | Mapa base de la coropleta |

### Reglas sobre las fuentes

- **Primero investiga** cómo se descarga cada fuente (export CSV/XLSX, endpoint, archivo estático). No asumas que existe una API.
- Si una fuente **no se puede descargar automáticamente** (bloqueo, captcha, formulario), **no intentes evadirlo**: crea `data/raw/<fuente>/LEEME.md` con los pasos exactos para que yo la descargue a mano y deja el pipeline listo para leerla.
- Guarda siempre los archivos originales en `data/raw/` sin modificar, con la fecha de descarga.
- Documenta en `data/FUENTES.md`: URL, fecha de descarga, cobertura temporal, definiciones y limitaciones de cada fuente.

---

## Percepción de inseguridad (ENUSC)

Objetivo: mostrar **qué tan inseguro se siente la gente** en cada territorio, y compararlo con los casos policiales.

### Qué extraer
- Prioriza los **tabulados comunales oficiales** de ENUSC 2023 y 2025. Si no traen todos los indicadores, calcúlalos desde los **microdatos** usando los **factores de expansión y el diseño muestral** (estratos/conglomerados) que indique el manual de la base. Nunca calcules promedios simples sin ponderar.
- Indicadores mínimos (nombres exactos según el libro de códigos de cada año):
  - % que cree que la delincuencia **aumentó en el país**, **en su comuna** y **en su barrio**.
  - % que se siente **inseguro caminando solo de noche** en su barrio y **solo en su casa** de noche.
  - % que **espera ser víctima** de un delito en los próximos 12 meses.
  - **Exposición a incivilidades** en el barrio (consumo de drogas o alcohol en la calle, peleas, balaceras, etc.).
  - **Evaluación de Carabineros y PDI**, si viene.
- Regional para toda la serie histórica disponible, para tener la tendencia larga.

### Reglas de calidad (obligatorias)
- Guarda por cada estimación: valor, **error estándar o intervalo de confianza**, **coeficiente de variación** y **n muestral**.
- Usa los criterios de confiabilidad que publica el INE para la ENUSC. Si una estimación no cumple, márcala como **"poco confiable"** en el mapa (patrón rayado u opacidad baja) en lugar de esconderla en silencio.
- Las comunas que no están en la muestra van en **gris, "sin datos de encuesta"**. Nunca imputes ni interpoles valores entre comunas.
- La ENUSC es **urbana**: avísalo en la leyenda.
- Compara 2023 contra 2025 solo donde el INE dice que la serie es comparable.

### En el dashboard
- **Capa "Percepción"** en el mapa, con selector de indicador.
- **Vista "Percepción vs. realidad"**: un scatter por comuna (tasa de casos CEAD vs. % de percepción de inseguridad), con cuadrantes del tipo "mucho delito y alta percepción", "poco delito pero alta percepción", etc.
- En la ficha de comuna: bloque de percepción con valor, IC, comparación con la región y el país, y la evolución 2023 → 2025.

---

## Modelo de datos

1. **Normalización de territorios**
   - Usar el **código único territorial (CUT)** de comuna y región como llave de todo.
   - Tabla maestra `territorios` con: `cut_comuna`, `nombre_comuna`, `cut_region`, `nombre_region`, `nombre_normalizado` (sin tildes, minúsculas) para la búsqueda.
   - Resolver diferencias de nombres entre fuentes (tildes, "Aysén/Aisén", "Marchigüe/Marchihue", "Llay-Llay/Llaillay", etc.) con una tabla de equivalencias explícita y testeada.

2. **Tabla de hechos** `delitos_comuna_mes`
   - `cut_comuna`, `anio`, `mes`, `familia`, `grupo`, `delito`, `casos`, `fuente`.
   - Derivados: `poblacion`, `tasa_100k`, `variacion_interanual`.

3. **Tablas de contexto**: `ine_regional_anual`, `enusc_region`, `enusc_comunal_experimental` (marcada como experimental).

4. **Tabla de percepción** `percepcion_territorio`
   - `nivel` (pais/region/comuna), `cut`, `anio`, `indicador`, `valor_pct`, `ic_inf`, `ic_sup`, `cv`, `n_muestral`, `confiable` (bool), `fuente` (tabulado/microdatos).

5. **Salida**: exportar a **Parquet** (y JSON liviano precalculado para el front) en `data/processed/`.

---

## Funcionalidades del dashboard

### Mapa
- Coropleta por comuna (no heatmap de puntos, porque no hay coordenadas de casos), escala de color secuencial y leyenda clara.
- Vista inicial: Chile completo. Considerar el territorio insular (Isla de Pascua, Juan Fernández) como inset o botón de salto.
- Hover: tooltip con comuna, región, casos y tasa.
- Click: abre la **ficha de la comuna**.
- Toggle de nivel: **región ↔ comuna**.

### Buscador
- Campo único con **autocompletado** de regiones y comunas, tolerante a tildes y errores menores (fuzzy).
- Al seleccionar: zoom al territorio, se resalta y se abre su ficha.

### Filtros (globales, afectan mapa y gráficos)
- Rango de años y meses.
- Familia → grupo → tipo de delito (selector jerárquico). Por defecto: **todos los robos**.
- Métrica: **casos absolutos**, **tasa por 100.000 hab.** (por defecto) o **variación % interanual**.
- Fuente / capa: casos policiales (CEAD) vs. victimización (ENUSC).

### Ficha de territorio (panel lateral)
- KPIs: casos del período, tasa, variación vs. año anterior y ranking nacional y regional.
- Serie temporal mensual (línea).
- Desglose por tipo de delito (barras).
- Comparación con el promedio regional y nacional.
- Si hay dato ENUSC: victimización vs. denuncias.

### Vistas extra
- **Ranking** de comunas (tabla ordenable, filtrable por región, con mínimo de población configurable para no sobredimensionar comunas muy pequeñas en tasas).
- **Comparador** de hasta 4 comunas lado a lado.
- **Descarga** en CSV de la vista filtrada.
- URL compartible que guarde el estado (filtros + territorio seleccionado).

---

## Stack sugerido

- **ETL**: Python (`pandas` / `polars`, `duckdb`), scripts idempotentes en `etl/` y un `make data` (o `python etl/run_all.py`) que lo regenere todo.
- **Front**: Vite + React + TypeScript, **MapLibre GL** para el mapa y **Recharts** o **ECharts** para los gráficos. Datos servidos como archivos estáticos (Parquet vía DuckDB-WASM o JSON precalculado).
- **Geometrías**: simplificar el GeoJSON (`mapshaper`) para que cargue rápido; convertir a TopoJSON si conviene.
- **Deploy**: sitio 100 % estático (Vercel / Netlify / GitHub Pages), sin backend.
- Diseño limpio, responsive y usable en móvil. Modo claro/oscuro.

> Si prefieres algo más rápido como MVP, primero haz una versión en **Streamlit + pydeck/folium** con la misma lógica de datos y después migra al front estático.

---

## Calidad y validación

- Tests del ETL: las 346 comunas cruzan contra el GeoJSON sin huérfanas; los totales por región cuadran con la suma de comunas; no hay meses duplicados.
- Comparar los totales anuales del CEAD contra las cifras publicadas por el INE y documentar las diferencias (son fuentes con definiciones distintas: casos policiales ≠ denuncias).
- Marcar visualmente los datos **experimentales** (ENUSC comunal SAE) y las comunas con muy pocos casos o poca población.

## Notas metodológicas visibles en el dashboard

Incluir una sección "Acerca de los datos" que explique:
- Casos policiales = denuncias + detenciones en flagrancia; no es lo mismo que victimización (cifra negra).
- El CEAD clasifica por **delito**, no por objeto robado (no hay filtro "celulares").
- La percepción viene de una **encuesta urbana con muestra**: los valores comunales tienen margen de error y solo existen para las comunas incluidas en la muestra de ese año.
- Fecha de última actualización de cada fuente.

---

## Entregables

1. Repo con `etl/`, `data/raw/`, `data/processed/`, `web/`.
2. `README.md` con cómo instalar, actualizar los datos y desplegar.
3. `data/FUENTES.md` con trazabilidad completa.
4. Dashboard funcionando en local (`npm run dev`) y build estático listo para deploy.

## Forma de trabajo

1. Partir investigando y descargando las fuentes; mostrarme un resumen de qué se pudo obtener, con qué cobertura y qué quedó pendiente de descarga manual **antes** de construir el front.
2. Luego el ETL y el modelo de datos, con tests.
3. Después el mapa + buscador (núcleo del MVP).
4. Por último la ficha, el ranking, el comparador y las descargas.
