/* ===================================================
 * hooks/useVideoUpload.ts
 * [保護] 動画アップロードを抽象化するカスタムフック
 *
 * 1. /api/v1/uploads/token で短命アップロードトークンを取得
 * 2. /api/v1/uploads/presign でアップロード先プロバイダを確認
 *    - r2   : Cloudflare R2 署名付き PUT URL へ直接アップロード（動画＋軽量サムネイル）
 *    - blob : @vercel/blob へ直接アップロード
 *    - local: ローカル Go API へ multipart ストリーム送信
 * =================================================== */

import { useState, useCallback } from "react";
import { upload } from "@vercel/blob/client";
import {
  API_BASE_URL,
  API_DIRECT_BASE_URL,
  endpoints,
} from "../api/endpoints";
import { uploadService, videoService } from "../services/api";
import { useAuth } from "./useAuth";

/**
 * アップロードできる動画の最大サイズ（MB）。サーバー側 storage.MaxVideoBytes と同じ値にする。
 */
export const MAX_VIDEO_MB = 30;

interface VideoMetadataResult {
  durationSeconds: number | null;
  thumbnailBlob: Blob | null;
}

/** ローカルファイルから再生時間（秒）と先頭フレームの軽量サムネイルを生成する */
function extractVideoMetadata(file: File): Promise<VideoMetadataResult> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (result: VideoMetadataResult) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };

    const timer = window.setTimeout(
      () => finish({ durationSeconds: null, thumbnailBlob: null }),
      4000,
    );

    const captureThumbnail = (durationSeconds: number | null) => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          window.clearTimeout(timer);
          finish({ durationSeconds, thumbnailBlob: null });
          return;
        }
        const maxWidth = 480;
        const scale = Math.min(1, maxWidth / vw);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          window.clearTimeout(timer);
          finish({ durationSeconds, thumbnailBlob: null });
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            window.clearTimeout(timer);
            finish({ durationSeconds, thumbnailBlob: blob });
          },
          "image/jpeg",
          0.75,
        );
      } catch {
        window.clearTimeout(timer);
        finish({ durationSeconds, thumbnailBlob: null });
      }
    };

    video.onloadeddata = () => {
      const seconds = Math.floor(video.duration);
      const durationSeconds =
        Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
      captureThumbnail(durationSeconds);
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      finish({ durationSeconds: null, thumbnailBlob: null });
    };

    video.src = url;
  });
}

interface UploadedVideo {
  id: string;
  title: string;
  status: string;
}

interface UseVideoUploadResult {
  uploading: boolean;
  progress: number;
  error: string | null;
  uploadVideo: (
    file: File,
    title: string,
    description: string,
  ) => Promise<UploadedVideo | null>;
  reset: () => void;
}

function putFileWithProgress(
  uploadUrl: string,
  body: Blob,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    if (onProgress) {
      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable) {
          onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
        }
      });
    }
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`アップロードに失敗しました (${xhr.status})`));
      }
    });
    xhr.addEventListener("error", () => {
      reject(new Error("ネットワークエラーが発生しました"));
    });
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.send(body);
  });
}

export function useVideoUpload(): UseVideoUploadResult {
  const { notifyVideosChanged } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const uploadVideo = useCallback(
    async (
      file: File,
      title: string,
      description: string,
    ): Promise<UploadedVideo | null> => {
      const allowedTypes = ["video/mp4", "video/webm"];
      if (!allowedTypes.includes(file.type)) {
        setError("MP4またはWebM形式の動画ファイルを選択してください");
        return null;
      }
      if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
        setError(
          `ファイルサイズは${MAX_VIDEO_MB}MB以下にしてください（10〜15秒くらいの動画がおすすめ）`,
        );
        return null;
      }
      if (!title.trim() || title.length > 80) {
        setError("タイトルは1〜80文字で入力してください");
        return null;
      }
      if (description.length > 1000) {
        setError("説明は1000文字以下で入力してください");
        return null;
      }

      setUploading(true);
      setError(null);
      setProgress(0);

      const { durationSeconds, thumbnailBlob } =
        await extractVideoMetadata(file);
      const ext = file.type === "video/webm" ? "webm" : "mp4";

      try {
        const uploadToken = await uploadService.issueToken();
        const presign = await uploadService.presign(
          uploadToken,
          "video",
          file.type,
        );

        let created: UploadedVideo;

        if (presign.provider === "r2" && presign.upload_url && presign.public_url) {
          await putFileWithProgress(
            presign.upload_url,
            file,
            file.type,
            (p) => setProgress(p),
          );

          let thumbnailUrl: string | undefined;
          if (thumbnailBlob) {
            const thumbPresign = await uploadService.presign(
              uploadToken,
              "thumbnail",
              thumbnailBlob.type || "image/jpeg",
            );
            if (thumbPresign.upload_url && thumbPresign.public_url) {
              await putFileWithProgress(
                thumbPresign.upload_url,
                thumbnailBlob,
                thumbnailBlob.type || "image/jpeg",
              );
              thumbnailUrl = thumbPresign.public_url;
            }
          }

          created = await videoService.registerRemoteVideo(uploadToken, {
            blobUrl: presign.public_url,
            thumbnailUrl,
            title: title.trim(),
            description,
            contentType: file.type,
            durationSeconds,
          });
        } else if (presign.provider === "blob") {
          const pathname = `${crypto.randomUUID()}.${ext}`;
          const blob = await upload(pathname, file, {
            access: "public",
            contentType: file.type,
            multipart: true,
            handleUploadUrl: `${API_BASE_URL}${endpoints.uploads.blob}`,
            clientPayload: uploadToken,
            onUploadProgress: (event) => {
              setProgress(Math.min(99, Math.round(event.percentage)));
            },
          });

          created = await videoService.registerRemoteVideo(uploadToken, {
            blobUrl: blob.url,
            title: title.trim(),
            description,
            contentType: file.type,
            durationSeconds,
          });
        } else {
          created = await uploadMultipart(uploadToken, file, {
            title: title.trim(),
            description,
            durationSeconds,
            onProgress: (p) => setProgress(p),
          });
        }

        setProgress(100);
        setUploading(false);
        notifyVideosChanged();
        return created;
      } catch (err) {
        setUploading(false);
        const message = err instanceof Error ? err.message : "";
        if (message === "AUTH") {
          setError("ログインが必要です。再度ログインしてからお試しください");
        } else if (message === "TOKEN") {
          setError("アップロードトークンの取得に失敗しました");
        } else if (message) {
          setError(message);
        } else {
          setError("アップロードに失敗しました");
        }
        return null;
      }
    },
    [notifyVideosChanged],
  );

  const reset = useCallback(() => {
    setUploading(false);
    setProgress(0);
    setError(null);
  }, []);

  return { uploading, progress, error, uploadVideo, reset };
}

/** ローカル開発用: multipart アップロード（進捗付き XHR） */
function uploadMultipart(
  uploadToken: string,
  file: File,
  opts: {
    title: string;
    description: string;
    durationSeconds: number | null;
    onProgress: (percent: number) => void;
  },
): Promise<UploadedVideo> {
  return new Promise<UploadedVideo>((resolve, reject) => {
    const form = new FormData();
    // テキスト項目を先に送り、サーバー側で MultipartReader がストリーム読み取りしやすくする
    form.append("title", opts.title);
    form.append("description", opts.description);
    if (opts.durationSeconds != null) {
      form.append("duration_seconds", String(opts.durationSeconds));
    }
    form.append("file", file);

    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        opts.onProgress(Math.round((e.loaded / e.total) * 100));
      }
    });

    xhr.addEventListener("load", () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // レスポンスが JSON でない場合は body は null のまま
      }
      if (xhr.status === 201) {
        const data = (body as { data?: UploadedVideo } | null)?.data;
        if (data) {
          resolve(data);
        } else {
          reject(new Error("レスポンスの解析に失敗しました"));
        }
        return;
      }
      const msg =
        (body as { error?: { message?: string } } | null)?.error?.message ??
        "アップロードに失敗しました";
      reject(new Error(msg));
    });

    xhr.addEventListener("error", () => {
      reject(new Error("ネットワークエラーが発生しました"));
    });

    xhr.open("POST", `${API_DIRECT_BASE_URL}${endpoints.videos.create}`);
    xhr.setRequestHeader("X-Upload-Token", uploadToken);
    xhr.withCredentials = true;
    xhr.send(form);
  });
}
