import { io } from 'socket.io-client';
import { botConfig } from './api/request.js';
import { login } from './api/user.js';

class GlobalWSService {
    socket = null;
    handlers = {};
    async init(account, password, userId, host) {
        if (!botConfig.token) {
            const res = await login({ account, password });
            const token = res.data?.data?.token;
            if (!token) {
                throw new Error('SCBBS 登录失败：响应中没有 token');
            }
            botConfig.token = token;
        }
        if (this.socket) {
            this.socket.auth = { userId, token: botConfig.token };
            if (!this.socket.connected) {
                this.socket.connect();
            }
            return this.socket;
        }
        this.socket = io(host, {
            auth: { userId, token: botConfig.token },
            transports: ['websocket'],
        });
        this.socket.on('connect', () => {
            console.log('✅ WS connected:', this.socket?.id);
        });
        this.socket.on('disconnect', (reason) => {
            console.log('❌ WS disconnected:', reason);
        });
        this.socket.on('connect_error', (error) => {
            console.error('❌ WS connect_error:', {
                message: error.message,
                name: error.name,
                data: error.data,
            });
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
        return !!this.socket?.connected;
    }
}
const wsService = new GlobalWSService();

export { wsService };
