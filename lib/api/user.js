import { apiClient } from './request.js';

const login = (data) => {
    return apiClient.post(`/user/login`, data);
};
const getUserInfo = () => {
    return apiClient.get(`/user/info`);
};
const getUser = (uid) => {
    return apiClient.get(`/user/${uid}`);
};

export { getUser, getUserInfo, login };
