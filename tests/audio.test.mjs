import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { after, test, mock } from "node:test";

const requests = [];
let responseStatus = 200;
const server = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  requests.push({ path: req.url, method: req.method, auth: req.headers.authorization, body: JSON.parse(body) });
  res.writeHead(responseStatus, { "Content-Type": "application/json" });
  res.end(JSON.stringify(responseStatus === 200
    ? { code: 200, data: { id: 123, content: JSON.parse(body).data }, msg: "操作成功" }
    : { message: "模拟服务端拒绝发送" }));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => { server.closeAllConnections(); server.close(); });
const origin = `http://127.0.0.1:${server.address().port}`;
let actions;
let apis;
mock.module("alemonjs", { namedExports: {
  definePlatform: (options) => options,
  getConfigValue: () => ({ scbbs: { uid: 9, serverUrl: origin, master_id: [], account: "test", password: "test" } }),
  cbpPlatform: () => ({ onactions: (handler) => { actions = handler; }, onapis: (handler) => { apis = handler; } }),
  createResult: (code, message, data) => ({ code, message, data }),
  ResultCode: { Ok: 200, Fail: 500 },
  FormatEvent: {},
} });
mock.module(new URL("../lib/wsService.js", import.meta.url).href, { namedExports: {
  wsService: { on() {}, init: async () => {}, isConnected: () => true, getAuthenticatedUserId: () => "9", getAuthenticatedNickname: () => "机器人" },
} });
const { createAudioContent } = await import("../lib/api/audio.js");
const { formatMessageContent } = await import("../lib/api/format.js");
const { sendAudioMessage } = await import("../lib/api/message.js");
const { botConfig } = await import("../lib/api/request.js");
const { default: platform, API } = await import("../lib/index.js");
platform.main();
botConfig.token = "test-bearer-token";

const url = "https://example.invalid/speech.mp3?signature=abc%2Fdef";
const audio = { type: "Audio", value: url };
const invoke = (handler, payload) => new Promise((resolve) => handler(payload, resolve));

test("普通 Audio、Voice 和 AudioURL 保留签名链接与音频元数据", async () => {
  for (const type of ["Audio", "Voice", "AudioURL"]) {
    assert.deepEqual(await formatMessageContent([{ type, value: ` ${url} `, options: { name: "speech.mp3", duration: 3.5 } }]), [
      { type: "audio", data: { url, name: "speech.mp3", duration: 3.5 } },
    ]);
  }
});

test("无效、空、本地与 Base64 音频拒绝发送，不猜测或伪造时长", async () => {
  for (const source of ["", "not-a-url", "./speech.mp3", "file:///speech.mp3", "base64://YWJj", "data:audio/mpeg;base64,YWJj"]) {
    assert.throws(() => createAudioContent(source), /HTTP\(S\)/);
  }
  assert.throws(() => createAudioContent(url, { duration: -1 }), /时长/);
  assert.throws(() => createAudioContent(url, { duration: NaN }), /时长/);
  assert.deepEqual(createAudioContent(url), { type: "audio", data: { url } });
  await assert.rejects(formatMessageContent([{ type: "Audio", value: "" }]), /HTTP\(S\)/);
});

test("直接 API 私聊与群聊发送到正确端点，附带 Bearer 令牌", async () => {
  for (const scope of ["private", "group"]) {
    const response = await sendAudioMessage({ scope, targetId: "12", url, text: "AI 合成语音", duration: 2 });
    assert.equal(response.data.data.id, 123);
    const request = requests.at(-1);
    assert.equal(request.path, scope === "group" ? "/chat/group/message/send" : "/chat/message/send");
    assert.equal(request.auth, "Bearer test-bearer-token");
    assert.equal(request.method, "POST");
    assert.deepEqual(request.body, {
      [scope === "group" ? "groupId" : "toUserId"]: 12,
      data: [{ type: "text", data: { text: "AI 合成语音" } }, { type: "audio", data: { url, duration: 2 } }],
    });
  }
});

test("框架 message.send 对群聊与私聊正确投递语音", { timeout: 5000 }, async () => {
  for (const name of ["message.create", "private.message.create"]) {
    const result = await invoke(actions, { action: "message.send", payload: {
      event: { name, ChannelId: "23", UserId: "45", SpaceId: "23" },
      params: { format: [{ type: "Text", value: "AI 合成语音" }, audio] },
    } });
    assert.equal(result[0].code, 200);
    assert.equal(requests.at(-1).path, name === "message.create" ? "/chat/group/message/send" : "/chat/message/send");
    assert.equal(requests.at(-1).body[name === "message.create" ? "groupId" : "toUserId"], name === "message.create" ? 23 : 45);
    assert.deepEqual(requests.at(-1).body.data.at(-1), { type: "audio", data: { url } });
  }
});

test("主动发送到用户和频道也支持音频", { timeout: 5000 }, async () => {
  for (const target of ["user", "channel"]) {
    const result = await invoke(actions, { action: `message.send.${target}`, payload: {
      [target === "user" ? "UserId" : "ChannelId"]: "12", params: { format: [audio] },
    } });
    assert.equal(result[0].code, 200);
    const activeResult = await invoke(apis, { payload: { key: `active.send.${target}`, params: ["12", [audio]] } });
    assert.equal(activeResult[0].code, 200);
    assert.deepEqual(requests.at(-1).body.data, [{ type: "audio", data: { url } }]);
  }
});

test("平台语音 API 返回可序列化响应，支持 CBP 调用", { timeout: 5000 }, async () => {
  const directResult = await new API().sendAudioMessage({ scope: "group", targetId: 12, url });
  assert.equal(directResult.data.id, 123);
  assert.doesNotThrow(() => JSON.stringify(directResult));
  const cbpResult = await invoke(apis, { payload: { key: "sendAudioMessage", params: [{ scope: "private", targetId: 12, url }] } });
  assert.equal(cbpResult[0].code, 200);
  assert.doesNotThrow(() => JSON.stringify(cbpResult));
});

test("参数或后端发送失败不会返回成功，参数错误不发 HTTP 请求", { timeout: 5000 }, async () => {
  const count = requests.length;
  for (const targetId of [0, -1, 1.5, "abc"]) {
    await assert.rejects(sendAudioMessage({ scope: "group", targetId, url }), /正整数/);
  }
  await assert.rejects(sendAudioMessage({ scope: "invalid", targetId: 12, url }), /范围/);
  const invalid = await invoke(actions, { action: "message.send", payload: {
    event: { name: "private.message.create", UserId: "12" }, params: { format: [{ type: "Audio", value: "file:///voice.mp3" }] },
  } });
  assert.equal(invalid[0].code, 500);
  const invalidAPI = await invoke(apis, { payload: { key: "sendAudioMessage", params: [{ scope: "private", targetId: 12, url: "file:///voice.mp3" }] } });
  assert.equal(invalidAPI[0].code, 500);
  assert.equal(requests.length, count);
  responseStatus = 403;
  try {
    const failed = await invoke(actions, { action: "message.send", payload: {
      event: { name: "private.message.create", UserId: "12" }, params: { format: [audio] },
    } });
    assert.equal(failed[0].code, 500);
  } finally { responseStatus = 200; }
});
