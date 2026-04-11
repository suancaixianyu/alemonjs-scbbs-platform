import { io, Socket } from "socket.io-client";
import { botConfig } from "./api/request";

type EventHandler = (payload: any) => void;

class GlobalWSService {
  socket: Socket | null = null;
  private handlers: Record<string, EventHandler[]> = {};

  /** 延迟初始化 WS，登录后调用 */
  init(
    account: string,
    password: string,
    userId: string,
    host = "https://m.suancaixianyu.cn",
  ): Socket {
    if (this.socket) return this.socket; // 只初始化一次

    this.socket = io(host, {
      auth: { userId, token: "123" },
      transports: ["websocket"],
    });

    this.socket.on("connect", () => {
      console.log("✅ WS connected:", this.socket?.id);
      this.socket.emit(
        "login",
        {
          account,
          password,
        },
        (payload: any) => {
          console.log("✅ WS login response:", payload);
          if (payload) {
            botConfig.token = payload.token;
          }
        },
      );
    });

    this.socket.on("disconnect", (reason) => {
      console.log("❌ WS disconnected:", reason);
    });

    this.socket.onAny((event, payload) => {
      this.dispatch(event, payload);
    });

    return this.socket;
  }

  /** 注册事件回调 */
  on(event: string, handler: EventHandler) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(handler);
  }

  /** 内部分发事件 */
  private dispatch(event: string, payload: any) {
    // 调用所有回调
    if (this.handlers[event]) this.handlers[event].forEach((h) => h(payload));

    // chatMessage 默认存 store
    // if (event === 'chatMessage') {
    //   this.chatStore.pushMessage(String(payload.fromUserId), payload)
    // }
  }

  /** 向后端发消息 */
  emit(event: string, payload: any) {
    this.socket?.emit(event, payload);
  }

  /** 取消订阅 */
  off(event: string, handler: EventHandler) {
    if (!this.handlers[event]) return;
    this.handlers[event] = this.handlers[event].filter((h) => h !== handler);
  }

  /** 判断是否已经初始化 */
  isConnected() {
    return !!this.socket;
  }
}

export const wsService = new GlobalWSService();
