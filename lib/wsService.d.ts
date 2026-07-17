import { Socket } from "socket.io-client";
type EventHandler = (payload: any) => void;
declare class GlobalWSService {
    socket: Socket | null;
    private handlers;
    private connecting;
    private authenticatedUserId;
    private authenticatedNickname;
    private lastAuth;
    init(account: string, password: string, userId: string, host: string): Promise<Socket>;
    private doInit;
    private waitConnected;
    private logOnlineStatus;
    on(event: string, handler: EventHandler): void;
    private dispatch;
    emit(event: string, payload: any): void;
    off(event: string, handler: EventHandler): void;
    isConnected(): boolean;
    getAuthenticatedUserId(): string;
    getAuthenticatedNickname(): string;
    reauth(): Promise<Socket<import("@socket.io/component-emitter").DefaultEventsMap, import("@socket.io/component-emitter").DefaultEventsMap>>;
}
export declare const wsService: GlobalWSService;
export {};
