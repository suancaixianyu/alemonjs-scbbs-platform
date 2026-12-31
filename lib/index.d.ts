import { Content } from "./types";
export { sendCardMessage, startAIProgressMessage, updateAIProgressMessage, sendAudioMessage, sendFileMessage } from "./api/message";
export { getFile, createFileContent } from "./api/file";
export type { FileSource, FileMetadata } from "./api/file";
export type { AIProgressMessageHandle, StartAIProgressMessageOptions, UpdateAIProgressMessageOptions, SendAudioMessageOptions, SendCardMessageOptions, SendFileMessageOptions, } from "./api/message";
export declare const platform = "scbbs";
export declare class API {
    sendCardMessage: (options: import("./api/message").SendCardMessageOptions) => Promise<any>;
    sendFileMessage: (options: import("./api/message").SendFileMessageOptions) => Promise<any>;
    getFile: (fileId: string | number) => Promise<{
        url: string;
        file_id: string;
        file_name: any;
        file_size: any;
        mime_type: any;
    }>;
    sendAudioMessage: (options: import("./api/message").SendAudioMessageOptions) => Promise<any>;
    getMessage: (messageId: string) => Promise<any>;
    getGroupMessage: (messageId: string) => Promise<any>;
    startAIProgressMessage: (options: import(".").StartAIProgressMessageOptions) => Promise<import(".").AIProgressMessageHandle>;
    updateAIProgressMessage: (options: import(".").UpdateAIProgressMessageOptions) => Promise<import(".").AIProgressMessageHandle>;
}
export type Options = {
    account: string;
    password: string;
    host: string;
    serverUrl: string;
    uploadUrl: string;
    uid: number;
    master_id?: string[];
};
type MediaItem = {
    Type: "image" | "audio" | "video" | "file" | "sticker" | "animation";
    Url?: string;
    FileId?: string;
    FileName?: string;
    FileSize?: number;
    MimeType?: string;
};
export declare const extractMessageMedia: (content: Content[] | string | undefined) => MediaItem[];
declare const _default: () => any;
export default _default;
