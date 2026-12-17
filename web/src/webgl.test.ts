import { describe, expect, it } from "vitest";
import { hayWebGL } from "./webgl";

const lienzo = (getContext: (tipo: string) => unknown) => () => ({ getContext }) as unknown as HTMLCanvasElement;

describe("hayWebGL", () => {
  it("acepta webgl2, o webgl si no hay webgl2 (lo mismo que intenta MapLibre)", () => {
    const gl = { getExtension: () => null };
    expect(hayWebGL(lienzo((t) => (t === "webgl2" ? gl : null)))).toBe(true);
    expect(hayWebGL(lienzo((t) => (t === "webgl" ? gl : null)))).toBe(true);
  });
  it("es falso si el navegador no entrega contexto", () => {
    expect(hayWebGL(lienzo(() => null))).toBe(false);
  });
  it("es falso, sin lanzar, si pedir el contexto falla", () => {
    expect(hayWebGL(lienzo(() => { throw new Error("bloqueado"); }))).toBe(false);
  });
  it("libera el contexto de prueba: los navegadores permiten pocos a la vez", () => {
    let liberado = false;
    const gl = { getExtension: (n: string) => (n === "WEBGL_lose_context" ? { loseContext: () => { liberado = true; } } : null) };
    hayWebGL(lienzo(() => gl));
    expect(liberado).toBe(true);
  });
});
