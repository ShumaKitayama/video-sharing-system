/* ===================================================
 * hooks/useVideoDetail.ts
 * [保護] 動画詳細を取得するカスタムフック
 * =================================================== */

import { useState, useEffect } from "react";
import type { Video } from "../types";
import { videoService } from "../services/api";

interface UseVideoDetailResult {
  video: Video | null;
  loading: boolean;
  error: string | null;
}

export function useVideoDetail(id: string | undefined): UseVideoDetailResult {
  const [state, setState] = useState<{
    id: string | undefined;
    video: Video | null;
    error: string | null;
    done: boolean;
  }>({ id: undefined, video: null, error: null, done: false });

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    videoService
      .getVideoById(id)
      .then((data) => {
        if (!cancelled) setState({ id, video: data, error: null, done: true });
      })
      .catch((e) => {
        if (!cancelled)
          setState({
            id,
            video: null,
            error: e instanceof Error ? e.message : "動画の取得に失敗しました",
            done: true,
          });
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const isCurrent = state.id === id;
  return {
    video: isCurrent ? state.video : null,
    loading: Boolean(id) && (!isCurrent || !state.done),
    error: isCurrent ? state.error : null,
  };
}
