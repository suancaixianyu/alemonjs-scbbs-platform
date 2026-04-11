import { uploadImageToR2 } from './message.js';

const formatMessageContent = async (content) => {
    const formattedContent = await Promise.all(content.map(async (item) => {
        console.log('[scbbs]消息类型', item.type);
        if (item.type === "Text") {
            return {
                type: "text",
                data: {
                    text: item.value || "",
                },
            };
        }
        if (item.type === "Image" || item.type === "ImageFile" || item.type === "ImageURL") {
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
                console.error("上传图片文件失败:", error.message);
                return null;
            }
        }
        return null;
    }));
    console.log('处理后消息体', formattedContent);
    return formattedContent;
};

export { formatMessageContent };
