import { apiClient as request } from "./request";

/** 登录社区账号 */
export const login = (data: { account: string; password: string }) => {
  return request.post(`/user/login`, data);
};

/** 获取当前登录信息 */
export const getUserInfo = () => {
  return request.get(`/user/info`);
};

/** 获取用户信息 */
export const getUser = (uid: number) => {
  return request.get(`/user/${uid}`);
};
