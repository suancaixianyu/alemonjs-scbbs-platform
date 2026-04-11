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
    replyId?: number; // 仅回复类型需要
    url?: string; // 仅图片、音频、视频类型需要
    fileId?: number; // 仅scfile类型需要, 社区资源文件ID
    name?: string; // 仅图片、文件、音频、视频类型需要
    size?: number; // 仅文件、音频、视频类型需要
    text?: string; // 仅文件类型需要
    duration?: number; // 仅音频和视频类型需要
    width?: number; // 仅图片和视频类型需要
    height?: number; // 仅图片和视频类型需要
    [key: string]: any;
  };
}

export interface Api extends AxiosResponse {
  data: {
    code: number; // 接口返回的状态码
    data: any; // 如果有其他返回数据
    msg: string; // 接口返回的消息
  };
}

export interface ErrorResponse extends AxiosError {
  /** 服务器响应错误提示 */
  msg: string;
  status?: number;
  duplicates?: any[]; // 用于存储重复数据的数组
}
