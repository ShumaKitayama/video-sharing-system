/* ===================================================
 * components/internal/authContextDef.ts
 * [保護] AuthContext の型と Context オブジェクト定義
 * =================================================== */

import { createContext } from "react";
import type { User } from "../../types";
import type { RegisterInput } from "../../services/api";

export interface AuthContextValue {
  user: User | null;
  isLoggedIn: boolean;
  loading: boolean;
  login: (username: string, password: string) => Promise<boolean>;
  register: (
    input: RegisterInput,
  ) => Promise<
    | { success: true }
    | { success: false; message: string; fieldErrors?: Record<string, string> }
  >;
  logout: () => Promise<void>;
  videosVersion: number;
  notifyVideosChanged: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
