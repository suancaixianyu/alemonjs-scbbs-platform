const createAudioContent = (source, metadata = {}) => {
    const url = typeof source === "string" ? source.trim() : "";
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        throw new Error("语音发送需要有效的 HTTP(S) 音频链接。");
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("语音发送仅支持 HTTP(S) 音频链接，请先上传本地文件或 Base64 音频。");
    }
    if (metadata.duration !== undefined && (typeof metadata.duration !== "number" || !Number.isFinite(metadata.duration) || metadata.duration < 0)) {
        throw new Error("音频时长必须是有效的非负秒数。");
    }
    return {
        type: "audio",
        data: {
            url,
            ...(typeof metadata.name === "string" && metadata.name.trim() ? { name: metadata.name.trim() } : {}),
            ...(metadata.duration !== undefined ? { duration: metadata.duration } : {}),
        },
    };
};

export { createAudioContent };
