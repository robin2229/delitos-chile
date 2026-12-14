// Autoría, contacto y licencia del sitio: un solo lugar para el pie, "Acerca de los datos" y la cita.
export const AUTOR = "Robin";
export const MARCA = "Protón Producciones";
export const MARCA_URL = "https://protonproducciones.cl";
export const SITIO = "https://delitos-chile.protonproducciones.cl";
export const WHATSAPP = { texto: "+56 9 5410 0884", url: "https://wa.me/56954100884" };
export const LICENCIA = { nombre: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/deed.es" };

export const autoria = () => (AUTOR ? `${AUTOR} de ${MARCA}` : MARCA);

/** Cita sugerida para medios e informes. */
export const cita = (anio: number) =>
  `Delitos en Chile por comuna (${anio}). ${autoria()}. Datos: CEAD (Subsecretaría de Prevención del Delito), INE y BCN. ` +
  `Licencia ${LICENCIA.nombre}. ${SITIO}`;
