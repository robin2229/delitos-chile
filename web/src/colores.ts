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

// Percepción (ENUSC): segunda rampa secuencial, un solo tono naranja (siguiente tono categórico),
// para que no se confunda con los casos policiales. Misma lógica de luminosidad que el azul.
const NARANJA = ["#fde3d3", "#fbc4a3", "#f8a273", "#f47c40", "#d65a1c", "#a94515", "#77300e"];
export const SECUENCIAL_PERCEPCION: Record<Tema, string[]> = {
  claro: NARANJA,
  oscuro: [...NARANJA].reverse(),
};

// Escala de respuestas (muy malo → muy bueno): divergente rojo ↔ azul con gris neutro al centro.
// Validada con el script de la guía de gráficos: categorías vecinas separadas (ΔE ≥ 15 con visión normal
// y en daltonismo). El gris y los pasos claros quedan bajo 3:1 contra el fondo: la tabla da los valores.
export const ESCALA_RESPUESTA: Record<Tema, string[]> = {
  claro: ["#c93334", "#f08a86", "#dcdfe2", "#7fb3ee", "#1f66c2"],
  oscuro: ["#f6a5a2", "#e0484a", "#383c41", "#3580dc", "#9cc8f7"],
};

// Series del comparador (hasta 4 líneas): primeros cuatro tonos de la paleta categórica validada,
// en su orden fijo. El color sigue al territorio según su posición en la lista, nunca a su ranking.
export const SERIES: Record<Tema, string[]> = {
  claro: ["#257de0", "#f47230", "#00b894", "#f2a600"],
  oscuro: ["#338ced", "#e76624", "#00a888", "#d28e05"],
};
