import { Content } from "../types";
type ImageUploadSource = string | Buffer | ArrayBuffer | NodeJS.ArrayBufferView;
export declare const getOnlineStatus: (uid: number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const sendMessage: (data: {
    toUserId: number;
    data: Content[];
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const sendGroupMessage: (data: {
    groupId: number;
    data: Content[];
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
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
export declare const uploadImageToR2: (source: ImageUploadSource, key?: string) => Promise<string>;
export {};
