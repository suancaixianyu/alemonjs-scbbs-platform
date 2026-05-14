import { botConfig, apiClient as request } from "./request";
import { Content } from "../types";
import fs from "fs/promises";
import fetch from "node-fetch";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import mime from "mime-types";
import path from "path";

/** 获取用户在线状态 */
export const getOnlineStatus = (uid: number) => {
  return request.get(`/chat/status/${uid}`);
};

/** 发送消息 */
export const sendMessage = (data: { toUserId: number; data: Content[] }) => {
  return request.post("/chat/message/send", data);
};

/** 获取聊天记录 */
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

// 获取消息详情
export const getMessage = (messageId: string) => {
  return request.get(`/chat/msg/${messageId}`);
}

// 撤回消息
export const recallMessage = (messageId: number) => {
  return request.post(`/chat/message/recall/${messageId}`);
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
  source: string,
  key?: string,
): Promise<string> => {
  let buffer: Buffer;
  let contentType = "image/jpeg"; // 默认
  const R2_CONFIG = {
    accessKeyId: "f8f0d360d3156a1667c527c5ea4b18d7",
    secretAccessKey:
      "365f44cf6079054ad99923dd32966d0aba4e4d2d24726cadcd0102a7c2e7bc08",
    bucket: "images",
    publicDomain: "https://r2img.ccxk.top",
    endpoint:
      "https://b24a196dc2ee578845bb555d53812508.r2.cloudflarestorage.com",
  };

  const s3Client = new S3Client({
    region: "auto", // R2 固定用 auto
    endpoint: R2_CONFIG.endpoint,
    credentials: {
      accessKeyId: R2_CONFIG.accessKeyId,
      secretAccessKey: R2_CONFIG.secretAccessKey,
    },
    maxAttempts: 3, // 自动重试
  });

  // 1. 处理不同来源 → 统一得到 Buffer + contentType + fileName
  if (source.startsWith("http://") || source.startsWith("https://")) {
    console.log('开始下载远程链接');

    // 远程 URL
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

  } else if (source.startsWith("data:")) {
    console.log("开始处理 data URI base64");
    // data URI base64
    const matches = source.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches) throw new Error("无效的 data URI 格式");

    contentType = matches[1];
    buffer = Buffer.from(matches[2], "base64");
  } else if (source.startsWith("base64://")) {
    // alemonjs addImage(Buffer) 格式
    buffer = Buffer.from(source.slice("base64://".length), "base64");
  } else if (source.includes("./") || source.includes(".\\")) {
    console.log('开始处理本地路径');
    // 本地路径
    buffer = await fs.readFile(source);
    contentType = mime.lookup(source) || "image/jpeg";
  } else {
    // 纯 base64（无 data: 前缀）
    buffer = Buffer.from(source, "base64");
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
  const publicUrl = `${R2_CONFIG.publicDomain}/${objectKey}`;

  // 5. 等待 CDN 可访问（R2 边缘节点同步可能有延迟）
  await waitForUrl(publicUrl);

  console.log(`上传成功: ${publicUrl}`);
  return publicUrl;
};

/** 轮询确认公共 URL 可访问，避免接收方加载时 CDN 还没同步 */
const waitForUrl = async (url: string, maxRetries = 10, delay = 500): Promise<void> => {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const res = await fetch(url, { method: "HEAD" });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, delay));
  }
};

