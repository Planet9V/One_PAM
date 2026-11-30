declare module "guacamole-common-js" {
  export class WebSocketTunnel {
    constructor(tunnelUrl: string);
  }
  export class Client {
    constructor(tunnel: WebSocketTunnel);
    connect(data?: string): void;
    disconnect(): void;
  }
  const Guacamole: {
    WebSocketTunnel: typeof WebSocketTunnel;
    Client: typeof Client;
  };
  export default Guacamole;
}
