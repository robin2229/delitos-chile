// Escalas de color del mapa. Secuencial: un tono (azul), claro → oscuro; en modo oscuro el ancla
// se invierte (valores bajos se funden con la superficie oscura). Divergente: azul (baja) ↔ rojo
// (alza) con gris neutro al centro. Pasos del azul tomados de la paleta de referencia validada.
export type Tema = "claro" | "oscuro";

const AZUL = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];

export const SECUENCIAL: Record<Tema, string[]> = {
  claro: AZUL,
  oscuro: [...AZUL].reverse(),
};

export const DIVERGENTE: Record<Tema, string[]> = {
  claro: ["#1757ac", "#338ced", "#9dc8f7", "#e6e8ea", "#f6b3b0", "#ec4647", "#a8282a"],
  oscuro: ["#6aabf1", "#2370cd", "#0e3d7e", "#3a3e43", "#7d2223", "#d93b3c", "#f39b98"],
};

export const MAPA: Record<Tema, { fondo: string; borde: string; sinDato: string; tinta: string; region: string; hielo: string }> = {
  claro: { fondo: "#e4e7e6", borde: "#ffffff", sinDato: "#c9cdd0", tinta: "#16191d", region: "#16191d", hielo: "#f4f6f6" },
  oscuro: { fondo: "#0f1113", borde: "#1b1e22", sinDato: "#33373c", tinta: "#f1f3f4", region: "#f1f3f4", hielo: "#24282c" },
};
