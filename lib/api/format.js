import { uploadImageToR2 } from './message.js';

const formatMessageContent = async (content) => {
    const formattedContent = await Promise.all(content.map(async (item) => {
        console.log("[scbbs]消息类型", item.type);
        if (item.type === "Text") {
            return {
                type: "text",
                data: {
                    text: item.value || "",
                },
            };
        }
        if (item.type === "Mention" || item.type === "At") {
            const targetId = item.value ?? item.options?.userId;
            if (targetId == null || targetId === "")
                return null;
            const qq = String(targetId);
            const name = item.options?.name;
            return {
                type: "at",
                data: {
                    qq,
                    id: Number(qq) || qq,
                    ...(name != null && name !== "" ? { name: String(name) } : {}),
                },
            };
        }
        if (item.type === "Image" ||
            item.type === "ImageFile" ||
            item.type === "ImageURL") {
            try {
                const response = await uploadImageToR2(item.value);
                return {
                    type: "image",
                    data: {
                        url: response || "",
                    },
                };
            }
            catch (error) {
                console.error("上传图片文件失败:", error?.message || error);
                return null;
            }
        }
        if (item.type === "Video" || item.type === "VideoURL") {
            return {
                type: "video",
                data: {
                    url: item.value || "",
                },
            };
        }
        if (item.type === "Audio" || item.type === "Voice") {
            return {
                type: "audio",
                data: {
                    url: item.value || "",
                },
            };
        }
        if (item.type === "File" || item.type === "Attachment") {
            return {
                type: "file",
                data: {
                    url: item.value || "",
                    name: item.options?.name,
                },
            };
        }
        return null;
    }));
    console.log("处理后消息体", formattedContent);
    return formattedContent;
};

export { formatMessageContent };
