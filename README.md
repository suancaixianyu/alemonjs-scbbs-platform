# [https://alemonjs.com/](https://alemonjs.com/)

## 文件收发

群聊、私聊支持 `File` / `Attachment` 消息段及 `file.send.user` / `file.send.channel` action。
HTTP(S) 链接原样发送；本地路径、Buffer、ArrayBuffer、`base64://` 和 Base64 data URI 经后端上传并登记。
文件最大 50 MB，文件名、大小和 MIME 类型随消息传递。上传使用机器人登录态，存储 PUT 不携带机器人令牌。

```ts
import { Format, useMessage } from "alemonjs";
import { sendFileMessage } from "@alemonjs/scbbs";

const [message] = useMessage(event);
await message.send({ format: Format.create().addAttachment("./report.xlsx", { filename: "报告.xlsx" }) });

await sendFileMessage({
  scope: "private", targetId: userId,
  source: Buffer.from("文件正文", "utf8"), name: "结果.txt", text: "处理结果",
});
```

平台 API 同名方法 `sendFileMessage(options)` 返回可序列化的后端响应；`getFile(fileId)` 通过
`GET /upload/info?id=...` 获取社区文件的真实下载 URL 和元数据，遵守后端审核限制。
接收 `file` / `scfile` 时统一映射为 `MessageMedia` 的 `Type: "file"`，纯附件消息也会上报。

主工程的文件消息功能默认开启（`/设置文件` 查看，`/设置文件 开启` 恢复），主 AI 会收到附件信息、缓存文件并通过 `ReadChatFile` 查看。
支持文本/代码、图片、ZIP/TAR/tar.gz、PDF 文字、DOCX 正文和 XLSX 工作表；旧 DOC/XLS 请另存为新格式，
扫描 PDF 请发送页面图片。文档只提取静态内容，不执行宏、公式或脚本。
主 AI 的 `SendChatFile` 可发送链接、当前会话工作目录内文件、文字生成的文件，或当前会话已收到的附件；
发送目标固定为当前会话。文件消息开关和工具开关沿用主工程原有设置。

更新后分别在 `scbbs/` 与 `alemonjs/` 安装依赖、构建，并重启运行中的适配器及主工程。
文档解析要求 Node.js 20.16+（20.x）或 22.3+；PDF 最多提取前 200 页，文档最多提取 200 万字符，
首次消息注入前 8000 字符，剩余内容通过 `ReadChatFile` 的 offset/maxChars 分页读取。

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

## 图片上传（Cloudflare R2）

在运行适配器的进程环境中设置 R2 凭据；存储桶和访问地址可用以下变量配置：

```env
CF_IMAGE_S3_ACCESS_KEY=your-access-key
CF_IMAGE_S3_SECRET_KEY=your-secret-key
CF_IMAGE_S3_BUCKET_NAME=images
CF_IMAGE_S3_REGION=auto
CF_IMAGE_S3_ENDPOINT=https://b24a196dc2ee578845bb555d53812508.r2.cloudflarestorage.com
CF_IMAGE_S3_ACCESS_PATH=https://r2img.ccxk.top
```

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
