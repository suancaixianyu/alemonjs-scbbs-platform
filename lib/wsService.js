import { io } from 'socket.io-client';
import { botConfig } from './api/request.js';
import { getOnlineStatus } from './api/message.js';
import { login } from './api/user.js';

class GlobalWSService {
    socket = null;
    handlers = {};
    connecting = null;
    authenticatedUserId = "";
    authenticatedNickname = "";
    lastAuth = null;
    async init(account, password, userId, host) {
        this.lastAuth = { account, password, userId, host };
        if (this.connecting) {
            return this.connecting;
        }
        this.connecting = this.doInit(account, password, userId, host).finally(() => {
            this.connecting = null;
        });
        return this.connecting;
    }
    async doInit(account, password, userId, host) {
        if (!botConfig.token) {
            console.log("[SCBBS] logging in via HTTP...", {
                account,
                serverUrl: botConfig.serverUrl,
            });
            const res = await login({ account, password });
            const token = res.data?.data?.token;
            const user = res.data?.data?.user;
            if (!token) {
                throw new Error(`SCBBS 登录失败：响应中没有 token，body=${JSON.stringify(res.data)}`);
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
                console.warn(`[SCBBS] 配置 uid=${userId} 与登录账号 uid=${user.id} 不一致，将以登录 uid 为准判定 @自己`);
            }
        }
        const authenticatedUserId = this.authenticatedUserId || String(userId);
        if (this.socket) {
            this.socket.auth = { token: botConfig.token };
            if (!this.socket.connected) {
                this.socket.connect();
                await this.waitConnected(this.socket, 15000);
            }
            await this.logOnlineStatus(authenticatedUserId);
            return this.socket;
        }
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
            console.log("✅ WS connected:", this.socket?.id, "userId:", authenticatedUserId);
            void this.logOnlineStatus(authenticatedUserId);
        });
        this.socket.on("disconnect", (reason) => {
            console.log("❌ WS disconnected:", reason);
        });
        this.socket.on("connect_error", (error) => {
            console.error("❌ WS connect_error:", {
                message: error.message,
                name: error.name,
                data: error.data,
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
    waitConnected(socket, timeoutMs) {
        if (socket.connected)
            return Promise.resolve();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                cleanup();
                reject(new Error(`SCBBS WS 连接超时 ${timeoutMs}ms`));
            }, timeoutMs);
            const onConnect = () => {
                cleanup();
                resolve();
            };
            const onError = (err) => {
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
    async logOnlineStatus(userId) {
        try {
            const res = await getOnlineStatus(Number(userId));
            const online = res.data?.data;
            console.log("[SCBBS] server online status for", userId, "=>", online);
            if (online !== true) {
                console.warn("[SCBBS] 服务端未把机器人标记为在线。请确认 JWT 鉴权是否成功、后端是否多实例且已部署跨实例推送补丁。");
            }
        }
        catch (error) {
            console.warn("[SCBBS] 查询在线状态失败:", error?.msg || error?.message || error);
        }
    }
    on(event, handler) {
        if (!this.handlers[event])
            this.handlers[event] = [];
        this.handlers[event].push(handler);
    }
    dispatch(event, payload) {
        if (this.handlers[event]) {
            this.handlers[event].forEach((h) => h(payload));
        }
    }
    emit(event, payload) {
        this.socket?.emit(event, payload);
    }
    off(event, handler) {
        if (!this.handlers[event])
            return;
        this.handlers[event] = this.handlers[event].filter((h) => h !== handler);
    }
    isConnected() {
        return !!this.socket?.connected;
    }
    getAuthenticatedUserId() {
        return this.authenticatedUserId;
    }
    getAuthenticatedNickname() {
        return this.authenticatedNickname;
    }
    async reauth() {
        if (!this.lastAuth) {
            throw new Error("SCBBS reauth 失败：尚未 init");
        }
        botConfig.token = "";
        if (this.socket) {
            this.socket.disconnect();
        }
        return this.init(this.lastAuth.account, this.lastAuth.password, this.lastAuth.userId, this.lastAuth.host);
    }
}
const wsService = new GlobalWSService();

export { wsService };
