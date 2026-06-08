export declare const login: (data: {
    account: string;
    password: string;
}) => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const getUserInfo: () => Promise<import("axios").AxiosResponse<any, any, {}>>;
export declare const getUser: (uid: number) => Promise<import("axios").AxiosResponse<any, any, {}>>;
