import axios, { AxiosError, type AxiosResponse } from "axios";
import { Api, ErrorResponse } from "../types";

function getBotConfig() {
  let token = ''
  let baseURL = ''
  let uploadUrl = ''
  return {
    get token() {
      return token
    },
    set token(value: string) {
      token = value
    },
    get serverUrl() {
      return baseURL
    },
    set serverUrl(value: string) {
      baseURL = value
    },
    get uploadUrl() {
      return uploadUrl
    },
    set uploadUrl(value: string) {
      uploadUrl = value
    }
  }
}
const botConfig = getBotConfig();

const apiClient = axios.create({
  timeout: 600000, // 请求超时时间
  headers: {
    "Content-Type": "application/json",
  },
});


// 请求拦截器
apiClient.interceptors.request.use(
  async (config) => {

    // console.log('botConfig.token', botConfig.token, 'url', botConfig.serverUrl);
    // 设置目标服务器地址
    config.baseURL = botConfig.serverUrl;
    config.headers.Authorization = `Bearer ${botConfig.token}`
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// 响应拦截器
apiClient.interceptors.response.use(
  (response: AxiosResponse<Api>) => {
    return response;
  },
  (error: AxiosError) => {
    const { response } = error;
    const customError = error as ErrorResponse;
    if (response) {
      const responseData = response.data as {
        message?: string;
        msg?: string;
        duplicates?: any[];
      };
      customError.msg = responseData.message || responseData.msg || "未知错误";
      customError.duplicates = responseData.duplicates || [];
      customError.status = response.status;
    } else {
      customError.msg = "服务器无响应";
      customError.status = 500;
    }

    // 请求失败时触发的函数
    // console.log("Request failed:", error);
    return Promise.reject(customError);
  },
);


export { apiClient, botConfig };

