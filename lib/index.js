import { definePlatform, getConfigValue, cbpPlatform, createResult, ResultCode } from 'alemonjs';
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
    const cbp = cbpPlatform();
    console.log(wsService.isConnected());
    wsService.on("chatMessage", async (payload) => {
        console.log('master_id.includes(payload.author.id)', master_id.includes(String(payload.author.id)));
        console.log("[WS chatMessage]", payload);
        const e = {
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
            replyId: String(payload.content.find((content) => content.type === "reply")?.data?.replyId || ""),
            tag: "private.message.create",
            OpenId: "",
            value: payload,
        };
        cbp.send(e);
    });
    const onactions = async (data, consume) => {
        switch (data.action) {
            case "message.send": {
                const toUserId = data.payload.event.UserId;
                const message = data.payload.params.format;
                const msg = await formatMessageContent(message);
                const res = await sendMessage({ toUserId: Number(toUserId), data: msg.filter((item) => item !== null) })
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
