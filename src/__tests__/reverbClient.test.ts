import { ReverbClient } from '@/services/realtime/reverbClient';

class SocketFalso {
  readyState = 1;
  enviados: Record<string, unknown>[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(
    public url: string,
    public origin: string,
  ) {}
  send(texto: string) {
    this.enviados.push(JSON.parse(texto));
  }
  close() {
    this.readyState = 3;
  }
  recibir(evento: string, data: unknown, channel?: string) {
    this.onmessage?.({ data: JSON.stringify({ event: evento, channel, data: typeof data === 'string' ? data : JSON.stringify(data) }) });
  }
  cerrarDesdeServidor(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const esperar = () => new Promise<void>((r) => setTimeout(r, 0));

const creados: ReverbClient[] = [];
afterEach(() => {
  creados.splice(0).forEach((c) => c.desconectar());
  jest.useRealTimers();
});

function crear() {
  const sockets: SocketFalso[] = [];
  const autorizar = jest.fn(async (socketId: string, canal: string) => `clave:${socketId}:${canal}`);
  const cliente = new ReverbClient({
    key: 'clave-publica',
    host: 'ws.test',
    port: 443,
    scheme: 'https',
    origin: 'https://apps.test',
    autorizar,
    reintentoBaseMs: 10,
    reintentoMaximoMs: 20,
    crearSocket: (url, origin) => {
      const s = new SocketFalso(url, origin);
      sockets.push(s);
      return s as unknown as WebSocket;
    },
  });
  creados.push(cliente);
  return { cliente, sockets, autorizar };
}

describe('cliente de Reverb (protocolo Pusher 7)', () => {
  it('se conecta por wss con la clave pública y el Origin acordado', () => {
    const { cliente, sockets } = crear();
    cliente.conectar();
    expect(sockets[0].url).toBe('wss://ws.test:443/app/clave-publica?protocol=7&client=remiserialh-rn&version=1.0.0&flash=false');
    expect(sockets[0].origin).toBe('https://apps.test');
    expect(cliente.estadoActual).toBe('conectando');
  });

  it('autoriza el canal privado con el socket_id y se suscribe', async () => {
    const { cliente, sockets, autorizar } = crear();
    const manejador = jest.fn();
    cliente.escuchar('viaje.12', 'viaje.estado', manejador);
    cliente.conectar();
    sockets[0].recibir('pusher:connection_established', { socket_id: '123.456', activity_timeout: 30 });
    await esperar();
    expect(cliente.estadoActual).toBe('conectado');
    expect(autorizar).toHaveBeenCalledWith('123.456', 'private-viaje.12');
    expect(sockets[0].enviados).toContainEqual({
      event: 'pusher:subscribe',
      data: { channel: 'private-viaje.12', auth: 'clave:123.456:private-viaje.12' },
    });

    sockets[0].recibir('viaje.estado', { viaje_id: 12, estado: 'aceptado', conductor_id: 4 }, 'private-viaje.12');
    expect(manejador).toHaveBeenCalledWith({ viaje_id: 12, estado: 'aceptado', conductor_id: 4 });
  });

  it('responde los ping del servidor', () => {
    const { cliente, sockets } = crear();
    cliente.conectar();
    sockets[0].recibir('pusher:ping', {});
    expect(sockets[0].enviados).toContainEqual({ event: 'pusher:pong', data: {} });
  });

  it('reconecta, vuelve a suscribirse y avisa para resincronizar', async () => {
    jest.useFakeTimers();
    const { cliente, sockets, autorizar } = crear();
    const alReconectar = jest.fn();
    cliente.alReconectar(alReconectar);
    cliente.escuchar('conductor.4', 'asignacion.ofrecida', jest.fn());
    cliente.conectar();
    sockets[0].recibir('pusher:connection_established', { socket_id: '1.1' });
    sockets[0].cerrarDesdeServidor(1006);
    expect(cliente.estadoActual).toBe('esperando_reintento');
    jest.advanceTimersByTime(50);
    expect(sockets).toHaveLength(2);
    sockets[1].recibir('pusher:connection_established', { socket_id: '2.2' });
    jest.useRealTimers();
    await esperar();
    expect(autorizar).toHaveBeenLastCalledWith('2.2', 'private-conductor.4');
    expect(alReconectar).toHaveBeenCalledTimes(1);
    cliente.desconectar();
  });

  it('no reintenta si el servidor rechaza la aplicación (4009)', () => {
    jest.useFakeTimers();
    const { cliente, sockets } = crear();
    cliente.conectar();
    sockets[0].cerrarDesdeServidor(4009);
    jest.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(1);
    expect(cliente.estadoActual).toBe('desconectado');
    jest.useRealTimers();
  });

  it('se desuscribe cuando ya nadie escucha el canal', async () => {
    const { cliente, sockets } = crear();
    const dejar = cliente.escuchar('viaje.9', 'mensaje.nuevo', jest.fn());
    cliente.conectar();
    sockets[0].recibir('pusher:connection_established', { socket_id: '1.1' });
    await esperar();
    sockets[0].recibir('pusher_internal:subscription_succeeded', {}, 'private-viaje.9');
    dejar();
    expect(sockets[0].enviados).toContainEqual({ event: 'pusher:unsubscribe', data: { channel: 'private-viaje.9' } });
  });

  it('ignora eventos de canales que no escucha y no rompe con datos inválidos', () => {
    const { cliente, sockets } = crear();
    cliente.conectar();
    expect(() => sockets[0].onmessage?.({ data: 'no-json' })).not.toThrow();
    expect(() => sockets[0].recibir('viaje.estado', {}, 'private-viaje.99')).not.toThrow();
  });

  it('sin configuración no intenta conectarse', () => {
    const crearSocket = jest.fn();
    const cliente = new ReverbClient({ key: '', host: '', port: 443, scheme: 'https', origin: '', autorizar: jest.fn(), crearSocket });
    cliente.conectar();
    expect(crearSocket).not.toHaveBeenCalled();
  });
});
