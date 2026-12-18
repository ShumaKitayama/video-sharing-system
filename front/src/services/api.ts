/* ===================================================
 * services/api.ts
 * [保護] API通信サービス層
 * バックエンドの実エンドポイントを呼び出す。
 * フック層（hooks/）はこのサービスだけを使い、
 * fetch を直接書かない。
 * =================================================== */

import type {
  Video,
  Comment,
  User,
  PublicUserProfile,
  VideoQueryParams,
  PaginatedResponse,
  PaginationMeta,
} from "../types";
import { API_BASE_URL, endpoints } from "../api/endpoints";

// -------------------------------------------------------
// 共通エラークラス
// -------------------------------------------------------

/** APIエラー情報を保持するクラス */
export class ApiError extends Error {
  status: number;
  code: string;
  details?: { field: string; message: string }[];

  constructor(
    status: number,
    code: string,
    details?: { field: string; message: string }[],
  ) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// -------------------------------------------------------
// 共通 fetch ラッパー
// -------------------------------------------------------

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...headers,
      ...init.headers,
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? "INTERNAL_ERROR",
      body?.error?.details,
    );
  }

  return body as T;
}

/**
 * 単一リソース/データ取得用の共通関数。
 * - credentials: "include" でCookieを自動送信
 * - 204 No Content は undefined を返す
 * - エラー時は ApiError をスローする
 */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const body = await requestJson<{ data?: T } | undefined>(path, init);
  return (body?.data as T) ?? (undefined as T);
}

/**
 * ページネーション付き一覧取得用の共通関数。
 */
export async function apiFetchPaginated<T>(
  path: string,
  init: RequestInit = {},
): Promise<PaginatedResponse<T>> {
  const body = await requestJson<{ data?: T[]; meta?: PaginationMeta }>(
    path,
    init,
  );
  return {
    data: (body?.data ?? []) as T[],
    meta: body?.meta ?? { page: 1, per_page: 20, total: 0, total_pages: 0 },
  };
}

// -------------------------------------------------------
// 認証サービス
// -------------------------------------------------------

export interface RegisterInput {
  username: string;
  display_name: string;
  password: string;
}

export interface AuthUserPayload {
  id: string;
  username: string;
  display_name: string;
  role: "student" | "teacher";
}

export const authService = {
  /** 現在のログインユーザーを取得する（未ログイン時は null） */
  async me(): Promise<User | null> {
    try {
      return await apiFetch<User>(endpoints.auth.me);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      return null;
    }
  },

  /** ユーザー名とパスワードでログインする */
  async login(username: string, password: string): Promise<User> {
    const res = await apiFetch<{ user: User }>(endpoints.auth.login, {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    return res.user;
  },

  /** 新規アカウント登録（生徒ロール固定） */
  async register(input: RegisterInput): Promise<AuthUserPayload> {
    const res = await apiFetch<{ user: AuthUserPayload }>(
      endpoints.auth.register,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
    return res.user;
  },

  /** ログアウトする */
  async logout(): Promise<void> {
    await apiFetch<void>(endpoints.auth.logout, { method: "POST" });
  },
};

// -------------------------------------------------------
// アップロードサービス
// -------------------------------------------------------

export interface PresignResponse {
  provider: "r2" | "blob" | "local";
  upload_url?: string;
  public_url?: string;
}

export const uploadService = {
  /** 短命アップロードトークンを取得する */
  async issueToken(): Promise<string> {
    const res = await apiFetch<{ token: string }>(endpoints.uploads.token, {
      method: "POST",
    });
    if (!res?.token) throw new Error("TOKEN");
    return res.token;
  },

  /** 署名付きアップロード先情報を取得する */
  async presign(
    uploadToken: string,
    kind: "video" | "thumbnail",
    contentType: string,
  ): Promise<PresignResponse> {
    return apiFetch<PresignResponse>(endpoints.uploads.presign, {
      method: "POST",
      headers: { "X-Upload-Token": uploadToken },
      body: JSON.stringify({ kind, content_type: contentType }),
    });
  },
};

// -------------------------------------------------------
// 動画サービス
// -------------------------------------------------------

export interface RegisterRemoteVideoInput {
  blobUrl: string;
  thumbnailUrl?: string;
  title: string;
  description: string;
  contentType: string;
  durationSeconds: number | null;
}

export const videoService = {
  /** 動画一覧を取得する（ページング・検索・ソート対応） */
  async getVideos(params?: VideoQueryParams): Promise<PaginatedResponse<Video>> {
    const query = new URLSearchParams();
    if (params?.page) query.set("page", String(params.page));
    if (params?.per_page) query.set("per_page", String(params.per_page));
    if (params?.q) query.set("q", params.q);
    if (params?.sort) query.set("sort", params.sort);
    if (params?.uploader_id) query.set("uploader_id", params.uploader_id);
    if (params?.status) query.set("status", params.status);

    const qs = query.toString();
    const url = `${endpoints.videos.list}${qs ? `?${qs}` : ""}`;
    return apiFetchPaginated<Video>(url);
  },

  /** 動画詳細を取得する */
  async getVideoById(id: string): Promise<Video | null> {
    try {
      return await apiFetch<Video>(endpoints.videos.detail(id));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  /** 自分の動画一覧を取得する（ログイン必須） */
  async getMyVideos(): Promise<PaginatedResponse<Video>> {
    return apiFetchPaginated<Video>(endpoints.videos.myVideos);
  },

  /** 直接アップロード済み動画を DB 登録する */
  async registerRemoteVideo(
    uploadToken: string,
    input: RegisterRemoteVideoInput,
  ): Promise<{ id: string; title: string; status: string }> {
    return apiFetch<{ id: string; title: string; status: string }>(
      endpoints.videos.create,
      {
        method: "POST",
        headers: { "X-Upload-Token": uploadToken },
        body: JSON.stringify({
          blob_url: input.blobUrl,
          thumbnail_url: input.thumbnailUrl,
          title: input.title,
          description: input.description,
          content_type: input.contentType,
          duration_seconds:
            input.durationSeconds != null ? input.durationSeconds : undefined,
        }),
      },
    );
  },

  /** 動画メタデータ・ステータスを更新する */
  async updateVideo(
    id: string,
    patch: { title?: string; description?: string; status?: "published" | "hidden" },
  ): Promise<Video> {
    return apiFetch<Video>(endpoints.videos.update(id), {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  /** 動画を削除する（ログイン必須、投稿者本人または先生） */
  async deleteVideo(id: string): Promise<void> {
    await apiFetch<void>(endpoints.videos.delete(id), { method: "DELETE" });
  },
};

// -------------------------------------------------------
// コメントサービス
// -------------------------------------------------------

export const commentService = {
  /** コメント一覧を取得する */
  async getComments(videoId: string): Promise<Comment[]> {
    try {
      const res = await apiFetchPaginated<Comment>(
        endpoints.comments.list(videoId),
      );
      return res.data;
    } catch {
      return [];
    }
  },

  /** コメントを投稿する（ログイン必須） */
  async postComment(videoId: string, body: string): Promise<Comment> {
    return apiFetch<Comment>(endpoints.comments.create(videoId), {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  },

  /** コメントを削除する（ログイン必須） */
  async deleteComment(commentId: string): Promise<void> {
    await apiFetch<void>(endpoints.comments.delete(commentId), {
      method: "DELETE",
    });
  },
};

// -------------------------------------------------------
// いいねサービス
// -------------------------------------------------------

export const likeService = {
  /** 自分がいいね済みかどうかを取得する（ログイン必須） */
  async getLikeStatus(videoId: string): Promise<boolean> {
    try {
      const data = await apiFetch<{ liked?: boolean }>(
        endpoints.likes.status(videoId),
      );
      return Boolean(data?.liked);
    } catch {
      return false;
    }
  },

  /** いいねを追加する（冪等）。{ liked, like_count } を返す */
  async addLike(videoId: string): Promise<{ liked: boolean; like_count: number }> {
    return apiFetch<{ liked: boolean; like_count: number }>(
      endpoints.likes.add(videoId),
      { method: "PUT" },
    );
  },

  /** いいねを解除する（冪等）。{ liked, like_count } を返す */
  async removeLike(videoId: string): Promise<{ liked: boolean; like_count: number }> {
    return apiFetch<{ liked: boolean; like_count: number }>(
      endpoints.likes.remove(videoId),
      { method: "DELETE" },
    );
  },
};

// -------------------------------------------------------
// ユーザー・管理サービス
// -------------------------------------------------------

export interface AdminUser extends User {
  is_active: boolean;
  created_at?: string;
}

export const userService = {
  /** 公開プロフィールを取得する */
  async getPublicProfile(id: string): Promise<PublicUserProfile | null> {
    try {
      return await apiFetch<PublicUserProfile>(endpoints.users.profile(id));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  /** ユーザー一覧を取得する（先生専用） */
  async listUsers(params?: {
    page?: number;
    per_page?: number;
    q?: string;
  }): Promise<PaginatedResponse<AdminUser>> {
    const query = new URLSearchParams();
    if (params?.page) query.set("page", String(params.page));
    if (params?.per_page) query.set("per_page", String(params.per_page));
    if (params?.q) query.set("q", params.q);
    const qs = query.toString();
    return apiFetchPaginated<AdminUser>(
      `${endpoints.users.list}${qs ? `?${qs}` : ""}`,
    );
  },

  /** ユーザーを更新する（有効/無効切り替え等） */
  async patchUser(
    id: string,
    patch: { is_active?: boolean; display_name?: string },
  ): Promise<AdminUser> {
    return apiFetch<AdminUser>(endpoints.users.detail(id), {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
};
