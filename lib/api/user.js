import { apiClient } from './request.js';

const getUserInfo = () => {
    return apiClient.get(`/user/info`);
};
const getUser = (uid) => {
    return apiClient.get(`/user/${uid}`);
};

export { getUser, getUserInfo };
