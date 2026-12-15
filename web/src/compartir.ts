/** Enlaces de las redes para compartir. Son enlaces simples: no cargan código de terceros ni rastrean a quien visita. */
export function enlacesCompartir(texto: string, url: string): { nombre: string; href: string }[] {
  const t = encodeURIComponent(texto), u = encodeURIComponent(url);
  return [
    { nombre: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${texto}\n${url}`)}` },
    { nombre: "X", href: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    { nombre: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { nombre: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { nombre: "Correo", href: `mailto:?subject=${t}&body=${encodeURIComponent(`${texto}\n\n${url}`)}` },
  ];
}
