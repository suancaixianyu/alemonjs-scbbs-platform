import type { AxiosError, AxiosResponse } from "axios";
export interface OriginalMessageContent {
    id: number;
    author: {
        id: number;
        nickname: string;
        headImg: string;
    };
    content: Content[];
    isRecalled: boolean;
    isRead: boolean;
    createdAt: string;
    [key: string]: any;
}
export interface Content {
    type: "image" | "file" | "audio" | "video" | "text" | "reply" | "scfile";
    data: {
        replyId?: number;
        url?: string;
        fileId?: number;
        name?: string;
        size?: number;
        text?: string;
        duration?: number;
        width?: number;
        height?: number;
        [key: string]: any;
    };
}
export interface Api extends AxiosResponse {
    data: {
        code: number;
        data: any;
        msg: string;
    };
}
export interface ErrorResponse extends AxiosError {
    msg: string;
    status?: number;
    duplicates?: any[];
}
