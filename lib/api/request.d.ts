declare const botConfig: {
    token: string;
    serverUrl: string;
    uploadUrl: string;
};
declare const apiClient: import("axios").AxiosInstance;
export { apiClient, botConfig };
