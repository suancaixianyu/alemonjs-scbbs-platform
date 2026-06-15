import {
  cbpPlatform,
  createResult,
  DataEnums,
  definePlatform,
  FormatEvent,
  getConfigValue,
  PrivateEventMessageCreate,
  ResultCode,
} from "alemonjs";
import { wsService as client } from "./wsService";
import { OriginalMessageContent } from "./types";
import { formatMessageContent } from "./api/format";
import { sendMessage, getMessage } from "./api/message";
import { botConfig } from "./api/request";

// 平台名称
export const platform = "scbbs";

export class API {
  getMessage = async (messageId: string) => {
    console.log('API getMessage', messageId);

    const res = await getMessage(messageId);
    res.data.data['message'] = res.data.data.content;
    return res.data.data;
  }
}

const apiInstance = new API();

// 配置参数
export type Options = {
  account: string;
  password: string;
  host: string;
  serverUrl: string;
  uploadUrl: string;
  uid: number;
  master_id?: string[];
};

// 得到平台配置
const getBotConfig = (): Options => {
  const value = getConfigValue() || {};
  return value[platform] || {};
};

// 入口函数
const main = () => {
  // 平台配置
  const config = getBotConfig();
  const value = getConfigValue() || {};
  const master_id = config.master_id || value.master_id || [];
  console.log('master_id', master_id);



  botConfig.serverUrl = config.serverUrl;
  botConfig.uploadUrl = config.uploadUrl;
  void client.init(config.account, config.password, String(config.uid), config.host).catch((error) => {
    console.error("SCBBS WS 初始化失败:", error);
  });

  // const url = `ws://127.0.0.1:${process.env?.port || 17117}`;
  console.log("[SCBBS cbp env]", {
    ALEMON_DIRECT_SOCK: process.env.__ALEMON_DIRECT_SOCK || "",
    ALEMON_IPC: process.env.__ALEMON_IPC || "",
    hasProcessSend: typeof process.send === "function",
    port: process.env.port || "",
    cwd: process.cwd(),
  });
  const url = `ws://127.0.0.1:${process.env?.port || 17117}`;
  const cbp = cbpPlatform(url);

  console.log(client.isConnected());


  client.on("chatMessage", async (payload: OriginalMessageContent) => {
    console.log('master_id.includes(payload.author.id)', master_id.includes(String(payload.author.id)));

    console.log("[WS chatMessage]", payload);
    const userId = String(payload.author.id);
    const botId = String(payload.toUser?.id || config.uid || "");
    const replyId =
      payload.content.find((content) => content.type === "reply")?.data
        ?.replyId;
    const messageText = payload.content
      .filter((content) => content.type === "text")
      .map((content) => content.data.text || "")
      .join("")
      .trim();

    const e: PrivateEventMessageCreate = FormatEvent.create(
      "private.message.create",
    )
      .addPlatform({
        Platform: platform,
        value: payload,
        BotId: botId,
      })
      .addUser({
        UserId: userId,
        UserName: payload.author.nickname,
        UserKey: userId,
        UserAvatar: payload.author.headImg,
        IsMaster: master_id.includes(userId),
        IsBot: false,
      })
      .addMessage({
        MessageId: String(payload.id),
        ReplyId: replyId,
      })
      .addText({
        MessageText: messageText,
      })
      .addMedia({
        MessageMedia: [],
      })
      .addOpen({
        OpenId: userId,
      })
      .add({
        tag: "private.message.create",
        replyId,
      }).value as PrivateEventMessageCreate;

    Object.assign(e, {
      IsPrivate: true,
      IsAtMe: false,
      SpaceId: userId,
    });

    console.log("[SCBBS formatted event]", {
      name: e.name,
      Platform: e.Platform,
      BotId: e.BotId,
      UserId: e.UserId,
      MessageId: e.MessageId,
      MessageText: e.MessageText,
      replyId: e.replyId,
      _tag: e["_tag"],
    });

    cbp.send(e);
    console.log("[SCBBS cbp.send] dispatched", {
      MessageId: e.MessageId,
      MessageText: e.MessageText,
    });
  });

  const onactions = async (data: any, consume: any) => {

    switch (data.action) {
      case "message.send": {
        const toUserId = data.payload.event.UserId; // 接收用户ID
        const message = data.payload.params.format as DataEnums[]; // 消息内容
        const msg = await formatMessageContent(message)
        const sendPayload = {
          toUserId: Number(toUserId),
          data: msg.filter((item): item is Exclude<typeof item, null> => item !== null),
        };

        console.log("[SCBBS message.send] about to send", {
          toUserId,
          rawFormat: message,
          payload: sendPayload,
        });

        const res = await sendMessage(sendPayload)
          .then((res) => {
            return createResult(ResultCode.Ok, data.action, res)
          }).catch((err) => {
            return createResult(ResultCode.Fail, data.action, err);
          })

        return consume([res])
      }
    }
  };

  cbp.onactions((data, consume) => void onactions(data, consume));

  const onapis = async (data: any, consume: any) => {
    const key = data.payload?.key as keyof API;

    if (client[key]) {
      const params = data.payload.params;
      if (typeof client[key] === "function") {
        const res = await (client[key] as (...args: any[]) => any)(...params);
        consume([createResult(ResultCode.Ok, "请求完成", res)]);
      } else {
        consume([
          createResult(ResultCode.Fail, "未知请求，请尝试升级版本", null),
        ]);
      }
    } else if (apiInstance[key] && typeof apiInstance[key] === "function") {

      const res = await (apiInstance[key] as (...args: any[]) => any)(...data.payload.params);
      consume([createResult(ResultCode.Ok, "请求完成", res)]);

    } else {
      consume([
        createResult(ResultCode.Fail, "未知请求，请尝试升级版本", null),
      ]);

    }
  };
  cbp.onapis((data, consume) => void onapis(data, consume));
};

export default definePlatform({ main });
