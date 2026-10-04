# [https://alemonjs.com/](https://alemonjs.com/)

## 语音发送

群聊和私聊都支持 `Audio(url)`，音频链接需为客户端可访问的 HTTP(S) 地址。例如 AI 语音工具生成的 MP3 链接：

```ts
import { Audio, Text, useMessage } from "alemonjs";

const [message] = useMessage(event);
await message.send(format(Text("AI 合成语音"), Audio(audioUrl)));
```

也可直接调用适配器导出的 `sendAudioMessage`，或通过平台 API 调用同名方法：

```ts
import { sendAudioMessage } from "@alemonjs/scbbs";

await sendAudioMessage({
  scope: "group", // 私聊填 private
  targetId: groupId, // 私聊填 userId
  url: audioUrl,
  text: "AI 合成语音", // 可选
  name: "speech.mp3", // 可选
  duration: 3.5, // 可选，单位为秒
});
```

私聊调用 `POST /chat/message/send`，群聊调用 `POST /chat/group/message/send`，沿用当前登录令牌。请求中音频段为 `{ type: "audio", data: { url } }`。
音频链接原样发送，不重复上传；不支持本地路径和 Base64。无效链接会返回发送失败，避免发送空音频消息。

## AI 消息进度更新

适配器导出 `startAIProgressMessage` 和 `updateAIProgressMessage`，也可通过平台 API 使用同名方法。

```ts
const task = await startAIProgressMessage({
  scope: "private", // 群聊使用 group
  targetId: userId, // 群聊填写 groupId
  summary: "开始处理请求",
});

await updateAIProgressMessage({
  scope: task.scope,
  messageId: task.messageId,
  appendStep: {
    type: "command",
    summary: "正在检查项目状态",
    command: "git status --short",
  },
});

await updateAIProgressMessage({
  scope: task.scope,
  messageId: task.messageId,
  text: "处理完成。",
  status: "completed",
});
```

`working` 状态默认展开；`completed`、`failed`、`interrupted` 默认折叠。`thought_summary` 仅用于可向用户展示的思路摘要，不应传入模型隐藏思维链。

- alemomn.config.yaml

```yaml
onebot:
  url: "" # 正向url
  token: "" # access_token
  reverse_enable: false # 启用后正向连接配置失效，地址：ws://127.0.0.1:17158
  reverse_port: 17158 # 返向连接服务端口，启用反向连接后生效
  master_key: null
  # 使用 user_key
  master_key:
    - "xxx"
  # 使用 user_id
  master_id:
    - "yyy"
```
