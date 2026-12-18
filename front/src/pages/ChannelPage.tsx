/* ===================================================
 * pages/ChannelPage.tsx
 * チャンネル（ユーザー）ページ
 * =================================================== */

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useVideos } from "../hooks/useVideos";
import { useAuth } from "../hooks/useAuth";
import { useVideoDelete } from "../hooks/useVideoDelete";
import { userService } from "../services/api";
import type { PublicUserProfile } from "../types";
import { VideoGrid, ChannelAvatar } from "../components/internal/StudentSlots";
import Pagination from "../components/internal/Pagination";

export default function ChannelPage() {
  const { id } = useParams<{ id: string }>();
  const [pageState, setPageState] = useState({ id, page: 1 });
  const page = pageState.id === id ? pageState.page : 1;
  const [profileState, setProfileState] = useState<{
    id: string | undefined;
    profile: PublicUserProfile | null;
    done: boolean;
  }>({ id: undefined, profile: null, done: false });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    userService
      .getPublicProfile(id)
      .then((p) => {
        if (!cancelled) setProfileState({ id, profile: p, done: true });
      })
      .catch(() => {
        if (!cancelled) setProfileState({ id, profile: null, done: true });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const { videos, loading, total, totalPages, refetch } = useVideos({
    uploader_id: id,
    page,
  });
  const { user } = useAuth();
  const { deleteVideo, deleting } = useVideoDelete();
  const isOwnChannel = Boolean(user && id && user.id === id);

  const handleDelete = async (videoId: string) => {
    const ok = await deleteVideo(videoId);
    if (ok) refetch();
  };

  const profile = profileState.id === id ? profileState.profile : null;
  const profileLoading = Boolean(id) && (profileState.id !== id || !profileState.done);
  const displayName =
    profile?.display_name ?? videos[0]?.uploader.display_name ?? null;
  const headerLoading = loading && profileLoading;

  return (
    <div className="fade-in" id="channel-page">
      <div className="channel-header">
        <ChannelAvatar displayName={displayName ?? "?"} size={80} />
        <div>
          <h1 className="channel-header__name">
            {headerLoading
              ? "読み込み中..."
              : (displayName ?? "ユーザーが見つかりません")}
          </h1>
          <div className="channel-header__stats">
            {!headerLoading && displayName && `動画 ${total}本`}
          </div>
        </div>
      </div>
      <VideoGrid
        videos={videos}
        loading={loading}
        canDelete={isOwnChannel}
        deleting={deleting}
        onDelete={handleDelete}
      />
      <Pagination
        page={page}
        totalPages={totalPages}
        onPageChange={(nextPage) => setPageState({ id, page: nextPage })}
      />
    </div>
  );
}
