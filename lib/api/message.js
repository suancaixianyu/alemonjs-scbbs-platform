import { apiClient } from './request.js';
import fs from 'fs/promises';
import fetch from 'node-fetch';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import mime from 'mime-types';

const getOnlineStatus = (uid) => {
    return apiClient.get(`/chat/status/${uid}`);
};
const sendMessage = (data) => {
    return apiClient.post("/chat/message/send", data);
};
const getChatMessages = (query) => {
    const { withUserId, page, limit } = query;
    return apiClient.get("/chat/message/history", {
        params: { withUserId, page, limit },
    });
};
const getMessage = (messageId) => {
    return apiClient.get(`/chat/msg/${messageId}`);
};
const recallMessage = (messageId) => {
    return apiClient.post(`/chat/message/recall/${messageId}`);
};
const uploadImageToR2 = async (source, key) => {
    let buffer;
    let contentType = "image/jpeg";
    const R2_CONFIG = {
        accessKeyId: "f8f0d360d3156a1667c527c5ea4b18d7",
        secretAccessKey: "365f44cf6079054ad99923dd32966d0aba4e4d2d24726cadcd0102a7c2e7bc08",
        bucket: "images",
        publicDomain: "https://r2img.ccxk.top",
        endpoint: "https://b24a196dc2ee578845bb555d53812508.r2.cloudflarestorage.com",
    };
    const s3Client = new S3Client({
        region: "auto",
        endpoint: R2_CONFIG.endpoint,
        credentials: {
            accessKeyId: R2_CONFIG.accessKeyId,
            secretAccessKey: R2_CONFIG.secretAccessKey,
        },
        maxAttempts: 3,
    });
    if (source.startsWith("http://") || source.startsWith("https://")) {
        console.log('开始下载远程链接');
        const response = await fetch(source);
        console.log('response', response);
        if (!response.ok) {
            console.log('下载远程链接失败', response.status, response.statusText);
            return null;
        }
        console.log('下载远程链接成功', response.status);
        buffer = Buffer.from(await response.arrayBuffer());
        contentType =
            response.headers.get("content-type") ||
                mime.lookup(source) ||
                "image/jpeg";
    }
    else if (source.startsWith("data:")) {
        console.log("开始处理 data URI base64");
        const matches = source.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (!matches)
            throw new Error("无效的 data URI 格式");
        contentType = matches[1];
        buffer = Buffer.from(matches[2], "base64");
    }
    else if (source.startsWith("base64://")) {
        buffer = Buffer.from(source.slice("base64://".length), "base64");
    }
    else if (source.includes("./") || source.includes(".\\")) {
        console.log('开始处理本地路径');
        buffer = await fs.readFile(source);
        contentType = mime.lookup(source) || "image/jpeg";
    }
    else {
        buffer = Buffer.from(source, "base64");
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
    const publicUrl = `${R2_CONFIG.publicDomain}/${objectKey}`;
    await waitForUrl(publicUrl);
    console.log(`上传成功: ${publicUrl}`);
    return publicUrl;
};
const waitForUrl = async (url, maxRetries = 10, delay = 500) => {
    for (let i = 0; i < maxRetries; i++) {
        try {
            const res = await fetch(url, { method: "HEAD" });
            if (res.ok)
                return;
        }
        catch { }
        await new Promise((r) => setTimeout(r, delay));
    }
};

export { getChatMessages, getMessage, getOnlineStatus, recallMessage, sendMessage, uploadImageToR2 };
