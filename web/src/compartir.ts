/** Enlaces de las redes para compartir. Son enlaces simples: no cargan código de terceros ni rastrean a quien visita. */
export function enlacesCompartir(texto: string, url: string): { nombre: string; href: string }[] {
  return [
    { nombre: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${texto}\n${url}`)}` },
    { nombre: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
  ];
}
