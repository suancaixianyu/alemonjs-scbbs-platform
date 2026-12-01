import { uploadImageToR2 } from './message.js';
import { createAudioContent } from './audio.js';
import { createFileContent } from './file.js';

const formatMessageContent = async (content) => {
    const formattedContent = await Promise.all(content.map(async (item) => {
        const type = String(item.type);
        console.log("[scbbs]消息类型", item.type);
        if (item.type === "Text") {
            return {
                type: "text",
                data: {
                    text: item.value || "",
                },
            };
        }
        if (type === "Mention" || type === "At") {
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
            const source = String(item.value || "").trim();
            if (!source)
                return null;
            try {
                const response = await uploadImageToR2(source);
                if (typeof response === "string" && response.trim()) {
                    return {
                        type: "image",
                        data: { url: response },
                    };
                }
            }
            catch (error) {
                console.error("上传图片文件失败:", error?.message || error);
            }
            if (/^https?:\/\//i.test(source)) {
                console.warn("图片转存失败，改为直接发送原始图片链接");
                return {
                    type: "image",
                    data: { url: source },
                };
            }
            return null;
        }
        if (type === "Video" || type === "VideoURL") {
            return {
                type: "video",
                data: {
                    url: item.value || "",
                },
            };
        }
        if (["Audio", "Voice", "AudioURL"].includes(String(item.type))) {
            return createAudioContent(item.value, item.options);
        }
        if (type === "File" || type === "Attachment") {
            return createFileContent(item.value, item.options);
        }
        return null;
    }));
    console.log("处理后消息体", formattedContent);
    return formattedContent;
};

export { formatMessageContent };
