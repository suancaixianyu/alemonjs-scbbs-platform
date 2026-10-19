import { apiClient as request } from "./request";
import { AIProgressStatus, AIProgressStep, Content } from "../types";
import fs from "fs/promises";
import fetch from "node-fetch";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import mime from "mime-types";
import path from "path";
import { createAudioContent, type AudioMetadata } from "./audio";
import { createFileContent, unwrapFileResponse, type FileSource, type FileMetadata } from "./file";

export type ImageUploadSource = string | Buffer | ArrayBuffer | NodeJS.ArrayBufferView;

const getImageContentTypeFromBuffer = (buffer: Buffer): string => {
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  if (buffer.length >= 6) {
    const header = buffer.toString("ascii", 0, 6);
    if (header === "GIF87a" || header === "GIF89a") {
      return "image/gif";
    }
  }

  return "image/png";
};

const getBufferFromArrayBufferView = (
  source: NodeJS.ArrayBufferView,
): Buffer => {
  return Buffer.from(source.buffer, source.byteOffset, source.byteLength);
};

const joinPublicUrl = (publicDomain: string, objectKey: string): string => {
  return `${publicDomain.replace(/\/+$/, "")}/${objectKey.replace(/^\/+/, "")}`;
};

/** 获取用户在线状态 */
export const getOnlineStatus = (uid: number) => {
  return request.get(`/chat/status/${uid}`);
};

/** 发送私聊消息 */
export const sendMessage = (data: { toUserId: number; data: Content[] }) => {
  console.log("[SCBBS sendMessage API] request", data);
  return request.post("/chat/message/send", data);
};

/** 发送群聊消息 POST /chat/group/message/send */
export const sendGroupMessage = (data: {
  groupId: number;
  data: Content[];
}) => {
  console.log("[SCBBS sendGroupMessage API] request", data);
  return request.post("/chat/group/message/send", data);
};

export type AIChatScope = "private" | "group";

export interface SendFileMessageOptions extends FileMetadata {
  scope: AIChatScope;
  targetId: number | string;
  source: FileSource;
  text?: string;
}

export const sendFileMessage = async (options: SendFileMessageOptions) => {
  assertAIChatScope(options.scope);
  const targetId = toRequiredId(options.targetId, "targetId");
  if (!Number.isSafeInteger(targetId)) throw new Error("targetId 必须是有效的正整数");
  const content: Content[] = [];
  if (options.text?.trim()) content.push({ type: "text", data: { text: options.text.trim() } });
  content.push(await createFileContent(options.source, options));
  const response = options.scope === "group"
    ? await sendGroupMessage({ groupId: targetId, data: content })
    : await sendMessage({ toUserId: targetId, data: content });
  unwrapFileResponse(response);
  return response;
};

export interface SendAudioMessageOptions extends AudioMetadata {
  scope: AIChatScope;
  targetId: number | string;
  url: string;
  text?: string;
}

/** 通过现有群聊/私聊消息接口发送音频链接，可附带说明文字。 */
export const sendAudioMessage = async (options: SendAudioMessageOptions) => {
  assertAIChatScope(options.scope);
  const targetId = toRequiredId(options.targetId, "targetId");
  if (!Number.isSafeInteger(targetId)) throw new Error("targetId 必须是有效的正整数");
  const content: Content[] = [];
  if (typeof options.text === "string" && options.text.trim()) {
    content.push({ type: "text", data: { text: options.text.trim() } });
  }
  content.push(createAudioContent(options.url, options));
  return options.scope === "group"
    ? sendGroupMessage({ groupId: targetId, data: content })
    : sendMessage({ toUserId: targetId, data: content });
};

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

const aiProgressCache = new Map<string, Content[]>();

const getAIProgressCacheKey = (
  scope: AIChatScope,
  messageId: number | string,
) => `${scope}:${messageId}`;

const getResponseMessage = (response: any) =>
  response?.data?.data ?? response?.data ?? response;

const assertAIChatScope = (scope: AIChatScope) => {
  if (scope !== "private" && scope !== "group") {
    throw new Error(`不支持的 AI 消息范围: ${String(scope)}`);
  }
};

const toRequiredId = (value: number | string, fieldName: string) => {
  const id = Number(value);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error(`${fieldName} 必须是有效的正整数`);
  }
  return id;
};

const createAIContent = (
  text: string,
  status: AIProgressStatus,
  collapsed: boolean,
  steps: AIProgressStep[],
): Content[] => [
  {
    type: "ai",
    data: {
      text,
      aiProgress: { status, collapsed, steps },
    },
  },
];

const loadAIProgressContent = async (
  scope: AIChatScope,
  messageId: number | string,
): Promise<Content[]> => {
  const cacheKey = getAIProgressCacheKey(scope, messageId);
  const cached = aiProgressCache.get(cacheKey);
  if (cached) return cached;

  const response =
    scope === "group"
      ? await getGroupMessage(messageId)
      : await getMessage(messageId);
  const message = getResponseMessage(response);
  const content = Array.isArray(message?.content) ? message.content : [];
  aiProgressCache.set(cacheKey, content);
  return content;
};

/** 创建一条工作中的 AI 占位消息，并返回后续更新所需的消息 id。 */
export const startAIProgressMessage = async (
  options: StartAIProgressMessageOptions,
): Promise<AIProgressMessageHandle> => {
  assertAIChatScope(options.scope);
  const targetId = toRequiredId(options.targetId, "targetId");
  const steps = options.steps ? [...options.steps] : [];
  if (options.summary) {
    steps.push({ type: "status", summary: options.summary });
  }
  if (options.stepImage && steps.length > 0) {
    const imageUrl = await uploadImageToR2(options.stepImage);
    steps[steps.length - 1] = { ...steps[steps.length - 1], imageUrl };
  }
  const content = createAIContent(options.text ?? "", "working", false, steps);
  const response =
    options.scope === "group"
      ? await sendGroupMessage({ groupId: targetId, data: content })
      : await sendMessage({ toUserId: targetId, data: content });
  const message = getResponseMessage(response);
  const messageId = Number(message?.id);
  if (!Number.isFinite(messageId)) {
    throw new Error("创建 AI 进度消息失败：服务端未返回消息 id");
  }

  const latestContent = Array.isArray(message?.content)
    ? message.content
    : content;
  aiProgressCache.set(
    getAIProgressCacheKey(options.scope, messageId),
    latestContent,
  );

  return {
    scope: options.scope,
    messageId,
    targetId,
    content: latestContent,
    message,
  };
};

/** 更新同一条 AI 消息；终态默认折叠，工作态默认展开。 */
export const updateAIProgressMessage = async (
  options: UpdateAIProgressMessageOptions,
): Promise<AIProgressMessageHandle> => {
  assertAIChatScope(options.scope);
  const requestedMessageId = toRequiredId(options.messageId, "messageId");
  const previousContent = await loadAIProgressContent(
    options.scope,
    requestedMessageId,
  );
  const previousAI = previousContent.find((item) => item.type === "ai");
  const previousProgress = previousAI?.data.aiProgress;
  const status = options.status ?? previousProgress?.status ?? "working";
  const steps = options.steps
    ? [...options.steps]
    : Array.isArray(previousProgress?.steps)
      ? [...previousProgress.steps]
      : [];
  if (options.appendStep) {
    const imageUrl = options.stepImage
      ? await uploadImageToR2(options.stepImage)
      : undefined;
    steps.push({
      ...options.appendStep,
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  const collapsed = options.collapsed ?? (status === "working" ? false : true);
  const nextAI: Content = {
    type: "ai",
    data: {
      text: options.text ?? previousAI?.data.text ?? "",
      aiProgress: { status, collapsed, steps },
    },
  };
  const aiIndex = previousContent.findIndex((item) => item.type === "ai");
  const content = [...previousContent];
  if (aiIndex >= 0) content[aiIndex] = nextAI;
  else content.unshift(nextAI);

  const response =
    options.scope === "group"
      ? await request.post(`/chat/group/message/update/${requestedMessageId}`, {
          data: content,
        })
      : await request.post(`/chat/message/update/${requestedMessageId}`, {
          data: content,
        });
  const message = getResponseMessage(response);
  const messageId = Number(message?.id ?? requestedMessageId);
  const latestContent = Array.isArray(message?.content)
    ? message.content
    : content;
  aiProgressCache.set(
    getAIProgressCacheKey(options.scope, messageId),
    latestContent,
  );

  return {
    scope: options.scope,
    messageId,
    content: latestContent,
    message,
  };
};

/** 获取私聊聊天记录 */
export const getChatMessages = (query: {
  withUserId: number;
  page: number;
  limit: number;
}) => {
  const { withUserId, page, limit } = query;

  return request.get("/chat/message/history", {
    params: { withUserId, page, limit },
  });
};

/** 获取群聊聊天记录 GET /chat/group/message/history */
export const getGroupChatMessages = (query: {
  groupId: number | string;
  page?: number;
  limit?: number;
}) => {
  const { groupId, page = 1, limit = 20 } = query;
  return request.get("/chat/group/message/history", {
    params: { groupId, page, limit },
  });
};

/** 获取私聊消息详情 */
export const getMessage = (messageId: string | number) => {
  return request.get(`/chat/msg/${messageId}`);
};

/** 获取群聊消息详情 GET /chat/group/msg/:id */
export const getGroupMessage = (messageId: string | number) => {
  return request.get(`/chat/group/msg/${messageId}`);
};

/** 标记群聊已读 */
export const markGroupRead = (groupId: number | string) => {
  return request.post(`/chat/group/message/read/${groupId}`);
};

/** 撤回私聊消息 */
export const recallMessage = (messageId: number) => {
  return request.post(`/chat/message/recall/${messageId}`);
};

/** 撤回群聊消息 */
export const recallGroupMessage = (messageId: number) => {
  return request.post(`/chat/group/message/recall/${messageId}`);
};

/**
 * 上传图片到 Cloudflare R2，返回公共访问 URL
 * @param {string} source - 支持三种格式：
 *   1. 本地路径: "/path/to/image.jpg"
 *   2. base64 数据: "data:image/jpeg;base64,xxxx..." 或纯 base64 字符串
 *   3. 远程 URL: "https://example.com/image.png"
 * @param {string} [key] - 可选，自定义文件名（不含路径），默认用时间戳+随机
 * @returns {Promise<string>} 公共 URL
 */
export const uploadImageToR2 = async (
  source: ImageUploadSource,
  key?: string,
): Promise<string> => {
  let buffer: Buffer;
  let contentType = "image/png";
  const R2_CONFIG = {
    accessKeyId:
      process.env.SCBBS_R2_ACCESS_KEY_ID || "f8f0d360d3156a1667c527c5ea4b18d7",
    secretAccessKey:
      process.env.SCBBS_R2_SECRET_ACCESS_KEY ||
      "365f44cf6079054ad99923dd32966d0aba4e4d2d24726cadcd0102a7c2e7bc08",
    bucket: process.env.SCBBS_R2_BUCKET || "images",
    publicDomain:
      process.env.SCBBS_R2_PUBLIC_DOMAIN || "https://r2img.ccxk.top",
    endpoint:
      process.env.SCBBS_R2_ENDPOINT ||
      "https://b24a196dc2ee578845bb555d53812508.r2.cloudflarestorage.com",
  };

  if (
    !R2_CONFIG.accessKeyId ||
    !R2_CONFIG.secretAccessKey ||
    !R2_CONFIG.publicDomain ||
    !R2_CONFIG.endpoint
  ) {
    throw new Error(
      "SCBBS R2 上传配置缺失，请配置 SCBBS_R2_ACCESS_KEY_ID、SCBBS_R2_SECRET_ACCESS_KEY、SCBBS_R2_PUBLIC_DOMAIN、SCBBS_R2_ENDPOINT",
    );
  }

  const s3Client = new S3Client({
    region: "auto", // R2 固定用 auto
    endpoint: R2_CONFIG.endpoint,
    credentials: {
      accessKeyId: R2_CONFIG.accessKeyId,
      secretAccessKey: R2_CONFIG.secretAccessKey,
    },
    maxAttempts: 3, // 自动重试
  });

  // 1. 处理不同来源 → 统一得到 Buffer + contentType
  if (Buffer.isBuffer(source)) {
    buffer = source;
    contentType = getImageContentTypeFromBuffer(buffer);
  } else if (source instanceof ArrayBuffer) {
    buffer = Buffer.from(source);
    contentType = getImageContentTypeFromBuffer(buffer);
  } else if (ArrayBuffer.isView(source)) {
    buffer = getBufferFromArrayBufferView(source);
    contentType = getImageContentTypeFromBuffer(buffer);
  } else if (source.startsWith("http://") || source.startsWith("https://")) {
    console.log("开始下载远程链接");

    // 远程 URL
    const response = await fetch(source);
    console.log("response", response);

    if (!response.ok) {
      console.log("下载远程链接失败", response.status, response.statusText);
      return null;
    }
    console.log("下载远程链接成功", response.status);
    buffer = Buffer.from(await response.arrayBuffer());
    contentType =
      response.headers.get("content-type") ||
      mime.lookup(source) ||
      getImageContentTypeFromBuffer(buffer);
  } else if (source.startsWith("data:")) {
    console.log("开始处理 base64 数据");
    // data URI base64
    const matches = source.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches) throw new Error("无效的 data URI 格式");

    contentType = matches[1];
    buffer = Buffer.from(matches[2], "base64");
  } else if (source.startsWith("base64://")) {
    // AlemonJS addImage(Buffer) may serialize screenshots with this prefix.
    buffer = Buffer.from(source.slice("base64://".length), "base64");
    contentType = getImageContentTypeFromBuffer(buffer);
  } else if (
    source.includes("./") ||
    source.includes(".\\") ||
    path.isAbsolute(source)
  ) {
    console.log("开始处理本地路径");
    // 本地路径
    buffer = await fs.readFile(source);
    contentType = mime.lookup(source) || "image/jpeg";
  } else {
    // 纯 base64（无 data: 前缀）
    buffer = Buffer.from(source, "base64");
    contentType = getImageContentTypeFromBuffer(buffer);
  }

  // 2. 生成对象 key（文件名）
  const objectKey =
    key ||
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${mime.extension(contentType) || "jpg"}`;

  // 3. 上传
  const command = new PutObjectCommand({
    Bucket: R2_CONFIG.bucket,
    Key: objectKey,
    Body: buffer, // 或 Readable.from(buffer) 如果是大文件
    ContentType: contentType,
    // 如果 bucket 已设为 public-read，可加：
    // ACL: "public-read",          // 但 R2 更推荐用 bucket 设置 + 自定义域名
  });

  await s3Client.send(command);

  // 4. 返回公共 URL
  // 推荐方式：用自定义域名或 r2.dev 公共域名（需在 R2 设置允许 public access）
  const publicUrl = joinPublicUrl(R2_CONFIG.publicDomain, objectKey);

  console.log(`上传成功: ${publicUrl}`);
  return publicUrl;
};
