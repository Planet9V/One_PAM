import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildRdpTunnelEndpoint,
  buildRdpWsUrl,
  connectGuacamoleSession,
} from "../AirlockRdpCanvas";

describe("AirlockRdpCanvas Guacamole wiring", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    vi.stubGlobal("window", {
      location: {
        protocol: "http:",
        hostname: "airlock.local",
        host: "airlock.local:4600",
        port: "4600",
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalWindow !== undefined) {
      globalThis.window = originalWindow;
    }
  });

  it("builds a clean mode=guac WebSocket URL without trailing question mark", () => {
    const url = buildRdpWsUrl({
      sessionId: "rdp-scada-1",
      zone: "ot-scada",
      assetId: "ast:scada-hmi",
      protocol: "rdp",
    });
    expect(url).toBe(
      "ws://airlock.local:8600/ws/rdp/rdp-scada-1?mode=guac&zone=ot-scada&asset_id=ast%3Ascada-hmi&protocol=rdp"
    );

    const endpoint = buildRdpTunnelEndpoint({
      sessionId: "rdp-scada-1",
      zone: "ot-scada",
      assetId: "ast:scada-hmi",
      protocol: "vnc",
    });
    expect(endpoint.baseUrl).toBe("ws://airlock.local:8600/ws/rdp/rdp-scada-1");
    expect(endpoint.query).toBe("mode=guac&zone=ot-scada&asset_id=ast%3Ascada-hmi&protocol=vnc");
  });

  it("wires Guacamole.WebSocketTunnel, Client display, Mouse, Keyboard, and cleanup", () => {
    const displayEl = { nodeName: "DIV" } as unknown as HTMLElement;
    const containerEl = {
      replaceChildren: vi.fn(),
      focus: vi.fn(),
    } as unknown as HTMLElement;

    const connectSpy = vi.fn();
    const disconnectSpy = vi.fn();
    const sendMouseSpy = vi.fn();
    const sendKeySpy = vi.fn();
    const showCursorSpy = vi.fn();
    const mouseOnEachSpy = vi.fn();
    const mouseResetSpy = vi.fn();
    const kbResetSpy = vi.fn();

    let createdTunnelUrl = "";
    let createdClient: Record<string, unknown> | null = null;
    let createdTunnel: Record<string, unknown> | null = null;
    let createdKeyboard: Record<string, unknown> | null = null;

    class MockWebSocketTunnel {
      onerror: ((status: { code?: number; message?: string }) => void) | null = null;
      constructor(url: string) {
        createdTunnelUrl = url;
        createdTunnel = this as unknown as Record<string, unknown>;
      }
    }

    class MockClient {
      onstatechange: ((state: number) => void) | null = null;
      onerror: ((status: { code?: number; message?: string }) => void) | null = null;
      constructor(_tunnel: unknown) {
        createdClient = this as unknown as Record<string, unknown>;
      }
      connect = connectSpy;
      disconnect = disconnectSpy;
      sendMouseState = sendMouseSpy;
      sendKeyEvent = sendKeySpy;
      getDisplay() {
        return {
          getElement: () => displayEl,
          showCursor: showCursorSpy,
        };
      }
    }

    class MockMouse {
      constructor(_el: HTMLElement) {}
      onEach = mouseOnEachSpy;
      reset = mouseResetSpy;
    }

    class MockKeyboard {
      onkeydown: ((keysym: number) => boolean) | null = null;
      onkeyup: ((keysym: number) => void) | null = null;
      constructor(_el: HTMLElement) {
        createdKeyboard = this as unknown as Record<string, unknown>;
      }
      reset = kbResetSpy;
    }

    const onStatus = vi.fn();
    const dispose = connectGuacamoleSession({
      guac: {
        WebSocketTunnel: MockWebSocketTunnel as never,
        Client: MockClient as never,
        Mouse: MockMouse as never,
        Keyboard: MockKeyboard as never,
      },
      props: {
        sessionId: "rdp-hmi-2",
        zone: "ot-scada",
        assetId: "ast:scada-hmi",
        protocol: "rdp",
      },
      container: containerEl,
      onStatusChange: onStatus,
    });

    expect(createdTunnelUrl).toBe("ws://airlock.local:8600/ws/rdp/rdp-hmi-2");
    expect(connectSpy).toHaveBeenCalledWith(
      "mode=guac&zone=ot-scada&asset_id=ast%3Ascada-hmi&protocol=rdp"
    );
    expect(containerEl.replaceChildren).toHaveBeenCalledWith(displayEl);
    expect(mouseOnEachSpy).toHaveBeenCalledTimes(1);

    // Simulate mouse callback
    const [, mouseCb] = mouseOnEachSpy.mock.calls[0] as [string[], (e: { state: unknown }) => void];
    mouseCb({ state: { x: 10, y: 20, left: true } });
    expect(sendMouseSpy).toHaveBeenCalledWith({ x: 10, y: 20, left: true }, true);

    // Simulate keyboard callbacks
    const kb = createdKeyboard as unknown as {
      onkeydown: (k: number) => boolean;
      onkeyup: (k: number) => void;
    };
    expect(kb.onkeydown(65)).toBe(false);
    expect(sendKeySpy).toHaveBeenCalledWith(1, 65);
    kb.onkeyup(65);
    expect(sendKeySpy).toHaveBeenCalledWith(0, 65);

    // Simulate Guacamole state transitions & tunnel error
    const clientObj = createdClient as unknown as { onstatechange: (s: number) => void };
    clientObj.onstatechange(3);
    expect(onStatus).toHaveBeenCalledWith("ready", expect.any(String));

    const tunnelObj = createdTunnel as unknown as {
      onerror: (st: { message?: string }) => void;
    };
    tunnelObj.onerror({ message: "guacd offline" });
    expect(onStatus).toHaveBeenCalledWith("offline", "guacd offline");

    dispose();
    expect(kbResetSpy).toHaveBeenCalledTimes(1);
    expect(mouseResetSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});
