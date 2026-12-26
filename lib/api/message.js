import { apiClient } from './request.js';
import { createAudioContent } from './audio.js';
import { createFileContent, unwrapFileResponse, uploadImage } from './file.js';

const getOnlineStatus = (uid) => {
    return apiClient.get(`/chat/status/${uid}`);
};
const sendMessage = (data) => {
    console.log("[SCBBS sendMessage API] request", data);
    return apiClient.post("/chat/message/send", data);
};
const sendGroupMessage = (data) => {
    console.log("[SCBBS sendGroupMessage API] request", data);
    return apiClient.post("/chat/group/message/send", data);
};
const sendFileMessage = async (options) => {
    assertAIChatScope(options.scope);
    const targetId = toRequiredId(options.targetId, "targetId");
    if (!Number.isSafeInteger(targetId))
        throw new Error("targetId 必须是有效的正整数");
    const content = [];
    if (options.text?.trim())
        content.push({ type: "text", data: { text: options.text.trim() } });
    content.push(await createFileContent(options.source, options));
    const response = options.scope === "group"
        ? await sendGroupMessage({ groupId: targetId, data: content })
        : await sendMessage({ toUserId: targetId, data: content });
    unwrapFileResponse(response);
    return response;
};
const sendAudioMessage = async (options) => {
    assertAIChatScope(options.scope);
    const targetId = toRequiredId(options.targetId, "targetId");
    if (!Number.isSafeInteger(targetId))
        throw new Error("targetId 必须是有效的正整数");
    const content = [];
    if (typeof options.text === "string" && options.text.trim()) {
        content.push({ type: "text", data: { text: options.text.trim() } });
    }
    content.push(createAudioContent(options.url, options));
    return options.scope === "group"
        ? sendGroupMessage({ groupId: targetId, data: content })
        : sendMessage({ toUserId: targetId, data: content });
};
const aiProgressCache = new Map();
const getAIProgressCacheKey = (scope, messageId) => `${scope}:${messageId}`;
const getResponseMessage = (response) => response?.data?.data ?? response?.data ?? response;
const assertAIChatScope = (scope) => {
    if (scope !== "private" && scope !== "group") {
        throw new Error(`不支持的 AI 消息范围: ${String(scope)}`);
    }
};
const toRequiredId = (value, fieldName) => {
    const id = Number(value);
    if (!Number.isFinite(id) || id <= 0) {
        throw new Error(`${fieldName} 必须是有效的正整数`);
    }
    return id;
};
const createAIContent = (text, status, collapsed, steps) => [
    {
        type: "ai",
        data: {
            text,
            aiProgress: { status, collapsed, steps },
        },
    },
];
const loadAIProgressContent = async (scope, messageId) => {
    const cacheKey = getAIProgressCacheKey(scope, messageId);
    const cached = aiProgressCache.get(cacheKey);
    if (cached)
        return cached;
    const response = scope === "group"
        ? await getGroupMessage(messageId)
        : await getMessage(messageId);
    const message = getResponseMessage(response);
    const content = Array.isArray(message?.content) ? message.content : [];
    aiProgressCache.set(cacheKey, content);
    return content;
};
const startAIProgressMessage = async (options) => {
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
    const response = options.scope === "group"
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
    aiProgressCache.set(getAIProgressCacheKey(options.scope, messageId), latestContent);
    return {
        scope: options.scope,
        messageId,
        targetId,
        content: latestContent,
        message,
    };
};
const updateAIProgressMessage = async (options) => {
    assertAIChatScope(options.scope);
    const requestedMessageId = toRequiredId(options.messageId, "messageId");
    const previousContent = await loadAIProgressContent(options.scope, requestedMessageId);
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
    const nextAI = {
        type: "ai",
        data: {
            text: options.text ?? previousAI?.data.text ?? "",
            aiProgress: { status, collapsed, steps },
        },
    };
    const aiIndex = previousContent.findIndex((item) => item.type === "ai");
    const content = [...previousContent];
    if (aiIndex >= 0)
        content[aiIndex] = nextAI;
    else
        content.unshift(nextAI);
    const response = options.scope === "group"
        ? await apiClient.post(`/chat/group/message/update/${requestedMessageId}`, {
            data: content,
        })
        : await apiClient.post(`/chat/message/update/${requestedMessageId}`, {
            data: content,
        });
    const message = getResponseMessage(response);
    const messageId = Number(message?.id ?? requestedMessageId);
    const latestContent = Array.isArray(message?.content)
        ? message.content
        : content;
    aiProgressCache.set(getAIProgressCacheKey(options.scope, messageId), latestContent);
    return {
        scope: options.scope,
        messageId,
        content: latestContent,
        message,
    };
};
const getChatMessages = (query) => {
    const { withUserId, page, limit } = query;
    return apiClient.get("/chat/message/history", {
        params: { withUserId, page, limit },
    });
};
const getGroupChatMessages = (query) => {
    const { groupId, page = 1, limit = 20 } = query;
    return apiClient.get("/chat/group/message/history", {
        params: { groupId, page, limit },
    });
};
const getMessage = (messageId) => {
    return apiClient.get(`/chat/msg/${messageId}`);
};
const getGroupMessage = (messageId) => {
    return apiClient.get(`/chat/group/msg/${messageId}`);
};
const markGroupRead = (groupId) => {
    return apiClient.post(`/chat/group/message/read/${groupId}`);
};
const recallMessage = (messageId) => {
    return apiClient.post(`/chat/message/recall/${messageId}`);
};
const recallGroupMessage = (messageId) => {
    return apiClient.post(`/chat/group/message/recall/${messageId}`);
};

export { getChatMessages, getGroupChatMessages, getGroupMessage, getMessage, getOnlineStatus, markGroupRead, recallGroupMessage, recallMessage, sendAudioMessage, sendFileMessage, sendGroupMessage, sendMessage, startAIProgressMessage, updateAIProgressMessage };
