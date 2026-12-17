import { Component, type ReactNode } from "react";

interface Props {
  onFalla: () => void;
  children: ReactNode;
}

/** Contiene los errores del mapa: sin esto, React desmonta la página completa. Quien lo usa muestra el reemplazo. */
export default class LimiteMapa extends Component<Props, { fallo: boolean }> {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  componentDidCatch() {
    this.props.onFalla();
  }

  render() {
    return this.state.fallo ? null : this.props.children;
  }
}
