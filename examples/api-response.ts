/** 用户列表接口响应 */
export interface Root {
  code: number; // 0 表示成功
  message: string;
  data: Data;
}

export interface Data {
  total: number;
  items: Item[];
}

export interface Item {
  id: number;
  name: string;
  email: string | null;
  roles: string[];
  profile: Profile;
}

export interface Profile {
  avatar: string;
  bio?: string; // 个人简介
}
