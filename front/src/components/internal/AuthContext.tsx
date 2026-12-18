/* ===================================================
 * components/internal/AuthContext.tsx
 * [保護] アプリ全体で認証状態と動画一覧更新シグナルを共有する Provider
 * =================================================== */

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { User } from "../../types";
import { ApiError, authService, type RegisterInput } from "../../services/api";
import { AuthContext } from "./authContextDef";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [videosVersion, setVideosVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    authService
      .me()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      try {
        const loggedInUser = await authService.login(username, password);
        setUser(loggedInUser);
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const register = useCallback(
    async (
      input: RegisterInput,
    ): Promise<
      | { success: true }
      | { success: false; message: string; fieldErrors?: Record<string, string> }
    > => {
      try {
        const registeredUser = await authService.register(input);
        setUser(registeredUser as User);
        return { success: true };
      } catch (e) {
        if (e instanceof ApiError) {
          const fieldErrors: Record<string, string> = {};
          if (e.details) {
            for (const d of e.details) {
              if (d.field && d.message) fieldErrors[d.field] = d.message;
            }
          }

          const message =
            e.status === 409
              ? "このユーザー名はすでに使われています"
              : e.status === 400
                ? "入力内容を確認してください"
                : "登録に失敗しました";

          return { success: false, message, fieldErrors };
        }
        return { success: false, message: "サーバーに接続できませんでした" };
      }
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout();
    } catch {
      // エラーでも状態はクリアする
    } finally {
      setUser(null);
    }
  }, []);

  const notifyVideosChanged = useCallback(() => {
    setVideosVersion((v) => v + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoggedIn: user !== null,
        loading,
        login,
        register,
        logout,
        videosVersion,
        notifyVideosChanged,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
