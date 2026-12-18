/* ===================================================
 * hooks/useAuth.ts
 * [保護] 認証状態を管理するカスタムフック
 * AuthContext を参照し、アプリ全体で単一の認証状態を共有する。
 * =================================================== */

import { useContext } from "react";
import { AuthContext, type AuthContextValue } from "../components/internal/authContextDef";

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
