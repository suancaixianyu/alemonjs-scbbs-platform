import { apiClient } from './request.js';
import fs from 'fs/promises';
import fetch from 'node-fetch';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import mime from 'mime-types';
import path from 'path';
import { createAudioContent } from './audio.js';
import { createFileContent, unwrapFileResponse } from './file.js';

const getImageContentTypeFromBuffer = (buffer) => {
    if (buffer.length >= 8 &&
        buffer
            .subarray(0, 8)
            .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return "image/png";
    }
    if (buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff) {
        return "image/jpeg";
    }
    if (buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP") {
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
const getBufferFromArrayBufferView = (source) => {
    return Buffer.from(source.buffer, source.byteOffset, source.byteLength);
};
const joinPublicUrl = (publicDomain, objectKey) => {
    return `${publicDomain.replace(/\/+$/, "")}/${objectKey.replace(/^\/+/, "")}`;
};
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
        const imageUrl = await uploadImageToR2(options.stepImage);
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
            ? await uploadImageToR2(options.stepImage)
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
const uploadImageToR2 = async (source, key) => {
    let buffer;
    let contentType = "image/png";
    const R2_CONFIG = {
        accessKeyId: process.env.CF_IMAGE_S3_ACCESS_KEY || "",
        secretAccessKey: process.env.CF_IMAGE_S3_SECRET_KEY || "",
        bucket: process.env.CF_IMAGE_S3_BUCKET_NAME || "images",
        publicDomain: process.env.CF_IMAGE_S3_ACCESS_PATH || "https://r2img.ccxk.top",
        endpoint: process.env.CF_IMAGE_S3_ENDPOINT ||
            "https://b24a196dc2ee578845bb555d53812508.r2.cloudflarestorage.com",
    };
    if (!R2_CONFIG.accessKeyId ||
        !R2_CONFIG.secretAccessKey) {
        throw new Error("SCBBS R2 上传配置缺失，请设置 CF_IMAGE_S3_ACCESS_KEY 和 CF_IMAGE_S3_SECRET_KEY");
    }
    const s3Client = new S3Client({
        region: process.env.CF_IMAGE_S3_REGION || "auto",
        endpoint: R2_CONFIG.endpoint,
        credentials: {
            accessKeyId: R2_CONFIG.accessKeyId,
            secretAccessKey: R2_CONFIG.secretAccessKey,
        },
        maxAttempts: 3,
    });
    if (Buffer.isBuffer(source)) {
        buffer = source;
        contentType = getImageContentTypeFromBuffer(buffer);
    }
    else if (source instanceof ArrayBuffer) {
        buffer = Buffer.from(source);
        contentType = getImageContentTypeFromBuffer(buffer);
    }
    else if (ArrayBuffer.isView(source)) {
        buffer = getBufferFromArrayBufferView(source);
        contentType = getImageContentTypeFromBuffer(buffer);
    }
    else if (source.startsWith("http://") || source.startsWith("https://")) {
        console.log("开始下载远程链接");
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
    }
    else if (source.startsWith("data:")) {
        console.log("开始处理 base64 数据");
        const matches = source.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (!matches)
            throw new Error("无效的 data URI 格式");
        contentType = matches[1];
        buffer = Buffer.from(matches[2], "base64");
    }
    else if (source.startsWith("base64://")) {
        buffer = Buffer.from(source.slice("base64://".length), "base64");
        contentType = getImageContentTypeFromBuffer(buffer);
    }
    else if (source.includes("./") ||
        source.includes(".\\") ||
        path.isAbsolute(source)) {
        console.log("开始处理本地路径");
        buffer = await fs.readFile(source);
        contentType = mime.lookup(source) || "image/jpeg";
    }
    else {
        buffer = Buffer.from(source, "base64");
        contentType = getImageContentTypeFromBuffer(buffer);
    }
    const objectKey = key ||
        `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${mime.extension(contentType) || "jpg"}`;
    const command = new PutObjectCommand({
        Bucket: R2_CONFIG.bucket,
        Key: objectKey,
        Body: buffer,
        ContentType: contentType,
    });
    await s3Client.send(command);
    const publicUrl = joinPublicUrl(R2_CONFIG.publicDomain, objectKey);
    console.log(`上传成功: ${publicUrl}`);
    return publicUrl;
};

export { getChatMessages, getGroupChatMessages, getGroupMessage, getMessage, getOnlineStatus, markGroupRead, recallGroupMessage, recallMessage, sendAudioMessage, sendFileMessage, sendGroupMessage, sendMessage, startAIProgressMessage, updateAIProgressMessage, uploadImageToR2 };
