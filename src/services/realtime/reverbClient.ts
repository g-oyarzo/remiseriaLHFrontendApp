/**
 * Cliente mínimo del protocolo Pusher (v7) para Laravel Reverb.
 *
 * Por qué un cliente propio y no laravel-echo + pusher-js (ver
 * memoria/DECISIONES_TECNICAS.md, DT-07):
 * - Reverb valida el encabezado `Origin` contra REVERB_ALLOWED_ORIGINS. El
 *   WebSocket de React Native admite encabezados en su tercer argumento,
 *   pero pusher-js no los expone; acá se envía un Origin fijo y acordado.
 * - La autorización de canales privados usa el token Bearer de Sanctum en
 *   `POST /api/v1/broadcasting/auth`, igual que la API.
 * - Control explícito de reconexión y del aviso de "reconectado" para que
 *   las pantallas resincronicen por REST (el backend no reenvía eventos).
 *
 * Solo recibe eventos: los eventos de cliente (`client-*`) están
 * deshabilitados en el backend (error 4301).
 */

export type EstadoConexion = 'desconectado' | 'conectando' | 'conectado' | 'esperando_reintento';

export type ManejadorEvento = (datos: unknown) => void;

export interface OpcionesReverb {
  key: string;
  host: string;
  port: number;
  scheme: 'http' | 'https';
  origin: string;
  /** Obtiene la firma de un canal privado (POST /broadcasting/auth). */
  autorizar: (socketId: string, canal: string) => Promise<string>;
  /** Fábrica inyectable para las pruebas. */
  crearSocket?: (url: string, origin: string) => WebSocket;
  reintentoBaseMs?: number;
  reintentoMaximoMs?: number;
}

interface Canal {
  nombre: string;
  manejadores: Map<string, Set<ManejadorEvento>>;
  suscripto: boolean;
  /** Aumenta en cada intento para descartar autorizaciones viejas. */
  generacion: number;
}

interface MensajePusher {
  event?: string;
  channel?: string;
  data?: unknown;
}

/** El WebSocket de React Native acepta encabezados en el tercer argumento. */
type WebSocketReactNative = new (
  url: string,
  protocolos: string[],
  opciones: { headers: Record<string, string> },
) => WebSocket;

const CODIGOS_SIN_REINTENTO = new Set([4000, 4001, 4003, 4009]);

export class ReverbClient {
  private socket: WebSocket | null = null;
  private socketId: string | null = null;
  private estado: EstadoConexion = 'desconectado';
  private readonly canales = new Map<string, Canal>();
  private readonly oyentesEstado = new Set<(estado: EstadoConexion) => void>();
  private readonly oyentesReconexion = new Set<() => void>();
  private intentos = 0;
  private temporizadorReintento: ReturnType<typeof setTimeout> | null = null;
  private temporizadorActividad: ReturnType<typeof setTimeout> | null = null;
  private temporizadorPong: ReturnType<typeof setTimeout> | null = null;
  private tiempoActividadMs = 30_000;
  private deseaConexion = false;
  private yaConectoAntes = false;

  constructor(private readonly opciones: OpcionesReverb) {}

  get estadoActual(): EstadoConexion {
    return this.estado;
  }

  get configurado(): boolean {
    return Boolean(this.opciones.key && this.opciones.host);
  }

  conectar(): void {
    this.deseaConexion = true;
    if (!this.configurado) return;
    if (this.socket || this.estado === 'conectando') return;
    this.limpiarReintento();
    this.cambiarEstado('conectando');

    const protocolo = this.opciones.scheme === 'https' ? 'wss' : 'ws';
    const url = `${protocolo}://${this.opciones.host}:${this.opciones.port}/app/${encodeURIComponent(
      this.opciones.key,
    )}?protocol=7&client=remiserialh-rn&version=1.0.0&flash=false`;

    const socket = this.opciones.crearSocket
      ? this.opciones.crearSocket(url, this.opciones.origin)
      : new (WebSocket as unknown as WebSocketReactNative)(url, [], {
          headers: this.opciones.origin ? { Origin: this.opciones.origin } : {},
        });
    this.socket = socket;

    socket.onmessage = (evento: { data?: unknown }) => this.alRecibir(String(evento.data));
    socket.onclose = (evento: { code?: number }) => this.alCerrar(socket, evento.code ?? 1006);
    socket.onerror = () => {
      // React Native emite `error` y luego `close`; la reconexión se decide en onclose.
    };
  }

  desconectar(): void {
    this.deseaConexion = false;
    this.limpiarReintento();
    this.limpiarActividad();
    const socket = this.socket;
    this.socket = null;
    this.socketId = null;
    for (const canal of this.canales.values()) canal.suscripto = false;
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      try {
        socket.close();
      } catch {
        /* ya cerrado */
      }
    }
    this.cambiarEstado('desconectado');
  }

  /** Cierra la conexión y olvida todos los canales (cierre de sesión). */
  reiniciar(): void {
    this.desconectar();
    this.canales.clear();
    this.yaConectoAntes = false;
    this.intentos = 0;
  }

  /**
   * Escucha un evento de un canal privado. El nombre se pasa sin el
   * prefijo: `viaje.12` se suscribe como `private-viaje.12`.
   * Devuelve la función para dejar de escuchar.
   */
  escuchar(canalPrivado: string, evento: string, manejador: ManejadorEvento): () => void {
    const nombre = `private-${canalPrivado}`;
    let canal = this.canales.get(nombre);
    if (!canal) {
      canal = { nombre, manejadores: new Map(), suscripto: false, generacion: 0 };
      this.canales.set(nombre, canal);
      if (this.socketId) void this.suscribir(canal);
    }
    let manejadores = canal.manejadores.get(evento);
    if (!manejadores) {
      manejadores = new Set();
      canal.manejadores.set(evento, manejadores);
    }
    manejadores.add(manejador);

    return () => {
      const actual = this.canales.get(nombre);
      if (!actual) return;
      actual.manejadores.get(evento)?.delete(manejador);
      if (actual.manejadores.get(evento)?.size === 0) actual.manejadores.delete(evento);
      if (actual.manejadores.size === 0) {
        this.canales.delete(nombre);
        if (actual.suscripto) this.enviar({ event: 'pusher:unsubscribe', data: { channel: nombre } });
      }
    };
  }

  alCambiarEstado(oyente: (estado: EstadoConexion) => void): () => void {
    this.oyentesEstado.add(oyente);
    return () => this.oyentesEstado.delete(oyente);
  }

  /** Se llama después de cada reconexión (no en la primera conexión). */
  alReconectar(oyente: () => void): () => void {
    this.oyentesReconexion.add(oyente);
    return () => this.oyentesReconexion.delete(oyente);
  }

  /* ----------------------------- interno ----------------------------- */

  private cambiarEstado(estado: EstadoConexion): void {
    if (this.estado === estado) return;
    this.estado = estado;
    for (const oyente of this.oyentesEstado) oyente(estado);
  }

  private enviar(mensaje: Record<string, unknown>): void {
    if (this.socket && this.socket.readyState === 1) {
      this.socket.send(JSON.stringify(mensaje));
    }
  }

  private alRecibir(texto: string): void {
    let mensaje: MensajePusher;
    try {
      mensaje = JSON.parse(texto) as MensajePusher;
    } catch {
      return;
    }
    this.programarActividad();

    let datos: unknown = mensaje.data;
    if (typeof datos === 'string') {
      try {
        datos = JSON.parse(datos);
      } catch {
        /* datos no JSON: se entregan tal cual */
      }
    }

    switch (mensaje.event) {
      case 'pusher:connection_established': {
        const info = datos as { socket_id?: string; activity_timeout?: number };
        this.socketId = info.socket_id ?? null;
        if (info.activity_timeout) this.tiempoActividadMs = Math.max(10, info.activity_timeout) * 1000;
        this.intentos = 0;
        this.cambiarEstado('conectado');
        for (const canal of this.canales.values()) void this.suscribir(canal);
        if (this.yaConectoAntes) for (const oyente of this.oyentesReconexion) oyente();
        this.yaConectoAntes = true;
        return;
      }
      case 'pusher:ping':
        this.enviar({ event: 'pusher:pong', data: {} });
        return;
      case 'pusher:pong':
        if (this.temporizadorPong) clearTimeout(this.temporizadorPong);
        this.temporizadorPong = null;
        return;
      case 'pusher_internal:subscription_succeeded': {
        const canal = mensaje.channel ? this.canales.get(mensaje.channel) : undefined;
        if (canal) canal.suscripto = true;
        return;
      }
      case 'pusher:error':
      case 'pusher:subscription_error':
        return;
      default:
        break;
    }

    if (!mensaje.channel || !mensaje.event) return;
    const manejadores = this.canales.get(mensaje.channel)?.manejadores.get(mensaje.event);
    if (!manejadores) return;
    for (const manejador of [...manejadores]) {
      try {
        manejador(datos);
      } catch {
        /* un manejador con error no corta a los demás */
      }
    }
  }

  private async suscribir(canal: Canal): Promise<void> {
    const socketId = this.socketId;
    if (!socketId) return;
    canal.generacion += 1;
    const generacion = canal.generacion;
    try {
      const firma = await this.opciones.autorizar(socketId, canal.nombre);
      // Si mientras tanto se reconectó o se dejó de escuchar, no enviar.
      if (this.socketId !== socketId || this.canales.get(canal.nombre) !== canal || canal.generacion !== generacion) {
        return;
      }
      this.enviar({ event: 'pusher:subscribe', data: { channel: canal.nombre, auth: firma } });
    } catch {
      // 403: el usuario no puede escuchar ese canal (por ejemplo, el viaje ya
      // no es suyo). La pantalla igual funciona con datos REST.
    }
  }

  private alCerrar(socket: WebSocket, codigo: number): void {
    if (socket !== this.socket) return;
    this.socket = null;
    this.socketId = null;
    this.limpiarActividad();
    for (const canal of this.canales.values()) canal.suscripto = false;

    if (!this.deseaConexion || CODIGOS_SIN_REINTENTO.has(codigo)) {
      this.cambiarEstado('desconectado');
      return;
    }
    this.programarReintento();
  }

  private programarReintento(): void {
    this.limpiarReintento();
    const base = this.opciones.reintentoBaseMs ?? 1_000;
    const maximo = this.opciones.reintentoMaximoMs ?? 30_000;
    const espera = Math.min(maximo, base * 2 ** this.intentos) * (0.8 + Math.random() * 0.4);
    this.intentos += 1;
    this.cambiarEstado('esperando_reintento');
    this.temporizadorReintento = setTimeout(() => {
      this.temporizadorReintento = null;
      this.conectar();
    }, espera);
  }

  /** Reintenta ya (por ejemplo, al recuperar la red o volver al primer plano). */
  reintentarAhora(): void {
    if (!this.deseaConexion) return;
    if (this.estado === 'esperando_reintento' || this.estado === 'desconectado') {
      this.intentos = 0;
      this.limpiarReintento();
      this.conectar();
    }
  }

  private limpiarReintento(): void {
    if (this.temporizadorReintento) clearTimeout(this.temporizadorReintento);
    this.temporizadorReintento = null;
  }

  private programarActividad(): void {
    this.limpiarActividad();
    this.temporizadorActividad = setTimeout(() => {
      // Sin tráfico durante activity_timeout: se envía un ping y, si no hay
      // pong en 15 s, se fuerza la reconexión.
      this.enviar({ event: 'pusher:ping', data: {} });
      this.temporizadorPong = setTimeout(() => {
        const socket = this.socket;
        if (!socket) return;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          /* ya cerrado */
        }
        this.alCerrar(socket, 1006);
      }, 15_000);
    }, this.tiempoActividadMs);
  }

  private limpiarActividad(): void {
    if (this.temporizadorActividad) clearTimeout(this.temporizadorActividad);
    if (this.temporizadorPong) clearTimeout(this.temporizadorPong);
    this.temporizadorActividad = null;
    this.temporizadorPong = null;
  }
}
