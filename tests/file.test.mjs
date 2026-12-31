import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { after, test, mock } from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const requests = [];
const handlers = {};
const events = [];
let actions, apis, origin;
let failure = "";
let audit = [];
const bytes = Buffer.from("文件正文\nhello");
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const body = req.method === "PUT" ? raw : raw.length ? JSON.parse(raw) : null;
  requests.push({ path: req.url, method: req.method, auth: req.headers.authorization, body });
  res.setHeader("Content-Type", "application/json");
  if (failure === req.url) return res.end(JSON.stringify({ code: 403, data: null }));
  let data;
  if (req.url === "/s3/upload_token") data = { putUrl: `${origin}/object`, accessPath: `${origin}/files/test.txt` };
  else if (req.url === "/object") return res.end();
  else if (req.url === "/upload") data = { id: 77, status: audit.length ? 5 : 1, url: `${origin}/files/test.txt` };
  else if (req.url.startsWith("/upload/list?")) {
    data = { list: [{ id: 78, status: 1 }, { id: 77, status: audit.shift() }] };
  }
  else if (req.url.startsWith("/upload/info")) data = { url: `${origin}/files/test.txt`, filename: "附件.txt", size: bytes.length, mimeType: "text/plain" };
  else data = { id: 123, content: body.data };
  res.end(JSON.stringify({ code: 200, data, msg: "操作成功" }));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
origin = `http://127.0.0.1:${server.address().port}`;
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "scbbs-files-"));
after(async () => {
  server.closeAllConnections(); server.close();
  assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep));
  await fs.rm(directory, { recursive: true, force: true });
});
const builder = () => {
  const value = {};
  const result = { value };
  for (const method of ["addPlatform", "addUser", "addMessage", "addText", "addMedia", "addOpen", "add", "addChannel", "addGuild", "addSpace"]) {
    result[method] = (data) => { Object.assign(value, data); return result; };
  }
  return result;
};
mock.module("alemonjs", { namedExports: {
  definePlatform: (options) => options,
  getConfigValue: () => ({ scbbs: { uid: 9, serverUrl: origin, master_id: [], account: "test", password: "test" } }),
  cbpPlatform: () => ({ onactions: (handler) => { actions = handler; }, onapis: (handler) => { apis = handler; }, send: (event) => events.push(event) }),
  createResult: (code, message, data) => ({ code, message, data }), ResultCode: { Ok: 200, Fail: 500 },
  FormatEvent: { create: (name) => { const result = builder(); result.value.name = name; return result; } },
} });
mock.module(new URL("../lib/wsService.js", import.meta.url).href, { namedExports: { wsService: {
  on: (event, handler) => { handlers[event] = handler; }, init: async () => {}, isConnected: () => true,
  getAuthenticatedUserId: () => "9", getAuthenticatedNickname: () => "机器人",
} } });
const { createFileContent, getFile } = await import("../lib/api/file.js");
const { formatMessageContent } = await import("../lib/api/format.js");
const { sendFileMessage } = await import("../lib/api/message.js");
const { default: platform, extractMessageMedia } = await import("../lib/index.js");
const { botConfig } = await import("../lib/api/request.js");
platform.main(); botConfig.token = "test-token";
const invoke = (handler, payload) => new Promise((resolve) => handler(payload, resolve));

test("链接附件不重新上传，签名和元数据完整保留", async () => {
  const url = `${origin}/a.txt?signature=x%2Fy`;
  const before = requests.length;
  for (const type of ["File", "Attachment"]) {
    assert.deepEqual(await formatMessageContent([{ type, value: url, options: { name: "文件.txt", size: 0, mimeType: "text/plain" } }]),
      [{ type: "file", data: { url, name: "文件.txt", size: 0, mimeType: "text/plain" } }]);
  }
  assert.equal(requests.length, before);
  const attachment = await formatMessageContent([{ type: "Attachment", value: url, options: { filename: "框架附件.txt" } }]);
  assert.equal(attachment[0].data.name, "框架附件.txt");
});

test("本地、Buffer、ArrayBuffer 与 Base64 上传真实字节并完成登记", async () => {
  const local = path.join(directory, "本地.txt"); await fs.writeFile(local, bytes);
  for (const source of [local, bytes, new Uint8Array(bytes), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    `base64://${bytes.toString("base64")}`, `data:text/plain;base64,${bytes.toString("base64")}`]) {
    const result = await createFileContent(source, { name: "正文.txt" });
    assert.equal(result.data.size, bytes.length);
    assert.equal(result.data.name, "正文.txt");
    const [token, put, register] = requests.slice(-3);
    assert.equal(token.auth, "Bearer test-token");
    assert.equal(token.body.size, bytes.length);
    assert.deepEqual(put.body, bytes);
    assert.equal(put.auth, undefined);
    assert.equal(register.path, "/upload"); assert.equal(register.body.type, 7);
  }
});

test("群聊、私聊、框架文件 action 和平台 API 都发送文件段", { timeout: 5000 }, async () => {
  for (const scope of ["private", "group"]) {
    await sendFileMessage({ scope, targetId: 12, source: `${origin}/file.txt`, name: "结果.txt" });
    assert.equal(requests.at(-1).path, scope === "group" ? "/chat/group/message/send" : "/chat/message/send");
    assert.equal(requests.at(-1).body.data[0].type, "file");
    const result = await invoke(actions, { action: `file.send.${scope === "group" ? "channel" : "user"}`,
      payload: { ChannelId: "12", UserId: "12", params: { file: `${origin}/file.txt`, name: "结果.txt" } } });
    assert.equal(result[0].code, 200);
    const api = await invoke(apis, { payload: { key: "sendFileMessage", params: [{ scope, targetId: 12, source: `${origin}/file.txt` }] } });
    assert.equal(api[0].code, 200); assert.doesNotThrow(() => JSON.stringify(api));
    const message = await invoke(actions, { action: "message.send", payload: {
      event: { name: scope === "private" ? "private.message.create" : "message.create", UserId: "12", ChannelId: "12" },
      params: { format: [{ type: "Attachment", value: `${origin}/file.txt`, options: { filename: "结果.txt" } }] },
    } });
    assert.equal(message[0].code, 200);
    const active = await invoke(apis, { payload: { key: `active.send.${scope === "private" ? "user" : "channel"}`,
      params: ["12", [{ type: "Attachment", value: `${origin}/file.txt` }]] } });
    assert.equal(active[0].code, 200); assert.doesNotThrow(() => JSON.stringify(active));
  }
});

test("接收 file/scfile 保留 ID、名称、大小和 MIME；ID 可换取下载链接", async () => {
  const content = [{ type: "scfile", data: { fileId: 77, name: "附件.txt", size: bytes.length, mimeType: "text/plain" } }];
  assert.deepEqual(extractMessageMedia(content), [{ Type: "file", Url: undefined, FileId: "77", FileName: "附件.txt", FileSize: bytes.length, MimeType: "text/plain" }]);
  assert.equal((await getFile("77")).url, `${origin}/files/test.txt`);
  const result = await invoke(apis, { payload: { key: "getFile", params: [77] } });
  assert.equal(result[0].data.file_name, "附件.txt");
  for (const eventName of ["chatMessage", "groupChatMessage"]) {
    await handlers[eventName]({ id: 321, author: { id: 12, nickname: "用户" }, toUser: { id: 9 }, group: { id: 8 }, content });
    assert.equal(events.at(-1).MessageText, "");
    assert.equal(events.at(-1).MessageMedia[0].FileId, "77");
    assert.equal(events.at(-1).Platform, "scbbs");
  }
});

test("非法输入、超限文件和业务失败拒绝发送", async () => {
  const before = requests.length;
  for (const source of ["", "ftp://host/file", "data:invalid", "base64://!!"]) await assert.rejects(createFileContent(source));
  await assert.rejects(createFileContent(bytes, { size: 51 * 1024 * 1024 }), /50 MB/);
  await assert.rejects(createFileContent(directory), /普通文件/);
  await assert.rejects(getFile("../secret"), /正整数/);
  assert.equal(requests.length, before);
  failure = "/upload";
  try { await assert.rejects(createFileContent(bytes, { name: "a.txt" }), /失败/); } finally { failure = ""; }
  failure = "/chat/message/send";
  try { await assert.rejects(sendFileMessage({ scope: "private", targetId: 12, source: `${origin}/a.txt` }), /失败/); } finally { failure = ""; }
});

test("图片使用社区签名和登记接口，原生消息保留图片字节", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", "base64");
  const local = path.join(directory, "示例.png");
  await fs.writeFile(local, png);
  for (const value of [local, png, new Uint8Array(png), png.toString("base64"),
    "base64://" + png.toString("base64"), "data:image/png;base64," + png.toString("base64")]) {
    const result = await formatMessageContent([{ type: value === local ? "ImageFile" : "Image", value }]);
    assert.deepEqual(result, [{ type: "image", data: { url: origin + "/files/test.txt" } }]);
    const [token, put, register] = requests.slice(-3);
    assert.equal(token.body.type, 6);
    assert.equal(token.body.contentType, "image/png");
    assert.equal(token.auth, "Bearer test-token");
    assert.equal(put.auth, undefined);
    assert.deepEqual(put.body, png);
    assert.equal(register.body.type, 6);
    assert.equal(register.body.mimeType, "image/png");
    assert.equal(register.auth, "Bearer test-token");
  }
  failure = "/upload";
  try {
    await assert.rejects(formatMessageContent([{ type: "Image", value: png }]), /接口返回失败/);
  } finally { failure = ""; }
});

test("群聊和私聊直发图片链接，不请求上传接口", async () => {
  const url = "https://example.org/test.png?signature=x%2Fy";
  for (const scope of ["user", "channel"]) {
    const before = requests.length;
    const [result] = await invoke(actions, { action: "message.send." + scope,
      payload: { UserId: 12, ChannelId: 13, params: { format: [{ type: "ImageURL", value: url }] } } });
    assert.equal(result.code, 200);
    assert.equal(requests.length, before + 1);
    assert.equal(requests.at(-1).path, scope === "channel" ? "/chat/group/message/send" : "/chat/message/send");
    assert.deepEqual(requests.at(-1).body.data, [{ type: "image", data: { url } }]);
  }
});

test("待审图片只上传一次，按 ID 等待通过后才发群消息", async () => {
  audit = [5, 1];
  const before = requests.length;
  const [result] = await invoke(actions, { action: "message.send.channel",
    payload: { ChannelId: 13, params: { format: [{ type: "Image", value: "base64://iVBORw0KGgo=" }] } } });
  assert.equal(result.code, 200);
  const calls = requests.slice(before);
  assert.deepEqual(calls.map(r => r.path.split("?")[0]), [
    "/s3/upload_token", "/object", "/upload", "/upload/list", "/upload/list", "/chat/group/message/send",
  ]);
  assert.equal(calls[3].auth, "Bearer test-token");
  assert.equal(calls.at(-1).body.data[0].data.url, origin + "/files/test.txt");
});

test("审核拒绝后停止发送", async () => {
  audit = [2];
  await assert.rejects(sendFileMessage({ scope: "private", targetId: 12, source: bytes, name: "测试.txt" }), /未通过审核/);
  assert.match(requests.at(-1).path, /^\/upload\/list/);
});

test("审核超时后停止发送", async t => {
  audit = [5];
  const now = Date.now();
  t.mock.method(Date, "now", () => audit.length ? now : now + 31000);
  await assert.rejects(createFileContent(bytes), /审核超时/);
  assert.match(requests.at(-1).path, /^\/upload\/list/);
});

test("卡片 API 按 App 协议向群聊和私聊发送单段消息", async () => {
  for (const scope of ["private", "group"]) {
    for (const [card, expected] of [
      [{ kind: "post", postId: "5", title: "资源", postType: 2 }, { type: "post", data: {
        postId: 5, title: "资源", postType: 2, summary: "", authorId: 0, authorName: "", plateName: "" } }],
      [{ kind: "profile", userId: 6, nickname: "小鱼" }, { type: "profile", data: {
        userId: 6, nickname: "小鱼", avatar: "", signature: "" } }],
      [{ kind: "music", platform: "netease", songId: "123", title: "A", artist: "B" },
        { type: "text", data: { text: "[音乐] A - B\nhttps://music.163.com/song?id=123" } }],
      [{ kind: "music", platform: "bilibili", songId: "BV123", title: "A", cover: "//i.hdslb.com/a.jpg" },
        { type: "text", data: { text: "[音乐] A - \nhttps://www.bilibili.com/video/BV123\nhttps://i.hdslb.com/a.jpg" } }],
    ]) {
      const result = await invoke(apis, { payload: { key: "sendCardMessage", params: [{ scope, targetId: 12, ...card }] } });
      assert.equal(result[0].code, 200);
      assert.equal(requests.at(-1).path, scope === "group" ? "/chat/group/message/send" : "/chat/message/send");
      assert.deepEqual(requests.at(-1).body, { [scope === "group" ? "groupId" : "toUserId"]: 12, data: [expected] });
    }
  }
  const { sendCardMessage } = await import("../lib/api/message.js");
  const count = requests.length;
  for (const card of [{ kind: "post", postId: -1 }, { kind: "profile" }, { kind: "music", title: "A", platform: "netease", songId: "BV1" }]) {
    await assert.rejects(sendCardMessage({ scope: "private", targetId: 12, ...card }));
  }
  assert.equal(requests.length, count);
});
