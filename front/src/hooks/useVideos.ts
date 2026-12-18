/* ===================================================
 * hooks/useVideos.ts
 * [保護] 動画一覧を取得するカスタムフック
 * =================================================== */

import { useState, useEffect, useCallback } from "react";
import type { Video, VideoQueryParams } from "../types";
import { videoService } from "../services/api";
import { useAuth } from "./useAuth";

interface UseVideosResult {
  videos: Video[];
  loading: boolean;
  error: string | null;
  total: number;
  totalPages: number;
  refetch: () => void;
}

export function useVideos(params?: VideoQueryParams): UseVideosResult {
  const { videosVersion } = useAuth();
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    let cancelled = false;
    videoService
      .getVideos(params)
      .then((result) => {
        if (cancelled) return;
        setVideos(result.data);
        setTotal(result.meta.total);
        setTotalPages(result.meta.total_pages);
        setError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "動画の取得に失敗しました");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, videosVersion, refreshTick]);

  const refetch = useCallback(() => {
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  return { videos, loading, error, total, totalPages, refetch };
}
