/* ===================================================
 * hooks/useComments.ts
 * [保護] コメント一覧の取得・投稿を管理するカスタムフック
 * =================================================== */

import { useState, useEffect, useCallback } from "react";
import type { Comment } from "../types";
import { commentService } from "../services/api";

interface UseCommentsResult {
  comments: Comment[];
  loading: boolean;
  posting: boolean;
  postComment: (body: string) => Promise<boolean>;
  deleteComment: (commentId: string) => Promise<void>;
}

export function useComments(videoId: string | undefined): UseCommentsResult {
  const [state, setState] = useState<{
    videoId: string | undefined;
    comments: Comment[];
    done: boolean;
  }>({ videoId: undefined, comments: [], done: false });
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!videoId) return;

    let cancelled = false;
    commentService
      .getComments(videoId)
      .then((data) => {
        if (!cancelled) setState({ videoId, comments: data, done: true });
      })
      .catch(() => {
        if (!cancelled) setState({ videoId, comments: [], done: true });
      });

    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const comments = state.videoId === videoId ? state.comments : [];
  const loading = Boolean(videoId) && (state.videoId !== videoId || !state.done);

  /** コメントを投稿する。成功したらリストの先頭に追加する */
  const postComment = useCallback(
    async (body: string): Promise<boolean> => {
      if (!videoId || !body.trim()) return false;
      setPosting(true);
      try {
        const newComment = await commentService.postComment(videoId, body.trim());
        setState((prev) => ({
          videoId,
          comments: [newComment, ...(prev.videoId === videoId ? prev.comments : [])],
          done: true,
        }));
        return true;
      } catch {
        return false;
      } finally {
        setPosting(false);
      }
    },
    [videoId],
  );

  /** コメントを削除する */
  const deleteComment = useCallback(
    async (commentId: string): Promise<void> => {
      await commentService.deleteComment(commentId);
      setState((prev) => ({
        ...prev,
        comments: prev.comments.filter((c) => c.id !== commentId),
      }));
    },
    [],
  );

  return { comments, loading, posting, postComment, deleteComment };
}
