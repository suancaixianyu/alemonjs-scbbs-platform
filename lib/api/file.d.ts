import type { Content } from "../types";
export declare const MAX_FILE_SIZE: number;
export type FileSource = string | Buffer | ArrayBuffer | NodeJS.ArrayBufferView;
export interface FileMetadata {
    name?: string;
    filename?: string;
    size?: number;
    mimeType?: string;
}
export declare const unwrapFileResponse: (response: any) => any;
export declare const getFile: (fileId: string | number) => Promise<{
    url: string;
    file_id: string;
    file_name: any;
    file_size: any;
    mime_type: any;
}>;
export declare const createFileContent: (source: FileSource, metadata?: FileMetadata) => Promise<Content>;
export declare const uploadImage: (source: FileSource) => Promise<string>;
