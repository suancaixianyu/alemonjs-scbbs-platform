import { Socket } from 'socket.io-client';
type EventHandler = (payload: any) => void;
declare class GlobalWSService {
    socket: Socket | null;
    private handlers;
    init(account: string, password: string, userId: string, host: string): Promise<Socket>;
    on(event: string, handler: EventHandler): void;
    private dispatch;
    emit(event: string, payload: any): void;
    off(event: string, handler: EventHandler): void;
    isConnected(): boolean;
}
export declare const wsService: GlobalWSService;
export {};
