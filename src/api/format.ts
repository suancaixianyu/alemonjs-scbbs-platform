import { DataEnums } from "alemonjs";
import { Content } from "../types";
import { uploadImageToR2 } from "./message";
import { createAudioContent } from "./audio";
import { createFileContent } from "./file";

export const formatMessageContent = async (
  content: DataEnums[],
): Promise<(Content | null)[]> => {
  const formattedContent = await Promise.all(
    content.map(async (item): Promise<Content | null> => {
      const type = String(item.type);
      console.log("[scbbs]消息类型", item.type);

      if (item.type === "Text") {
        return {
          type: "text",
          data: {
            text: (item as any).value || "",
          },
        };
      }

      // 群聊 @ 用户：后端格式 { type: "at", data: { qq, name } }
      if (type === "Mention" || type === "At") {
        const targetId = (item as any).value ?? (item as any).options?.userId;
        if (targetId == null || targetId === "") return null;
        const qq = String(targetId);
        const name = (item as any).options?.name;
        return {
          type: "at",
          data: {
            qq,
            // 兼容旧字段
            id: Number(qq) || qq,
            ...(name != null && name !== "" ? { name: String(name) } : {}),
          },
        };
      }

      if (
        item.type === "Image" ||
        item.type === "ImageFile" ||
        item.type === "ImageURL"
      ) {
        try {
          const response = await uploadImageToR2((item as any).value);
          return {
            type: "image",
            data: {
              url: response || "",
            },
          };
        } catch (error: any) {
          console.error("上传图片文件失败:", error?.message || error);
          return null;
        }
      }

      if (type === "Video" || type === "VideoURL") {
        return {
          type: "video",
          data: {
            url: (item as any).value || "",
          },
        };
      }

      if (["Audio", "Voice", "AudioURL"].includes(String(item.type))) {
        return createAudioContent((item as any).value, (item as any).options);
      }

      if (type === "File" || type === "Attachment") {
        return createFileContent((item as any).value, (item as any).options);
      }

      return null;
    }),
  );

  console.log("处理后消息体", formattedContent);
  return formattedContent;
};
