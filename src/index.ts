import {
  cbpPlatform,
  createResult,
  DataEnums,
  definePlatform,
  FormatEvent,
  getConfigValue,
  PrivateEventMessageCreate,
  PublicEventMessageCreate,
  ResultCode,
} from "alemonjs";
import { wsService as client } from "./wsService";
import { Content, GroupMessageContent, OriginalMessageContent } from "./types";
import { formatMessageContent } from "./api/format";
import {
  getGroupMessage,
  getMessage,
  sendGroupMessage,
  sendMessage,
  sendAudioMessage,
  sendCardMessage,
  sendFileMessage,
  startAIProgressMessage,
  updateAIProgressMessage,
} from "./api/message";
export { sendCardMessage, startAIProgressMessage, updateAIProgressMessage, sendAudioMessage, sendFileMessage } from "./api/message";
export { getFile, createFileContent } from "./api/file";
export type { FileSource, FileMetadata } from "./api/file";
export type {
  AIProgressMessageHandle,
  StartAIProgressMessageOptions,
  UpdateAIProgressMessageOptions,
  SendAudioMessageOptions,
  SendCardMessageOptions,
  SendFileMessageOptions,
} from "./api/message";
import { botConfig } from "./api/request";
import { getFile, unwrapFileResponse } from "./api/file";

// 平台名称
export const platform = "scbbs";

export class API {
  sendCardMessage = async (options: import("./api/message").SendCardMessageOptions) =>
    (await sendCardMessage(options)).data;
  sendFileMessage = async (options: import("./api/message").SendFileMessageOptions) =>
    (await sendFileMessage(options)).data;
  getFile = getFile;
  /** 群聊/私聊发送音频链接，返回可通过 CBP 传递的响应数据。 */
  sendAudioMessage = async (options: import("./api/message").SendAudioMessageOptions) =>
    (await sendAudioMessage(options)).data;

  /** 获取私聊消息 */
  getMessage = async (messageId: string) => {
    console.log("API getMessage", messageId);
    const res = await getMessage(messageId);
    res.data.data["message"] = res.data.data.content;
    return res.data.data;
  };

  /** 获取群聊消息 */
  getGroupMessage = async (messageId: string) => {
    console.log("API getGroupMessage", messageId);
    const res = await getGroupMessage(messageId);
    const data = res.data.data;
    // 兼容业务层对 content / message 的读取
    if (data && typeof data === "object") {
      data["message"] = data.content;
    }
    return data;
  };

  /** 创建 AI 工作占位消息 */
  startAIProgressMessage = startAIProgressMessage;

  /** 追加进度或写入 AI 最终状态 */
  updateAIProgressMessage = updateAIProgressMessage;
}

const apiInstance = new API();

// 配置参数
export type Options = {
  account: string;
  password: string;
  host: string;
  serverUrl: string;
  uploadUrl: string;
  uid: number;
  master_id?: string[];
};

// 得到平台配置
const getBotConfig = (): Options => {
  const value = getConfigValue() || {};
  return value[platform] || {};
};

const isContentArray = (content: unknown): content is Content[] =>
  Array.isArray(content);

/** 从 content 段提取纯文本 */
const extractMessageText = (
  content: Content[] | string | undefined,
): string => {
  if (!content) return "";
  if (typeof content === "string") return content.trim();
  return content
    .filter((item) => item.type === "text")
    .map((item) => item.data?.text || "")
    .join("")
    .trim();
};

/** 从 content 段提取 replyId */
const extractReplyId = (
  content: Content[] | string | undefined,
): string | undefined => {
  if (!isContentArray(content)) return undefined;
  const replyId = content.find((item) => item.type === "reply")?.data?.replyId;
  return replyId != null ? String(replyId) : undefined;
};

type MediaItem = {
  Type: "image" | "audio" | "video" | "file" | "sticker" | "animation";
  Url?: string;
  FileId?: string;
  FileName?: string;
  FileSize?: number;
  MimeType?: string;
};

/** 从 content 段提取媒体 */
export const extractMessageMedia = (
  content: Content[] | string | undefined,
): MediaItem[] => {
  if (!isContentArray(content)) return [];

  const media: MediaItem[] = [];
  for (const item of content) {
    if (item.type === "image") {
      media.push({
        Type: "image",
        Url: item.data?.url,
        FileName: item.data?.name,
        FileSize: item.data?.size,
        MimeType: item.data?.mimeType || item.data?.mime_type,
      });
    } else if (item.type === "audio") {
      media.push({
        Type: "audio",
        Url: item.data?.url,
        FileName: item.data?.name,
        FileSize: item.data?.size,
      });
    } else if (item.type === "video") {
      media.push({
        Type: "video",
        Url: item.data?.url,
        FileName: item.data?.name,
        FileSize: item.data?.size,
      });
    } else if (item.type === "file" || item.type === "scfile") {
      media.push({
        Type: "file",
        Url: item.data?.url,
        FileId:
          (item.data?.fileId ?? item.data?.file_id) != null ? String(item.data.fileId ?? item.data.file_id) : undefined,
        FileName: item.data?.name || item.data?.filename || item.data?.file_name,
        FileSize: item.data?.size ?? item.data?.file_size,
        MimeType: item.data?.mimeType || item.data?.mime_type,
      });
    }
  }
  return media;
};

/** 从 at 段提取被 @ 的目标用户 id（后端主字段为 qq，兼容 id / userId） */
const extractAtTargetId = (data: Content["data"] | undefined): string => {
  if (!data) return "";
  const raw = data.qq ?? data.id ?? data.userId ?? data.uid ?? "";
  return raw != null && raw !== "" ? String(raw).trim() : "";
};

/** 从 at 段提取展示名（兼容 name / nickname） */
const extractAtTargetName = (data: Content["data"] | undefined): string => {
  if (!data) return "";
  const raw = data.name ?? data.nickname ?? "";
  return raw != null && raw !== "" ? String(raw).trim() : "";
};

/**
 * 判断 content 段是否 @ 了机器人自己。
 * 接收格式示例：
 * { type: "at", data: { qq: "用户ID", name: "临时机器人" } }
 */
const detectAtBot = (
  content: Content[] | string | undefined,
  botIds: string | string[],
  botNicknames?: string | string[],
): boolean => {
  const ids = (Array.isArray(botIds) ? botIds : [botIds])
    .map((id) => String(id ?? "").trim())
    .filter(Boolean);
  const nicknames = (
    Array.isArray(botNicknames) ? botNicknames : [botNicknames]
  )
    .map((n) => String(n ?? "").trim())
    .filter(Boolean);

  if (!isContentArray(content)) {
    if (typeof content === "string" && nicknames.length) {
      return nicknames.some((n) => content.includes(`@${n}`));
    }
    return false;
  }

  for (const item of content) {
    if (item.type === "at") {
      const targetId = extractAtTargetId(item.data);
      if (targetId && ids.includes(targetId)) return true;

      // 部分消息只有 name 没有 qq，用昵称兜底
      const targetName = extractAtTargetName(item.data);
      if (targetName && nicknames.some((n) => n === targetName)) return true;
    }
    if (item.type === "text" && nicknames.length) {
      const text = item.data?.text || "";
      if (nicknames.some((n) => text.includes(`@${n}`))) return true;
    }
  }
  return false;
};

const normalizeContentSegments = (
  content: Content[] | string | undefined,
): Content[] => {
  if (isContentArray(content)) return content;
  if (typeof content === "string" && content) {
    return [{ type: "text", data: { text: content } }];
  }
  return [];
};

/** 从 payload 取消息段：优先 content，兼容 data 字段 */
const pickContentFromPayload = (payload: {
  content?: Content[] | string;
  data?: Content[] | string;
}): Content[] | string | undefined => {
  if (isContentArray(payload.content) || typeof payload.content === "string") {
    return payload.content;
  }
  if (isContentArray(payload.data) || typeof payload.data === "string") {
    return payload.data;
  }
  return payload.content ?? payload.data;
};

// 入口函数
const main = () => {
  // 平台配置
  const config = getBotConfig();
  const value = getConfigValue() || {};
  const configuredMasters = config.master_id || value.master_id || [];
  const master_id: string[] = Array.isArray(configuredMasters) ? configuredMasters.map(String) : [];
  // 配置 uid；登录后若不一致会以登录 uid 为准
  const configBotId = String(config.uid || "");

  const resolveBotId = () => client.getAuthenticatedUserId() || configBotId;
  const resolveBotNickname = () => client.getAuthenticatedNickname() || "";
  const resolveBotIds = () => {
    const ids = [resolveBotId(), configBotId].filter(Boolean);
    return [...new Set(ids)];
  };

  console.log("[SCBBS] master_id", master_id, "configBotId", configBotId);
  console.log("[SCBBS] config", {
    host: config.host,
    serverUrl: config.serverUrl,
    account: config.account,
    uid: config.uid,
  });

  botConfig.serverUrl = config.serverUrl;
  botConfig.uploadUrl = config.uploadUrl;

  console.log("[SCBBS cbp env]", {
    ALEMON_DIRECT_SOCK: process.env.__ALEMON_DIRECT_SOCK || "",
    ALEMON_IPC: process.env.__ALEMON_IPC || "",
    hasProcessSend: typeof process.send === "function",
    port: process.env.port || "",
    cwd: process.cwd(),
  });

  const url = `ws://127.0.0.1:${process.env?.port || 17117}`;
  const cbp = cbpPlatform(url);

  // 先注册业务事件，再 init 连接，避免重连补发时丢消息
  const handlePrivateMessage = async (payload: OriginalMessageContent) => {
    if (!payload || payload.isRecalled) return;

    const content = normalizeContentSegments(pickContentFromPayload(payload));
    // 规范化到 value，供业务层统一读取 content
    const normalizedPayload = { ...payload, content };

    const userId = String(payload.author?.id ?? "");
    if (!userId) return;

    const botId = resolveBotId();
    const eventBotId = String(payload.toUser?.id || botId);
    const replyId = extractReplyId(content);
    const messageText = extractMessageText(content);
    const messageMedia = extractMessageMedia(content);
    const isAtMe = detectAtBot(
      content,
      [eventBotId, botId, configBotId].filter(Boolean),
      [payload.toUser?.nickname, resolveBotNickname()].filter(
        Boolean,
      ) as string[],
    );

    const e = FormatEvent.create("private.message.create")
      .addPlatform({
        Platform: platform,
        value: normalizedPayload,
        BotId: eventBotId,
        IsPrivate: true,
        IsAtMe: isAtMe,
      })
      .addUser({
        UserId: userId,
        UserName: payload.author.nickname,
        UserKey: userId,
        UserAvatar: payload.author.headImg,
        IsMaster: master_id.includes(userId),
        IsBot: userId === eventBotId,
      })
      .addMessage({
        MessageId: String(payload.id),
        ReplyId: replyId,
      })
      .addText({
        MessageText: messageText,
      })
      .addMedia({
        MessageMedia: messageMedia,
      })
      .addOpen({
        OpenId: userId,
      })
      .add({
        tag: "private.message.create",
        replyId,
      }).value as PrivateEventMessageCreate;

    Object.assign(e, {
      IsPrivate: true,
      IsAtMe: isAtMe,
      SpaceId: userId,
    });

    console.log("[SCBBS private.message.create]", {
      MessageId: e.MessageId,
      UserId: e.UserId,
      MessageText: e.MessageText,
    });

    cbp.send(e);
  };

  // ---------- 群聊消息收（后端 push: groupChatMessage） ----------
  const handleGroupMessage = async (payload: GroupMessageContent) => {
    if (!payload || payload.isRecalled) return;

    const content = normalizeContentSegments(pickContentFromPayload(payload));
    const groupId = String(payload.group?.id ?? payload.groupId ?? "");
    const userId = String(payload.author?.id ?? payload.fromUserId ?? "");
    if (!groupId || !userId) {
      console.warn("[SCBBS groupChatMessage] missing groupId/userId", payload);
      return;
    }

    const botId = resolveBotId();
    const botIds = resolveBotIds();
    const botNickname = resolveBotNickname();

    // 忽略机器人自己发出的消息（后端通常已 exclude 发送方，双保险）
    if (botIds.includes(userId)) return;

    const normalizedPayload = { ...payload, content };
    const replyId = extractReplyId(content);
    const messageText = extractMessageText(content);
    const messageMedia = extractMessageMedia(content);
    // at 段: { type: "at", data: { qq: "用户ID", name: "昵称" } }
    const isAtMe = detectAtBot(content, botIds, botNickname);

    const e = FormatEvent.create("message.create")
      .addPlatform({
        Platform: platform,
        value: normalizedPayload,
        BotId: botId,
        IsPrivate: false,
        IsAtMe: isAtMe,
      })
      .addGuild({
        GuildId: groupId,
        SpaceId: groupId,
      })
      .addChannel({
        ChannelId: groupId,
      })
      .addUser({
        UserId: userId,
        UserName: payload.author?.nickname,
        UserKey: userId,
        UserAvatar: payload.author?.headImg,
        IsMaster: master_id.includes(userId),
        IsBot: false,
      })
      .addMessage({
        MessageId: String(payload.id),
        ReplyId: replyId,
      })
      .addText({
        MessageText: messageText,
      })
      .addMedia({
        MessageMedia: messageMedia,
      })
      .addOpen({
        OpenId: userId,
      })
      .add({
        tag: "message.create",
        replyId,
        // 透传群信息，方便业务层展示
        GroupName: payload.group?.name,
      }).value as PublicEventMessageCreate;

    Object.assign(e, {
      IsPrivate: false,
      IsAtMe: isAtMe,
      SpaceId: groupId,
    });

    console.log("[SCBBS message.create]", {
      MessageId: e.MessageId,
      ChannelId: e.ChannelId,
      UserId: e.UserId,
      MessageText: e.MessageText,
      IsAtMe: isAtMe,
      atTargets: isContentArray(content)
        ? content
            .filter((item) => item.type === "at")
            .map((item) => ({
              qq: extractAtTargetId(item.data),
              name: extractAtTargetName(item.data),
            }))
        : [],
    });

    cbp.send(e);
  };

  // 仅处理实时消息；登录/重连后的历史与离线补发一律忽略
  client.on("chatMessage", handlePrivateMessage);
  client.on("groupChatMessage", handleGroupMessage);
  // chatHistoryMessage / groupChatHistoryMessage 故意不订阅

  void client
    .init(config.account, config.password, configBotId, config.host)
    .then(() => {
      console.log(
        "[SCBBS] platform ready, ws connected =",
        client.isConnected(),
      );
    })
    .catch((error) => {
      console.error("SCBBS WS 初始化失败:", error);
    });

  // ---------- 消息发送 ----------
  const sendPrivate = async (
    toUserId: string | number,
    format: DataEnums[],
  ) => {
    const msg = await formatMessageContent(format);
    const payload = {
      toUserId: Number(toUserId),
      data: msg.filter(
        (item): item is Exclude<typeof item, null> => item !== null,
      ),
    };
    console.log("[SCBBS sendPrivate]", payload);
    const response = await sendMessage(payload);
    unwrapFileResponse(response);
    return response;
  };

  const sendGroup = async (groupId: string | number, format: DataEnums[]) => {
    const msg = await formatMessageContent(format);
    const payload = {
      groupId: Number(groupId),
      data: msg.filter(
        (item): item is Exclude<typeof item, null> => item !== null,
      ),
    };
    console.log("[SCBBS sendGroup]", payload);
    const response = await sendGroupMessage(payload);
    unwrapFileResponse(response);
    return response;
  };

  /** Axios 响应用于 CBP 回传时去掉环形引用（req/res） */
  const toActionData = (res: any) => res?.data ?? res;

  const onactions = async (data: any, consume: any) => {
    switch (data.action) {
      case "file.send.user":
      case "file.send.channel": {
        try {
          const group = data.action === "file.send.channel";
          const response = await sendFileMessage({
            scope: group ? "group" : "private",
            targetId: group ? data.payload.ChannelId : data.payload.UserId,
            source: data.payload.params.file, name: data.payload.params.name,
          });
          return consume([createResult(ResultCode.Ok, data.action, toActionData(response))]);
        } catch (error) {
          return consume([createResult(ResultCode.Fail, data.action, error instanceof Error ? error.message : String(error))]);
        }
      }
      case "message.send": {
        const event = data.payload.event;
        const format = data.payload.params.format as DataEnums[];
        const eventName = event?.name as string;

        try {
          let res: any;

          if (
            eventName === "message.create" ||
            (!eventName?.startsWith("private.") &&
              (event?.ChannelId || event?.GuildId || event?.SpaceId))
          ) {
            // 群聊：ChannelId / GuildId / SpaceId 均为群 id
            const groupId = event.ChannelId || event.GuildId || event.SpaceId;
            res = await sendGroup(groupId, format);
          } else {
            // 私聊：发给 UserId
            const toUserId = event.UserId || event.OpenId;
            res = await sendPrivate(toUserId, format);
          }

          return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
        } catch (err) {
          console.error("[SCBBS message.send] failed", err);
          return consume([
            createResult(
              ResultCode.Fail,
              data.action,
              err instanceof Error ? err.message : err,
            ),
          ]);
        }
      }
      // 与 @alemonjs/onebot 对齐：MessageDirect.sendToUser / sendToChannel
      case "message.send.user": {
        try {
          const UserId = data.payload.UserId;
          const format = data.payload.params.format as DataEnums[];
          const res = await sendPrivate(UserId, format);
          return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
        } catch (err) {
          console.error("[SCBBS message.send.user] failed", err);
          return consume([
            createResult(
              ResultCode.Fail,
              data.action,
              err instanceof Error ? err.message : err,
            ),
          ]);
        }
      }
      case "message.send.channel": {
        try {
          const ChannelId = data.payload.ChannelId;
          const format = data.payload.params.format as DataEnums[];
          const res = await sendGroup(ChannelId, format);
          return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
        } catch (err) {
          console.error("[SCBBS message.send.channel] failed", err);
          return consume([
            createResult(
              ResultCode.Fail,
              data.action,
              err instanceof Error ? err.message : err,
            ),
          ]);
        }
      }
    }
  };

  cbp.onactions((data, consume) => void onactions(data, consume));

  // ---------- 主动 API（与 onebot 对齐的 active.send） ----------
  const onapis = async (data: any, consume: any) => {
    const key = data.payload?.key as string;
    const params = data.payload?.params ?? [];

    // 支持 active.send.channel / active.send.user 路径
    if (key === "active.send.channel" || key === "channel") {
      try {
        const [channelId, format] = params;
        const res = await sendGroup(channelId, format as DataEnums[]);
        return consume([createResult(ResultCode.Ok, "请求完成", toActionData(res))]);
      } catch (err) {
        return consume([createResult(ResultCode.Fail, "请求失败", err)]);
      }
    }

    if (key === "active.send.user" || key === "user") {
      try {
        const [userId, format] = params;
        const res = await sendPrivate(userId, format as DataEnums[]);
        return consume([createResult(ResultCode.Ok, "请求完成", toActionData(res))]);
      } catch (err) {
        return consume([createResult(ResultCode.Fail, "请求失败", err)]);
      }
    }

    // 兼容旧逻辑：直接挂在 socket 客户端上的方法
    if ((client as any)[key] && typeof (client as any)[key] === "function") {
      const res = await (client as any)[key](...params);
      return consume([createResult(ResultCode.Ok, "请求完成", res)]);
    }

    // API 实例方法
    if (
      apiInstance[key as keyof API] &&
      typeof apiInstance[key as keyof API] === "function"
    ) {
      try {
        const res = await (
          apiInstance[key as keyof API] as (...args: any[]) => any
        )(...params);
        return consume([createResult(ResultCode.Ok, "请求完成", res)]);
      } catch (err) {
        return consume([
          createResult(ResultCode.Fail, "请求失败", err instanceof Error ? err.message : err),
        ]);
      }
    }

    return consume([
      createResult(ResultCode.Fail, "未知请求，请尝试升级版本", null),
    ]);
  };

  cbp.onapis((data, consume) => void onapis(data, consume));
};

export default definePlatform({ main });
