export { startAIProgressMessage, updateAIProgressMessage, sendAudioMessage } from "./api/message";
export type { AIProgressMessageHandle, StartAIProgressMessageOptions, UpdateAIProgressMessageOptions, SendAudioMessageOptions, } from "./api/message";
export declare const platform = "scbbs";
export declare class API {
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
declare const _default: () => any;
export default _default;
