import { definePlatform, getConfigValue, cbpPlatform, FormatEvent, createResult, ResultCode } from 'alemonjs';
import { wsService } from './wsService.js';
import { formatMessageContent } from './api/format.js';
import { sendFileMessage, sendGroupMessage, sendMessage, sendCardMessage, sendAudioMessage, getMessage, getGroupMessage, startAIProgressMessage, updateAIProgressMessage } from './api/message.js';
import { unwrapFileResponse, getFile } from './api/file.js';
export { createFileContent } from './api/file.js';
import { botConfig } from './api/request.js';

const platform = "scbbs";
class API {
    sendCardMessage = async (options) => (await sendCardMessage(options)).data;
    sendFileMessage = async (options) => (await sendFileMessage(options)).data;
    getFile = getFile;
    sendAudioMessage = async (options) => (await sendAudioMessage(options)).data;
    getMessage = async (messageId) => {
        console.log("API getMessage", messageId);
        const res = await getMessage(messageId);
        res.data.data["message"] = res.data.data.content;
        return res.data.data;
    };
    getGroupMessage = async (messageId) => {
        console.log("API getGroupMessage", messageId);
        const res = await getGroupMessage(messageId);
        const data = res.data.data;
        if (data && typeof data === "object") {
            data["message"] = data.content;
        }
        return data;
    };
    startAIProgressMessage = startAIProgressMessage;
    updateAIProgressMessage = updateAIProgressMessage;
}
const apiInstance = new API();
const getBotConfig = () => {
    const value = getConfigValue() || {};
    return value[platform] || {};
};
const isContentArray = (content) => Array.isArray(content);
const extractMessageText = (content) => {
    if (!content)
        return "";
    if (typeof content === "string")
        return content.trim();
    return content
        .filter((item) => item.type === "text")
        .map((item) => item.data?.text || "")
        .join("")
        .trim();
};
const extractReplyId = (content) => {
    if (!isContentArray(content))
        return undefined;
    const replyId = content.find((item) => item.type === "reply")?.data?.replyId;
    return replyId != null ? String(replyId) : undefined;
};
const extractMessageMedia = (content) => {
    if (!isContentArray(content))
        return [];
    const media = [];
    for (const item of content) {
        if (item.type === "image") {
            media.push({
                Type: "image",
                Url: item.data?.url,
                FileName: item.data?.name,
                FileSize: item.data?.size,
                MimeType: item.data?.mimeType || item.data?.mime_type,
            });
        }
        else if (item.type === "audio") {
            media.push({
                Type: "audio",
                Url: item.data?.url,
                FileName: item.data?.name,
                FileSize: item.data?.size,
            });
        }
        else if (item.type === "video") {
            media.push({
                Type: "video",
                Url: item.data?.url,
                FileName: item.data?.name,
                FileSize: item.data?.size,
            });
        }
        else if (item.type === "file" || item.type === "scfile") {
            media.push({
                Type: "file",
                Url: item.data?.url,
                FileId: (item.data?.fileId ?? item.data?.file_id) != null ? String(item.data.fileId ?? item.data.file_id) : undefined,
                FileName: item.data?.name || item.data?.filename || item.data?.file_name,
                FileSize: item.data?.size ?? item.data?.file_size,
                MimeType: item.data?.mimeType || item.data?.mime_type,
            });
        }
    }
    return media;
};
const extractAtTargetId = (data) => {
    if (!data)
        return "";
    const raw = data.qq ?? data.id ?? data.userId ?? data.uid ?? "";
    return raw != null && raw !== "" ? String(raw).trim() : "";
};
const extractAtTargetName = (data) => {
    if (!data)
        return "";
    const raw = data.name ?? data.nickname ?? "";
    return raw != null && raw !== "" ? String(raw).trim() : "";
};
const detectAtBot = (content, botIds, botNicknames) => {
    const ids = (Array.isArray(botIds) ? botIds : [botIds])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean);
    const nicknames = (Array.isArray(botNicknames) ? botNicknames : [botNicknames])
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
            if (targetId && ids.includes(targetId))
                return true;
            const targetName = extractAtTargetName(item.data);
            if (targetName && nicknames.some((n) => n === targetName))
                return true;
        }
        if (item.type === "text" && nicknames.length) {
            const text = item.data?.text || "";
            if (nicknames.some((n) => text.includes(`@${n}`)))
                return true;
        }
    }
    return false;
};
const normalizeContentSegments = (content) => {
    if (isContentArray(content))
        return content;
    if (typeof content === "string" && content) {
        return [{ type: "text", data: { text: content } }];
    }
    return [];
};
const pickContentFromPayload = (payload) => {
    if (isContentArray(payload.content) || typeof payload.content === "string") {
        return payload.content;
    }
    if (isContentArray(payload.data) || typeof payload.data === "string") {
        return payload.data;
    }
    return payload.content ?? payload.data;
};
const main = () => {
    const config = getBotConfig();
    const value = getConfigValue() || {};
    const configuredMasters = config.master_id || value.master_id || [];
    const master_id = Array.isArray(configuredMasters) ? configuredMasters.map(String) : [];
    const configBotId = String(config.uid || "");
    const resolveBotId = () => wsService.getAuthenticatedUserId() || configBotId;
    const resolveBotNickname = () => wsService.getAuthenticatedNickname() || "";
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
    const handlePrivateMessage = async (payload) => {
        if (!payload || payload.isRecalled)
            return;
        const content = normalizeContentSegments(pickContentFromPayload(payload));
        const normalizedPayload = { ...payload, content };
        const userId = String(payload.author?.id ?? "");
        if (!userId)
            return;
        const botId = resolveBotId();
        const eventBotId = String(payload.toUser?.id || botId);
        const replyId = extractReplyId(content);
        const messageText = extractMessageText(content);
        const messageMedia = extractMessageMedia(content);
        const isAtMe = detectAtBot(content, [eventBotId, botId, configBotId].filter(Boolean), [payload.toUser?.nickname, resolveBotNickname()].filter(Boolean));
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
        }).value;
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
    const handleGroupMessage = async (payload) => {
        if (!payload || payload.isRecalled)
            return;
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
        if (botIds.includes(userId))
            return;
        const normalizedPayload = { ...payload, content };
        const replyId = extractReplyId(content);
        const messageText = extractMessageText(content);
        const messageMedia = extractMessageMedia(content);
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
            GroupName: payload.group?.name,
        }).value;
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
    wsService.on("chatMessage", handlePrivateMessage);
    wsService.on("groupChatMessage", handleGroupMessage);
    void wsService
        .init(config.account, config.password, configBotId, config.host)
        .then(() => {
        console.log("[SCBBS] platform ready, ws connected =", wsService.isConnected());
    })
        .catch((error) => {
        console.error("SCBBS WS 初始化失败:", error);
    });
    const sendPrivate = async (toUserId, format) => {
        const msg = await formatMessageContent(format);
        const payload = {
            toUserId: Number(toUserId),
            data: msg.filter((item) => item !== null),
        };
        console.log("[SCBBS sendPrivate]", payload);
        const response = await sendMessage(payload);
        unwrapFileResponse(response);
        return response;
    };
    const sendGroup = async (groupId, format) => {
        const msg = await formatMessageContent(format);
        const payload = {
            groupId: Number(groupId),
            data: msg.filter((item) => item !== null),
        };
        console.log("[SCBBS sendGroup]", payload);
        const response = await sendGroupMessage(payload);
        unwrapFileResponse(response);
        return response;
    };
    const toActionData = (res) => res?.data ?? res;
    const onactions = async (data, consume) => {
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
                }
                catch (error) {
                    return consume([createResult(ResultCode.Fail, data.action, error instanceof Error ? error.message : String(error))]);
                }
            }
            case "message.send": {
                const event = data.payload.event;
                const format = data.payload.params.format;
                const eventName = event?.name;
                try {
                    let res;
                    if (eventName === "message.create" ||
                        (!eventName?.startsWith("private.") &&
                            (event?.ChannelId || event?.GuildId || event?.SpaceId))) {
                        const groupId = event.ChannelId || event.GuildId || event.SpaceId;
                        res = await sendGroup(groupId, format);
                    }
                    else {
                        const toUserId = event.UserId || event.OpenId;
                        res = await sendPrivate(toUserId, format);
                    }
                    return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
                }
                catch (err) {
                    console.error("[SCBBS message.send] failed", err);
                    return consume([
                        createResult(ResultCode.Fail, data.action, err instanceof Error ? err.message : err),
                    ]);
                }
            }
            case "message.send.user": {
                try {
                    const UserId = data.payload.UserId;
                    const format = data.payload.params.format;
                    const res = await sendPrivate(UserId, format);
                    return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
                }
                catch (err) {
                    console.error("[SCBBS message.send.user] failed", err);
                    return consume([
                        createResult(ResultCode.Fail, data.action, err instanceof Error ? err.message : err),
                    ]);
                }
            }
            case "message.send.channel": {
                try {
                    const ChannelId = data.payload.ChannelId;
                    const format = data.payload.params.format;
                    const res = await sendGroup(ChannelId, format);
                    return consume([createResult(ResultCode.Ok, data.action, toActionData(res))]);
                }
                catch (err) {
                    console.error("[SCBBS message.send.channel] failed", err);
                    return consume([
                        createResult(ResultCode.Fail, data.action, err instanceof Error ? err.message : err),
                    ]);
                }
            }
        }
    };
    cbp.onactions((data, consume) => void onactions(data, consume));
    const onapis = async (data, consume) => {
        const key = data.payload?.key;
        const params = data.payload?.params ?? [];
        if (key === "active.send.channel" || key === "channel") {
            try {
                const [channelId, format] = params;
                const res = await sendGroup(channelId, format);
                return consume([createResult(ResultCode.Ok, "请求完成", toActionData(res))]);
            }
            catch (err) {
                return consume([createResult(ResultCode.Fail, "请求失败", err)]);
            }
        }
        if (key === "active.send.user" || key === "user") {
            try {
                const [userId, format] = params;
                const res = await sendPrivate(userId, format);
                return consume([createResult(ResultCode.Ok, "请求完成", toActionData(res))]);
            }
            catch (err) {
                return consume([createResult(ResultCode.Fail, "请求失败", err)]);
            }
        }
        if (wsService[key] && typeof wsService[key] === "function") {
            const res = await wsService[key](...params);
            return consume([createResult(ResultCode.Ok, "请求完成", res)]);
        }
        if (apiInstance[key] &&
            typeof apiInstance[key] === "function") {
            try {
                const res = await apiInstance[key](...params);
                return consume([createResult(ResultCode.Ok, "请求完成", res)]);
            }
            catch (err) {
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
var index = definePlatform({ main });

export { API, index as default, extractMessageMedia, getFile, platform, sendAudioMessage, sendCardMessage, sendFileMessage, startAIProgressMessage, updateAIProgressMessage };
