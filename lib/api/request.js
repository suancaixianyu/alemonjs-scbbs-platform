import axios from 'axios';

function getBotConfig() {
    let token = '';
    let baseURL = '';
    let uploadUrl = '';
    return {
        get token() {
            return token;
        },
        set token(value) {
            token = value;
        },
        get serverUrl() {
            return baseURL;
        },
        set serverUrl(value) {
            baseURL = value;
        },
        get uploadUrl() {
            return uploadUrl;
        },
        set uploadUrl(value) {
            uploadUrl = value;
        }
    };
}
const botConfig = getBotConfig();
const apiClient = axios.create({
    timeout: 600000,
    headers: {
        "Content-Type": "application/json",
    },
});
apiClient.interceptors.request.use(async (config) => {
    config.baseURL = botConfig.serverUrl;
    config.headers.Authorization = `Bearer ${botConfig.token}`;
    return config;
}, (error) => {
    return Promise.reject(error);
});
apiClient.interceptors.response.use((response) => {
    return response;
}, (error) => {
    const { response } = error;
    const customError = error;
    if (response) {
        const responseData = response.data;
        customError.msg = responseData.message || responseData.msg || "未知错误";
        customError.duplicates = responseData.duplicates || [];
        customError.status = response.status;
    }
    else {
        customError.msg = "服务器无响应";
        customError.status = 500;
    }
    return Promise.reject(customError);
});

export { apiClient, botConfig };
