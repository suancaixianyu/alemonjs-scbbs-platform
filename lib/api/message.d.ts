import { AIProgressStatus, AIProgressStep, Content } from "../types";
import { type AudioMetadata } from "./audio";
import { type FileSource, type FileMetadata } from "./file";
export type ImageUploadSource = FileSource;
export declare const getOnlineStatus: (uid: number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const sendMessage: (data: {
    toUserId: number;
    data: Content[];
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const sendGroupMessage: (data: {
    groupId: number;
    data: Content[];
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export type AIChatScope = "private" | "group";
export type SendCardMessageOptions = {
    scope: AIChatScope;
    targetId: number | string;
} & ({
    kind: "post";
    postId: number | string;
    title?: string;
    summary?: string;
    authorName?: string;
    authorId?: number;
    postType?: number;
    plateName?: string;
} | {
    kind: "profile";
    userId: number | string;
    nickname?: string;
    avatar?: string;
    signature?: string;
} | {
    kind: "music";
    platform: "netease" | "bilibili";
    songId: string;
    title: string;
    artist?: string;
    cover?: string;
});
export declare function sendCardMessage(options: SendCardMessageOptions): Promise<import("axios").AxiosResponse<any, any, {}>>;
export interface SendFileMessageOptions extends FileMetadata {
    scope: AIChatScope;
    targetId: number | string;
    source: FileSource;
    text?: string;
}
export declare const sendFileMessage: (options: SendFileMessageOptions) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export interface SendAudioMessageOptions extends AudioMetadata {
    scope: AIChatScope;
    targetId: number | string;
    url: string;
    text?: string;
}
export declare const sendAudioMessage: (options: SendAudioMessageOptions) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export interface StartAIProgressMessageOptions {
    scope: AIChatScope;
    targetId: number | string;
    text?: string;
    summary?: string;
    steps?: AIProgressStep[];
    stepImage?: ImageUploadSource;
}
export interface UpdateAIProgressMessageOptions {
    scope: AIChatScope;
    messageId: number | string;
    text?: string;
    status?: AIProgressStatus;
    collapsed?: boolean;
    steps?: AIProgressStep[];
    appendStep?: AIProgressStep;
    stepImage?: ImageUploadSource;
}
export interface AIProgressMessageHandle {
    scope: AIChatScope;
    messageId: number;
    targetId?: number;
    content: Content[];
    message: any;
}
export declare const startAIProgressMessage: (options: StartAIProgressMessageOptions) => Promise<AIProgressMessageHandle>;
export declare const updateAIProgressMessage: (options: UpdateAIProgressMessageOptions) => Promise<AIProgressMessageHandle>;
export declare const getChatMessages: (query: {
    withUserId: number;
    page: number;
    limit: number;
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const getGroupChatMessages: (query: {
    groupId: number | string;
    page?: number;
    limit?: number;
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const getMessage: (messageId: string | number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const getGroupMessage: (messageId: string | number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const markGroupRead: (groupId: number | string) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const recallMessage: (messageId: number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const recallGroupMessage: (messageId: number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
