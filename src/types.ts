import type { AxiosError, AxiosResponse } from "axios";

/** 私聊消息（WS: chatMessage） */
export interface OriginalMessageContent {
  id: number;
  author: {
    id: number;
    nickname: string;
    headImg: string;
    roles?: { id: number; name?: string }[];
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

/** 群聊消息（WS: groupChatMessage） */
export interface GroupMessageContent {
  id: number;
  author: {
    id: number;
    nickname: string;
    headImg: string;
    roles?: { id: number; name?: string }[];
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
  type:
    | "image"
    | "file"
    | "audio"
    | "video"
    | "text"
    | "post"
    | "profile"
    | "reply"
    | "scfile"
    | "at"
    | "ai";
  data: {
    replyId?: number; // 仅回复类型需要
    url?: string; // 图片、文件、音频、视频的下载链接
    fileId?: number; // 社区资源文件 ID，file/scfile 均可携带
    mimeType?: string;
    name?: string; // 图片/文件名；at 段为被 @ 用户昵称
    size?: number; // 仅文件、音频、视频类型需要
    text?: string; // 文本 / 部分文件描述
    duration?: number; // 仅音频和视频类型需要
    width?: number; // 仅图片和视频类型需要
    height?: number; // 仅图片和视频类型需要
    id?: number | string; // at 用户 id
    qq?: number | string; // at 用户 id（后端主字段，cq 风格）
    nickname?: string; // at 昵称兼容字段
    userId?: number | string; // at 用户 id 兼容字段
    uid?: number | string; // at 用户 id 兼容字段
    aiProgress?: AIProgress;
    [key: string]: any;
  };
}

export type AIProgressStatus =
  "working" | "completed" | "failed" | "interrupted";

export type AIProgressStepType =
  "status" | "tool" | "command" | "result" | "thought_summary";

export interface AIProgressStep {
  type: AIProgressStepType;
  summary: string;
  command?: string;
  status?: AIProgressStatus;
  imageUrl?: string;
}

export interface AIProgress {
  status: AIProgressStatus;
  collapsed: boolean;
  steps: AIProgressStep[];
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
