import { apiClient as request } from "./request";
import { AIProgressStatus, AIProgressStep, Content } from "../types";
import { createAudioContent, type AudioMetadata } from "./audio";
import { uploadImage, createFileContent, unwrapFileResponse, type FileSource, type FileMetadata } from "./file";

export type ImageUploadSource = FileSource;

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

export type SendCardMessageOptions = {
  scope: AIChatScope;
  targetId: number | string;
} & (
  | { kind: "post"; postId: number | string; title?: string; summary?: string;
      authorName?: string; authorId?: number; postType?: number; plateName?: string }
  | { kind: "profile"; userId: number | string; nickname?: string; avatar?: string; signature?: string }
  | { kind: "music"; platform: "netease" | "bilibili"; songId: string; title: string; artist?: string; cover?: string }
);

function cardId(value: unknown, field: string) {
  if (!["string", "number"].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value) <= 0) {
    throw new Error(field + " 必须是正整数");
  }
  return Number(value);
}

function cardContent(card: SendCardMessageOptions): Content {
  const line = (value?: string) => (value ?? "").replace(/[\r\n]+/g, " ").trim();
  switch (card.kind) {
    case "post": {
      const summary = line(card.summary);
      return { type: "post", data: {
        postId: cardId(card.postId, "postId"), title: line(card.title) || "帖子",
        summary: summary.length > 120 ? summary.slice(0, 120) + "…" : summary,
        authorName: line(card.authorName), authorId: card.authorId ?? 0,
        postType: card.postType ?? 1, plateName: line(card.plateName),
      } };
    }
    case "profile":
      return { type: "profile", data: {
        userId: cardId(card.userId, "userId"), nickname: line(card.nickname),
        avatar: line(card.avatar), signature: line(card.signature),
      } };
    case "music": {
      const id = line(card.songId);
      const title = line(card.title);
      const bili = card.platform === "bilibili";
      if (!title || !(bili ? /^BV\w+$/.test(id) : card.platform === "netease" && /^[1-9]\d*$/.test(id))) {
        throw new Error("音乐卡片需要标题和有效的网易云歌曲 ID 或 B 站 BV 号");
      }
      const link = bili ? "https://www.bilibili.com/video/" + id : "https://music.163.com/song?id=" + id;
      // SchubApp 仅在消息只有一个文本段时识别音乐卡片。
      const text = `[音乐] ${title} - ${line(card.artist)}\n${link}`;
      const cover = line(card.cover).replace(/^(http:)?\/\//, "https://");
      return { type: "text", data: { text: /^https:\/\/[\w.-]+\.(hdslb\.com|music\.126\.net)\//i.test(cover)
        ? text + "\n" + cover : text } };
    }
    default: throw new Error("不支持的卡片类型");
  }
}

export async function sendCardMessage(options: SendCardMessageOptions) {
  assertAIChatScope(options.scope);
  const targetId = cardId(options.targetId, "targetId");
  const data = [cardContent(options)];
  const response = options.scope === "group"
    ? await sendGroupMessage({ groupId: targetId, data })
    : await sendMessage({ toUserId: targetId, data });
  if (Number(response.data?.code) !== 200) throw new Error("SCBBS 卡片发送失败");
  return response;
}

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
    const imageUrl = await uploadImage(options.stepImage);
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
      ? await uploadImage(options.stepImage)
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
