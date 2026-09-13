# [https://alemonjs.com/](https://alemonjs.com/)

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
