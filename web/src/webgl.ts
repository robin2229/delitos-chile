/** ¿Puede este navegador dibujar el mapa? Prueba los mismos contextos que MapLibre, sin lanzar nunca. */
export function hayWebGL(crear: () => HTMLCanvasElement = () => document.createElement("canvas")): boolean {
  try {
    const c = crear();
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext(); // los navegadores permiten pocos contextos a la vez
    return true;
  } catch {
    return false;
  }
}
