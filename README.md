# Dashboard de delitos en Chile

Datos públicos agregados de delitos (CEAD), percepción de inseguridad (ENUSC) y contexto (INE, BCN)
por región y comuna.

## Requisitos

- Python 3.9+ con un entorno virtual: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`
- Node 18+ (el paso de geometrías usa `npx mapshaper`)
- `pdftotext` de poppler (`brew install poppler`): lee el informe oficial de homicidios. Cada año hay que agregar la URL del
  informe nuevo en `etl/download/homicidios.py`.

## Actualizar los datos

```sh
.venv/bin/python etl/download/run_all.py   # baja lo nuevo de cada fuente a data/raw/ (CEAD: ~30 min)
.venv/bin/python etl/run_all.py            # regenera data/processed/
.venv/bin/python -m pytest tests           # valida el resultado
```

`etl/run_all.py --descargar` hace los dos primeros pasos juntos.

## Sitio y actualización automática

El sitio (`web/`, Vite + React + MapLibre) se publica en Cloudflare Pages, proyecto `delitos-chile`.
Para verlo en local: `cd web && npm install && npm run dev` (después de correr el ETL).

La actualización semanal no corre en GitHub Actions porque el CEAD bloquea sus IPs (HTTP 403).
Corre en un Mac con IP chilena:

- `scripts/instalar_actualizador.sh` clona el repo en `~/delitos-chile-auto` y programa una tarea
  de launchd los lunes a las 9:00 (requiere sesión de `npx wrangler login`).
- `scripts/actualizar.sh` descarga, y solo si hay datos sin publicar (aunque vengan de una corrida que falló) corre ETL, tests, build y
  `wrangler pages deploy`; luego sube a GitHub los manifest de las fuentes. Con `--forzar` publica
  siempre; con `--solo-sitio` publica cambios de código sin consultar las fuentes. Deja un log por día en `logs/` y avisa con una notificación si algo falla.

En GitHub Actions solo queda la verificación del código (`.github/workflows/verificar.yml`).

- Fuentes, cobertura y limitaciones: [data/FUENTES.md](data/FUENTES.md)
- Tablas y reglas del modelo de datos: [data/MODELO.md](data/MODELO.md)

## Licencia

El contenido del dashboard está bajo CC BY 4.0: ver [LICENCIA.md](LICENCIA.md).
