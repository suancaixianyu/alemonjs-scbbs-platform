import type { Content } from "../types";
export interface AudioMetadata {
    name?: string;
    duration?: number;
}
export declare const createAudioContent: (source: string, metadata?: AudioMetadata) => Content;
