export { startAIProgressMessage, updateAIProgressMessage } from "./api/message";
export type { AIProgressMessageHandle, StartAIProgressMessageOptions, UpdateAIProgressMessageOptions, } from "./api/message";
export declare const platform = "scbbs";
export declare class API {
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
