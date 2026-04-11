import {
  cbpPlatform,
  createResult,
  DataEnums,
  definePlatform,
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
    console.log("API getMessage", messageId);

    const res = await getMessage(messageId);
    res.data.data["message"] = res.data.data.content;
    return res.data.data;
  };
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
  const value = getConfigValue().scbbs || {};
  const master_id = value.master_id || [];
  console.log("master_id", master_id);

  client.init(config.account, config.password, String(config.uid), config.host);
  botConfig.serverUrl = config.serverUrl ?? "https://m.suancaixianyu.cn/api";
  // const url = `ws://127.0.0.1:${process.env?.port || 17117}`;
  const cbp = cbpPlatform();

  console.log(client.isConnected());

  client.on("chatMessage", async (payload: OriginalMessageContent) => {
    console.log(
      "master_id.includes(payload.author.id)",
      master_id.includes(String(payload.author.id)),
    );

    console.log("[WS chatMessage]", payload);
    const e: PrivateEventMessageCreate = {
      name: "private.message.create",
      Name: "private.message.create",
      Platform: platform,
      IsMaster: master_id.includes(String(payload.author.id)),
      IsBot: false,
      UserId: String(payload.author.id),
      UserName: payload.author.nickname,
      UserKey: String(payload.author.id),
      UserAvatar: payload.author.headImg,
      MessageId: String(payload.id),
      MessageText: payload.content
        .filter((content) => content.type === "text")
        .map((content) => content.data.text)
        .join(""),
      CreateAt: new Date(payload.createdAt).getTime(),
      replyId: String(
        payload.content.find((content) => content.type === "reply")?.data
          ?.replyId || "",
      ),
      tag: "private.message.create",
      OpenId: "",
      value: payload,
    };
    cbp.send(e);
  });

  const onactions = async (data: any, consume: any) => {
    switch (data.action) {
      case "message.send": {
        const toUserId = data.payload.event.UserId; // 接收用户ID
        const message = data.payload.params.format as DataEnums[]; // 消息内容
        const msg = await formatMessageContent(message);
        const res = await sendMessage({
          toUserId: Number(toUserId),
          data: msg.filter(
            (item): item is Exclude<typeof item, null> => item !== null,
          ),
        })
          .then((res) => {
            return createResult(ResultCode.Ok, data.action, res);
          })
          .catch((err) => {
            return createResult(ResultCode.Fail, data.action, err);
          });

        return consume([res]);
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
      const res = await (apiInstance[key] as (...args: any[]) => any)(
        ...data.payload.params,
      );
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
