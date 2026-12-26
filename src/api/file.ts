import axios from "axios";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import mime from "mime-types";
import { apiClient as request, botConfig } from "./request";
import type { Content } from "../types";

export const MAX_FILE_SIZE = 50 * 1024 * 1024;
export type FileSource = string | Buffer | ArrayBuffer | NodeJS.ArrayBufferView;
export interface FileMetadata { name?: string; filename?: string; size?: number; mimeType?: string }

const httpUrl = (value: string) => {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("文件链接必须是 HTTP(S) 地址");
  return value;
};

const safeName = (name: string) => {
  const result = path.posix.basename(name.replace(/\\/g, "/")).replace(/[\x00-\x1f]/g, "").trim();
  if (!result || result === "." || result === "..") throw new Error("文件名无效");
  return result;
};

const checkSize = (size: number) => {
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("文件大小必须是非负整数");
  if (size > MAX_FILE_SIZE) throw new Error("文件超过 50 MB 上限");
};

/** 只接受成功的后端 envelope；业务失败不能作为上传/发送成功。 */
export const unwrapFileResponse = (response: any) => {
  const body = response?.data;
  if (!body || Number(body.code) !== 200) throw new Error("SCBBS 文件接口返回失败");
  return body.data;
};

/** 社区资源 ID 换取实际下载地址，保留后端审核和访问限制。 */
export const getFile = async (fileId: string | number) => {
  if (!/^\d+$/.test(String(fileId)) || !Number.isSafeInteger(Number(fileId)) || Number(fileId) <= 0) {
    throw new Error("文件 ID 必须是正整数");
  }
  const data = unwrapFileResponse(await request.get("/upload/info", { params: { id: fileId }, timeout: 30000 }));
  if (!data?.url) throw new Error("文件接口未返回下载地址");
  const url = httpUrl(new URL(data.url, botConfig.serverUrl).href);
  return { url, file_id: String(fileId), file_name: data.filename, file_size: data.size, mime_type: data.mimeType };
};

/** 链接直接发送；本地/Buffer/Base64 经后端签发上传凭证、上传并登记，避免临时对象被清理。 */
export const createFileContent = async (source: FileSource, metadata: FileMetadata = {}): Promise<Content> => {
  const requestedName = metadata.name || metadata.filename;
  if (metadata.size !== undefined) checkSize(metadata.size);
  if (typeof source === "string" && /^https?:\/\//i.test(source.trim())) {
    const url = httpUrl(source.trim());
    let urlName = "file";
    try { urlName = decodeURIComponent(new URL(url).pathname.split("/").pop() || "file"); } catch { /* 使用默认名 */ }
    return { type: "file", data: { url, name: safeName(requestedName || urlName),
      ...(metadata.size !== undefined ? { size: metadata.size } : {}),
      ...(metadata.mimeType ? { mimeType: metadata.mimeType } : {}) } };
  }
  return { type: "file", data: await uploadMedia(source, metadata, 7) };
};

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

  if (buffer.toString("ascii", 0, 2) === "BM") return "image/bmp";
  throw new Error("无法识别图片格式");
};

export const uploadImage = async (source: FileSource): Promise<string> => {
  if (typeof source === "string") {
    source = source.trim();
    if (/^https?:\/\//i.test(source)) return httpUrl(source);
    // 兼容无前缀的图片 Base64，避免将 JPEG 的 /9j/ 当作绝对路径。
    if (/^(?:iVBORw0KGgo|\/9j\/|R0lGOD|UklGR|Qk)[A-Za-z0-9+/\s]*={0,2}$/.test(source)) {
      source = "base64://" + source;
    }
  }
  return (await uploadMedia(source, {}, 6)).url;
};

// /upload/info 对待审核和拒绝都返回 403，个人列表能区分两者。
const waitForApproval = async (id: number, name: string, type: number) => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("待审核文件缺少有效 ID");
  const deadline = Date.now() + 30000;
  for (let delay = 500; Date.now() + delay < deadline; delay = Math.min(delay * 2, 3000)) {
    await new Promise(resolve => setTimeout(resolve, delay));
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const result = unwrapFileResponse(await request.get("/upload/list", {
      params: { name, types: String(type), page: 1, limit: 50 },
      timeout: Math.min(remaining, 5000),
    }));
    if (!Array.isArray(result?.list)) throw new Error("文件审核查询返回异常");
    const record = result.list.find((item: { id: number }) => Number(item?.id) === id);
    if (!record || Number(record.status) === 5) continue;
    if ([1, 3].includes(Number(record.status))) return;
    throw new Error("文件未通过审核，无法发送");
  }
  throw new Error("等待文件审核超时，消息未发送");
};

const uploadMedia = async (source: FileSource, metadata: FileMetadata, type: 6 | 7) => {
  const requestedName = metadata.name || metadata.filename;
  let buffer: Buffer;
  let inferredName = "file.bin";
  let contentType = metadata.mimeType;
  if (Buffer.isBuffer(source)) buffer = source;
  else if (source instanceof ArrayBuffer) buffer = Buffer.from(source);
  else if (ArrayBuffer.isView(source)) buffer = Buffer.from(source.buffer, source.byteOffset, source.byteLength);
  else if (typeof source === "string" && (source.startsWith("data:") || source.startsWith("base64://"))) {
    const match = source.startsWith("data:") ? /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]*)$/.exec(source) : null;
    if (source.startsWith("data:") && !match) throw new Error("无效的文件 data URI");
    const encoded = match ? match[2] : source.slice(9);
    if (!/^[A-Za-z0-9+/\s]*={0,2}$/.test(encoded)) throw new Error("无效的 Base64 文件");
    checkSize(Buffer.byteLength(encoded.replace(/\s/g, ""), "base64"));
    buffer = Buffer.from(encoded, "base64");
    contentType ||= match?.[1];
  } else if (typeof source === "string" && source.trim()) {
    if (/^[a-z][a-z\d+.-]*:/i.test(source) && !/^[a-z]:[\\/]/i.test(source) && !source.startsWith("file:")) {
      throw new Error("不支持的文件来源协议");
    }
    const localPath = source.startsWith("file:") ? fileURLToPath(source) : source;
    const stat = await fs.stat(localPath);
    if (!stat.isFile()) throw new Error("只能发送普通文件");
    checkSize(stat.size);
    buffer = await fs.readFile(localPath);
    inferredName = path.basename(localPath);
  } else throw new Error("文件来源不能为空");
  checkSize(buffer.length);
  if (type === 6) {
    contentType = getImageContentTypeFromBuffer(buffer);
    if (mime.lookup(inferredName) !== contentType) inferredName = "image." + mime.extension(contentType);
  }
  const name = safeName(requestedName || inferredName);
  contentType ||= String(mime.lookup(name) || "application/octet-stream");
  const token = unwrapFileResponse(await request.post("/s3/upload_token", {
    filename: `${randomUUID()}-${name}`, contentType, type, size: buffer.length,
  }, { timeout: 30000 }));
  if (!token?.putUrl || !token?.accessPath) throw new Error("上传接口未返回有效凭证");
  // 使用独立 axios 请求，禁止把机器人的 Bearer 令牌发送到对象存储。
  await axios.put(httpUrl(token.putUrl), buffer, {
    headers: { "Content-Type": contentType }, timeout: 60000, maxBodyLength: MAX_FILE_SIZE, maxRedirects: 0,
  });
  const file = unwrapFileResponse(await request.post("/upload", {
    path: httpUrl(token.accessPath), type, filename: name, size: buffer.length, mimeType: contentType,
  }, { timeout: 60000 }));
  if (!file?.url) throw new Error("文件登记失败：缺少下载地址");
  if (Number(file.status) === 5) {
    await waitForApproval(Number(file.id), file.filename || name, type);
  } else if (![1, 3].includes(Number(file.status))) {
    throw new Error("文件未通过审核，无法发送");
  }
  return { url: httpUrl(new URL(file.url, botConfig.serverUrl).href),
    name, size: buffer.length, mimeType: contentType, ...(file.id != null ? { fileId: file.id } : {}) };
};
