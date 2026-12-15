import type { Datos } from "../data";
import { useState } from "react";
import { autoria, cita, LICENCIA, WHATSAPP } from "../credito";
import * as fmt from "../formato";
import { NOTAS_SERIE } from "../notas";

const fecha = (iso?: string) => {
  if (!iso) return "sin fecha";
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} de ${fmt.MESES[m - 1]} de ${a}`;
};

/** Notas metodológicas y fechas de cada fuente. */
export default function Acerca({ datos }: { datos: Datos }) {
  const m = datos.meta;
  const [ua, um] = m.cead.ultimo_mes.split("-").map(Number);
  const anios = Object.keys(m.enusc?.tabulados ?? {}).join(" y ");

  return (
    <article className="vista vista-acerca" aria-labelledby="acerca-titulo">
      <h2 id="acerca-titulo">Acerca de los datos</h2>

      <h3>Casos policiales (CEAD)</h3>
      <p>
        El mapa, el ranking y el comparador usan los casos policiales que publica el Centro de Estudios y Análisis del Delito (CEAD)
        de la Subsecretaría de Prevención del Delito: denuncias que reciben Carabineros y la PDI, más las detenciones en flagrancia.
        Hay datos por comuna y mes desde {fmt.MESES[0]} de {m.cead.primer_mes.slice(0, 4)} hasta {fmt.MESES[um - 1]} de {ua}.
      </p>
      <ul>
        <li>
          Un caso policial no es lo mismo que un delito ocurrido. Muchos delitos no se denuncian (la "cifra negra"), y eso cambia
          según el delito y el lugar. La encuesta ENUSC mide esa diferencia: vea la ficha de cada comuna.
        </li>
        <li>
          El CEAD clasifica por tipo de delito, no por objeto robado: por eso no hay un filtro de "celulares" o "autos" salvo cuando
          el delito lo indica (robo de vehículo motorizado, por ejemplo).
        </li>
        <li>
          "Todos los robos" reúne los robos violentos (con violencia o intimidación, por sorpresa) y los robos con fuerza (en
          vivienda, en lugar no habitado, de vehículos, de objetos de vehículos y otros robos con fuerza). No incluye hurtos ni robos frustrados.
        </li>
        <li>
          La tasa es el número de casos del período por cada 100.000 habitantes, con la población proyectada por el INE (base {m.poblacion.base}).
          En comunas con menos de 5.000 habitantes, pocos casos mueven mucho la tasa: el mapa las marca con un rayado y el ranking permite excluirlas.
        </li>
        <li>
          La variación compara con el mismo período un año antes. Queda "sin base" si ese período tuvo cero casos.
        </li>
        <li>
          La ficha suma, como contexto, las estadísticas policiales anuales del INE por región: denuncias, detenciones en flagrancia,
          personas detenidas y víctimas registradas. El INE no las publica por comuna. Sus denuncias y detenciones se acercan a los
          casos del CEAD, pero no calzan exacto: son fuentes con definiciones y fechas de registro distintas.
        </li>
      </ul>

      <h4>Víctimas de homicidio</h4>
      <p>
        La ficha muestra también la cifra oficial de víctimas de homicidio consumado, del Informe Nacional de Víctimas de
        Homicidios Consumados que elabora el Centro para la Prevención de Homicidios y Delitos Violentos (Subsecretaría de
        Prevención del Delito) con datos del Observatorio de Homicidios, validados por el Ministerio Público. Cuenta personas
        fallecidas, no casos policiales: un caso puede tener varias víctimas y se recalifica durante el proceso penal. Por eso
        no calza con "Homicidios" del CEAD. Hay datos por región desde 2018 y por comuna solo del último informe. Las tasas
        del sitio usan la misma población que el resto (INE, base {m.poblacion.base}), así que pueden diferir en un decimal de
        las del informe.
      </p>

      <h4>Cambios en las series</h4>
      <p>
        Algunas cifras cambian por razones que no son la delincuencia: leyes que crean delitos, categorías que el CEAD dejó de usar
        y la pandemia, que en 2020 bajó mucho los casos de incivilidades y robos en la calle. Antes de comparar años lejanos, revise:
      </p>
      <ul>
        {NOTAS_SERIE.map((n) => <li key={n.delito}>{n.texto}</li>)}
      </ul>

      <h3>Percepción y victimización (ENUSC)</h3>
      <p>
        La Encuesta Nacional Urbana de Seguridad Ciudadana (ENUSC) del INE pregunta a personas y hogares cómo perciben la
        delincuencia y si fueron víctimas. Por comuna existe en {anios}, para una muestra de {m.enusc?.tabulados?.["2025"]?.comunas ?? 136} comunas.
      </p>
      <ul>
        <li>Es una encuesta urbana: no representa a la población rural.</li>
        <li>
          Cada valor tiene margen de error. La ficha muestra el intervalo de confianza de 95 % y la calificación de calidad del INE.
          En el mapa, las estimaciones poco o no fiables se pintan atenuadas; en el gráfico de percepción, con puntos huecos.
        </li>
        <li>
          Las comunas fuera de la muestra aparecen en gris como "sin datos de encuesta". Nunca se estiman valores a partir de
          comunas vecinas.
        </li>
        <li>
          Los indicadores de la encuesta que muestra el sitio se pueden comparar entre 2023 y 2025: la pregunta es la misma y el
          INE hace esa comparación en sus síntesis comunales. La ficha dice si el cambio es estadísticamente significativo al
          95 %, con una prueba aproximada a partir de los intervalos que publica el INE (el INE usa el diseño muestral completo,
          así que en casos al límite su conclusión puede diferir).
        </li>
        <li>
          La serie desde {datos.serieEnusc.anios[0]} de la ficha sale de la base interanual del INE, que reúne los indicadores
          comparables de todas las ediciones. Se calcula como indica el INE en su manual: zonas urbanas de las 102 comunas que la
          encuesta mide desde {datos.serieEnusc.anios[0]}, con el factor de expansión de cada período, y con el mismo método de
          error estándar y calidad que usa el INE (reproduce exacto sus tabulados regionales {datos.serieEnusc.anios.at(-1)}). Es
          regional: la encuesta no tiene serie larga por comuna. En 2014 no hay datos regionales, Ñuble aparece desde 2018 y desde{" "}
          {datos.serieEnusc.quiebre} cambió el diseño muestral, así que comparar con los años anteriores es solo referencial.
        </li>
        <li>
          "Se siente inseguro solo en su casa", de noche y de día, no viene en los tabulados del INE: el sitio lo calcula con los
          microdatos de la encuesta ({datos.percepcion.indicadores.find((i) => i.propio)?.anios.join(" y ") ?? "2023 y 2025"}), con
          el mismo método de error estándar, intervalo y calidad del INE. Cuenta a quienes se sienten inseguros o muy inseguros,
          sobre el total de personas encuestadas. Con ese método, el indicador "inseguro caminando de noche" calculado desde los
          microdatos da exactamente lo que publica el INE en todas las comunas, regiones y el país. Para 2023 se usa la base que
          el INE actualizó en 2025 para compararla con 2025.
        </li>
        <li>
          La evaluación de Carabineros ({datos.carabineros.anio}) se muestra con el reparto completo de respuestas, cada una con su
          intervalo. El total "bueno o muy bueno" suma dos estimaciones y no tiene intervalo propio. La encuesta comunal de 2023
          no publicó estos resultados por comuna, así que no hay comparación entre años.
        </li>
        <li>
          La victimización de hogares por delitos violentos de {datos.percepcion.sae.anio} es una estimación experimental del INE
          (estimación para áreas pequeñas) y se rotula como tal.
        </li>
      </ul>

      <h3 id="como-citar">Cómo citar y reutilizar</h3>
      <p>
        Este dashboard lo desarrolló {autoria()}. Sus gráficos, textos y datos procesados están bajo la licencia{" "}
        <a href={LICENCIA.url} target="_blank" rel="license noopener">Creative Commons Atribución 4.0 ({LICENCIA.nombre})</a>:
        se pueden copiar, adaptar y publicar, también con fines comerciales, siempre que se cite la fuente.
        Los datos originales son de sus instituciones (CEAD, INE y BCN) y también hay que nombrarlas.
      </p>
      <Cita texto={cita(new Date().getFullYear())} />
      <p>
        El mapa y cada gráfico tienen un botón <strong>Descargar imagen</strong>: el PNG ya incluye el título, la fuente
        de los datos y el crédito, así que se puede publicar tal cual. El archivo también guarda el autor, la licencia y el enlace
        de origen en sus metadatos.
      </p>
      <p>
        Para consultas, colaboraciones o usos en medios: WhatsApp{" "}
        <a href={WHATSAPP.url} target="_blank" rel="noopener">{WHATSAPP.texto}</a>.
      </p>

      <h3>Fechas de actualización</h3>
      <dl className="acerca-fechas">
        <dt>Casos policiales (CEAD)</dt>
        <dd>Hasta {fmt.MESES[um - 1]} de {ua}. Revisado el {fecha(m.cead.verificado)}.</dd>
        <dt>Encuesta ENUSC (INE)</dt>
        <dd>Versiones {anios}. Revisado el {fecha(m.enusc?.verificado)}.</dd>
        <dt>Estadísticas policiales (INE)</dt>
        <dd>Años {m.ine_policiales?.anios.join(" a ")}. Revisado el {fecha(m.ine_policiales?.verificado)}.</dd>
        <dt>Víctimas de homicidio</dt>
        <dd>Años {m.homicidios?.anios.join(" a ")}; por comuna, {m.homicidios?.anio_comunal}. Revisado el {fecha(m.homicidios?.verificado)}.</dd>
        <dt>Población (INE)</dt>
        <dd>Proyecciones base {m.poblacion.base}. Revisado el {fecha(m.poblacion.verificado)}.</dd>
        <dt>Límites comunales (BCN)</dt>
        <dd>Revisado el {fecha(m.geo.verificado)}.</dd>
      </dl>
      <p className="vista-nota">
        Las fuentes se revisan cada semana y el sitio se actualiza solo cuando alguna publica datos nuevos. El código y la
        documentación de cada fuente están en el repositorio del proyecto.
      </p>
    </article>
  );
}

function Cita({ texto }: { texto: string }) {
  const [copiada, setCopiada] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2500);
    } catch {
      setCopiada(false);
    }
  };
  return (
    <figure className="cita">
      <figcaption>Cita sugerida</figcaption>
      <blockquote>{texto}</blockquote>
      <button type="button" className="boton-secundario" onClick={copiar}>{copiada ? "Cita copiada" : "Copiar cita"}</button>
      <span className="visualmente-oculto" role="status">{copiada ? "Cita copiada al portapapeles" : ""}</span>
    </figure>
  );
}
