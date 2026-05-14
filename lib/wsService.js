import { io } from 'socket.io-client';
import { botConfig } from './api/request.js';

class GlobalWSService {
    socket = null;
    handlers = {};
    init(account, password, userId, host = "https://m.suancaixianyu.cn") {
        if (this.socket)
            return this.socket;
        this.socket = io(host, {
            auth: { userId, token: "123" },
            transports: ["websocket"],
        });
        this.socket.on("connect", () => {
            console.log("✅ WS connected:", this.socket?.id);
            this.socket.emit("login", {
                account,
                password,
            }, (payload) => {
                console.log("✅ WS login response:", payload);
                if (payload) {
                    botConfig.token = payload.token;
                }
            });
        });
        this.socket.on("disconnect", (reason) => {
            console.log("❌ WS disconnected:", reason);
        });
        this.socket.onAny((event, payload) => {
            this.dispatch(event, payload);
        });
        return this.socket;
    }
    on(event, handler) {
        if (!this.handlers[event])
            this.handlers[event] = [];
        this.handlers[event].push(handler);
    }
    dispatch(event, payload) {
        if (this.handlers[event])
            this.handlers[event].forEach((h) => h(payload));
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
        return !!this.socket;
    }
}
const wsService = new GlobalWSService();

export { wsService };
