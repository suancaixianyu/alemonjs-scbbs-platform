import { definePlatform, getConfigValue, cbpPlatform, FormatEvent, createResult, ResultCode } from 'alemonjs';
import { wsService } from './wsService.js';
import { formatMessageContent } from './api/format.js';
import { sendMessage, getMessage } from './api/message.js';
import { botConfig } from './api/request.js';

const platform = "scbbs";
class API {
    getMessage = async (messageId) => {
        console.log('API getMessage', messageId);
        const res = await getMessage(messageId);
        res.data.data['message'] = res.data.data.content;
        return res.data.data;
    };
}
const apiInstance = new API();
const getBotConfig = () => {
    const value = getConfigValue() || {};
    return value[platform] || {};
};
const main = () => {
    const config = getBotConfig();
    const value = getConfigValue() || {};
    const master_id = config.master_id || value.master_id || [];
    console.log('master_id', master_id);
    botConfig.serverUrl = config.serverUrl;
    botConfig.uploadUrl = config.uploadUrl;
    void wsService.init(config.account, config.password, String(config.uid), config.host).catch((error) => {
        console.error("SCBBS WS 初始化失败:", error);
    });
    console.log("[SCBBS cbp env]", {
        ALEMON_DIRECT_SOCK: process.env.__ALEMON_DIRECT_SOCK || "",
        ALEMON_IPC: process.env.__ALEMON_IPC || "",
        hasProcessSend: typeof process.send === "function",
        port: process.env.port || "",
        cwd: process.cwd(),
    });
    const url = `ws://127.0.0.1:${process.env?.port || 17117}`;
    const cbp = cbpPlatform(url);
    console.log(wsService.isConnected());
    wsService.on("chatMessage", async (payload) => {
        console.log('master_id.includes(payload.author.id)', master_id.includes(String(payload.author.id)));
        console.log("[WS chatMessage]", payload);
        const userId = String(payload.author.id);
        const botId = String(payload.toUser?.id || config.uid || "");
        const replyId = payload.content.find((content) => content.type === "reply")?.data
            ?.replyId;
        const messageText = payload.content
            .filter((content) => content.type === "text")
            .map((content) => content.data.text || "")
            .join("")
            .trim();
        const e = FormatEvent.create("private.message.create")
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
        }).value;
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
    const onactions = async (data, consume) => {
        switch (data.action) {
            case "message.send": {
                const toUserId = data.payload.event.UserId;
                const message = data.payload.params.format;
                const msg = await formatMessageContent(message);
                const sendPayload = {
                    toUserId: Number(toUserId),
                    data: msg.filter((item) => item !== null),
                };
                console.log("[SCBBS message.send] about to send", {
                    toUserId,
                    rawFormat: message,
                    payload: sendPayload,
                });
                const res = await sendMessage(sendPayload)
                    .then((res) => {
                    return createResult(ResultCode.Ok, data.action, res);
                }).catch((err) => {
                    return createResult(ResultCode.Fail, data.action, err);
                });
                return consume([res]);
            }
        }
    };
    cbp.onactions((data, consume) => void onactions(data, consume));
    const onapis = async (data, consume) => {
        const key = data.payload?.key;
        if (wsService[key]) {
            const params = data.payload.params;
            if (typeof wsService[key] === "function") {
                const res = await wsService[key](...params);
                consume([createResult(ResultCode.Ok, "请求完成", res)]);
            }
            else {
                consume([
                    createResult(ResultCode.Fail, "未知请求，请尝试升级版本", null),
                ]);
            }
        }
        else if (apiInstance[key] && typeof apiInstance[key] === "function") {
            const res = await apiInstance[key](...data.payload.params);
            consume([createResult(ResultCode.Ok, "请求完成", res)]);
        }
        else {
            consume([
                createResult(ResultCode.Fail, "未知请求，请尝试升级版本", null),
            ]);
        }
    };
    cbp.onapis((data, consume) => void onapis(data, consume));
};
var index = definePlatform({ main });

export { API, index as default, platform };
