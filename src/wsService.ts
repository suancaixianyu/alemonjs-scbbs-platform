import { io, Socket } from "socket.io-client";
import { botConfig } from "./api/request";
import { getOnlineStatus } from "./api/message";
import { login } from "./api/user";

type EventHandler = (payload: any) => void;

class GlobalWSService {
  socket: Socket | null = null;
  private handlers: Record<string, EventHandler[]> = {};
  private connecting: Promise<Socket> | null = null;
  private authenticatedUserId = "";
  private authenticatedNickname = "";
  private lastAuth: {
    account: string;
    password: string;
    userId: string;
    host: string;
  } | null = null;

  /** 延迟初始化 WS，登录后调用 */
  async init(
    account: string,
    password: string,
    userId: string,
    host: string,
  ): Promise<Socket> {
    this.lastAuth = { account, password, userId, host };

    if (this.connecting) {
      return this.connecting;
    }

    this.connecting = this.doInit(account, password, userId, host).finally(
      () => {
        this.connecting = null;
      },
    );
    return this.connecting;
  }

  private async doInit(
    account: string,
    password: string,
    userId: string,
    host: string,
  ): Promise<Socket> {
    // 1. HTTP 登录拿 JWT
    if (!botConfig.token) {
      console.log("[SCBBS] logging in via HTTP...", {
        account,
        serverUrl: botConfig.serverUrl,
      });
      const res = await login({ account, password });
      const token = res.data?.data?.token;
      const user = res.data?.data?.user;
      if (!token) {
        throw new Error(
          `SCBBS 登录失败：响应中没有 token，body=${JSON.stringify(res.data)}`,
        );
      }
      botConfig.token = token;
      if (user?.id != null) {
        this.authenticatedUserId = String(user.id);
      }
      if (user?.nickname != null) {
        this.authenticatedNickname = String(user.nickname);
      }
      console.log("[SCBBS] HTTP login ok", {
        uid: user?.id,
        nickname: user?.nickname,
        tokenPrefix: `${String(token).slice(0, 16)}...`,
      });
      if (user?.id != null && String(user.id) !== String(userId)) {
        console.warn(
          `[SCBBS] 配置 uid=${userId} 与登录账号 uid=${user.id} 不一致，将以登录 uid 为准判定 @自己`,
        );
      }
    }

    const authenticatedUserId = this.authenticatedUserId || String(userId);

    // 2. 复用已有 socket
    if (this.socket) {
      // 后端只接受 JWT，并从 JWT 中解析用户身份，不再信任客户端 userId。
      this.socket.auth = { token: botConfig.token };
      if (!this.socket.connected) {
        this.socket.connect();
        await this.waitConnected(this.socket, 15000);
      }
      await this.logOnlineStatus(authenticatedUserId);
      return this.socket;
    }

    // 3. 新建连接：先 autoConnect=false，挂好日志后再 connect，避免丢事件
    this.socket = io(host, {
      auth: { token: botConfig.token },
      transports: ["websocket"],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    this.socket.on("connect", () => {
      console.log(
        "✅ WS connected:",
        this.socket?.id,
        "userId:",
        authenticatedUserId,
      );
      void this.logOnlineStatus(authenticatedUserId);
    });

    this.socket.on("disconnect", (reason) => {
      console.log("❌ WS disconnected:", reason);
    });

    this.socket.on("connect_error", (error) => {
      console.error("❌ WS connect_error:", {
        message: error.message,
        name: error.name,
        data: (error as any).data,
      });
    });

    this.socket.on("forceLogout", (payload) => {
      console.warn("[SCBBS] forceLogout", payload);
      botConfig.token = "";
    });

    this.socket.onAny((event, payload) => {
      this.dispatch(event, payload);
    });

    this.socket.connect();
    await this.waitConnected(this.socket, 15000);
    await this.logOnlineStatus(authenticatedUserId);
    return this.socket;
  }

  private waitConnected(socket: Socket, timeoutMs: number): Promise<void> {
    if (socket.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`SCBBS WS 连接超时 ${timeoutMs}ms`));
      }, timeoutMs);

      const onConnect = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };

      const cleanup = () => {
        clearTimeout(timer);
        socket.off("connect", onConnect);
        socket.off("connect_error", onError);
      };

      socket.on("connect", onConnect);
      socket.on("connect_error", onError);
    });
  }

  private async logOnlineStatus(userId: string) {
    try {
      const res = await getOnlineStatus(Number(userId));
      const online = res.data?.data;
      console.log("[SCBBS] server online status for", userId, "=>", online);
      if (online !== true) {
        console.warn(
          "[SCBBS] 服务端未把机器人标记为在线。请确认 JWT 鉴权是否成功、后端是否多实例且已部署跨实例推送补丁。",
        );
      }
    } catch (error: any) {
      console.warn(
        "[SCBBS] 查询在线状态失败:",
        error?.msg || error?.message || error,
      );
    }
  }

  /** 注册事件回调 */
  on(event: string, handler: EventHandler) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(handler);
  }

  /** 内部分发事件 */
  private dispatch(event: string, payload: any) {
    if (this.handlers[event]) {
      this.handlers[event].forEach((h) => h(payload));
    }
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
    return !!this.socket?.connected;
  }

  /** 登录后的真实用户 id（优先于配置 uid） */
  getAuthenticatedUserId() {
    return this.authenticatedUserId;
  }

  /** 登录后的昵称，用于文本 @昵称 兜底判定 */
  getAuthenticatedNickname() {
    return this.authenticatedNickname;
  }

  /** 重新登录并连接（token 失效时） */
  async reauth() {
    if (!this.lastAuth) {
      throw new Error("SCBBS reauth 失败：尚未 init");
    }
    botConfig.token = "";
    if (this.socket) {
      this.socket.disconnect();
    }
    return this.init(
      this.lastAuth.account,
      this.lastAuth.password,
      this.lastAuth.userId,
      this.lastAuth.host,
    );
  }
}

export const wsService = new GlobalWSService();
