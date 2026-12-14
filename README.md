# Dashboard de delitos en Chile

Datos públicos agregados de delitos (CEAD), percepción de inseguridad (ENUSC) y contexto (INE, BCN)
por región y comuna.

## Requisitos

- Python 3.9+ con un entorno virtual: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`
- Node 18+ (el paso de geometrías usa `npx mapshaper`)

## Actualizar los datos

```sh
.venv/bin/python etl/download/run_all.py   # baja lo nuevo de cada fuente a data/raw/ (CEAD: ~10 min)
.venv/bin/python etl/run_all.py            # regenera data/processed/
.venv/bin/python -m pytest tests           # valida el resultado
```

`etl/run_all.py --descargar` hace los dos primeros pasos juntos.

- Fuentes, cobertura y limitaciones: [data/FUENTES.md](data/FUENTES.md)
- Tablas y reglas del modelo de datos: [data/MODELO.md](data/MODELO.md)
