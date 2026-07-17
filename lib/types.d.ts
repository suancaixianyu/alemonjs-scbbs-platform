import type { AxiosError, AxiosResponse } from "axios";
export interface OriginalMessageContent {
    id: number;
    author: {
        id: number;
        nickname: string;
        headImg: string;
        roles?: {
            id: number;
            name?: string;
        }[];
    };
    toUser?: {
        id: number;
        nickname: string;
        headImg: string;
    };
    content: Content[] | string;
    isRecalled: boolean;
    isRead?: boolean;
    createdAt: string;
    [key: string]: any;
}
export interface GroupMessageContent {
    id: number;
    author: {
        id: number;
        nickname: string;
        headImg: string;
        roles?: {
            id: number;
            name?: string;
        }[];
    };
    group: {
        id: number;
        name: string;
        avatar?: string;
        isPublic?: boolean;
    };
    groupId?: number;
    fromUserId?: number;
    content: Content[] | string;
    isRecalled: boolean;
    createdAt?: string;
    [key: string]: any;
}
export interface Content {
    type: "image" | "file" | "audio" | "video" | "text" | "reply" | "scfile" | "at";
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
        id?: number | string;
        qq?: number | string;
        nickname?: string;
        userId?: number | string;
        uid?: number | string;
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
