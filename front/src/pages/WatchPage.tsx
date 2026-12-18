/* ===================================================
 * pages/WatchPage.tsx
 * 動画再生ページ — 全画面風イマーシブスタイル
 * 動画を大きく表示し、タイトル・説明・アクションを
 * 画面内にオーバーレイする
 * =================================================== */

import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useVideoDetail } from "../hooks/useVideoDetail";
import { useComments } from "../hooks/useComments";
import { useLike } from "../hooks/useLike";
import { useAuth } from "../hooks/useAuth";
import { useVideoDelete } from "../hooks/useVideoDelete";
import { videoService } from "../services/api";
import VideoPlayer from "../components/internal/VideoPlayer";
import { ChannelAvatar, CommentList } from "../components/internal/StudentSlots";
import { formatViewCount, formatTimeAgo } from "../components/internal/studentFormatters";

export default function WatchPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { video, loading, error } = useVideoDetail(id);
  const {
    comments,
    loading: commentsLoading,
    posting,
    postComment,
    deleteComment,
  } = useComments(id);
  const { liked, likeCount, toggleLike } = useLike(id, video?.like_count ?? 0);
  const { user, notifyVideosChanged } = useAuth();
  const { deleteVideo, deleting } = useVideoDelete();
  const [showComments, setShowComments] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [statusOverride, setStatusOverride] = useState<{
    videoId: string;
    status: "published" | "hidden";
  } | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  if (loading) return <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)" }}>読み込み中...</div>;
  if (error || !video) return <div style={{ padding: 48, textAlign: "center", color: "var(--text-secondary)" }}>動画が見つかりません</div>;

  const canDelete =
    Boolean(user) &&
    (user!.id === video.uploader.id || user!.role === "teacher");
  const isTeacher = user?.role === "teacher";
  const currentStatus =
    statusOverride?.videoId === video.id ? statusOverride.status : video.status;
  const isOwnUploaderChannel = user?.id === video.uploader.id;
  const displayCommentCount = commentsLoading ? video.comment_count : comments.length;

  const handleToggleStatus = async () => {
    if (!isTeacher) return;
    setTogglingStatus(true);
    try {
      const next = currentStatus === "published" ? "hidden" : "published";
      await videoService.updateVideo(video.id, { status: next });
      setStatusOverride({ videoId: video.id, status: next });
      notifyVideosChanged();
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleDelete = async () => {
    const ok = await deleteVideo(video.id);
    if (ok) {
      notifyVideosChanged();
      navigate(isOwnUploaderChannel ? `/channel/${video.uploader.id}` : "/");
    }
  };

  const handlePostComment = async () => {
    if (!commentText.trim()) return;
    const ok = await postComment(commentText);
    if (ok) setCommentText("");
  };

  return (
    <div className="watch-immersive fade-in" id="watch-page">
      {/* メインプレーヤーエリア */}
      <div className="watch-immersive__player">
        {/* 動画プレーヤー */}
        <VideoPlayer videoId={video.id} variant="immersive" />

        {/* 左上：戻るボタン */}
        <button className="watch-immersive__back" onClick={() => navigate(-1)} id="back-btn">
          ← 戻る
        </button>

        {/* 右サイドアクション */}
        <div className="watch-immersive__side-actions">
          <button
            className={`watch-immersive__action-btn ${liked ? "watch-immersive__action-btn--active" : ""}`}
            onClick={toggleLike}
            id="like-btn"
          >
            <span className="watch-immersive__action-icon">{liked ? "❤️" : "♡"}</span>
            <span className="watch-immersive__action-label">{formatViewCount(likeCount)}</span>
          </button>
          <button
            className="watch-immersive__action-btn"
            onClick={() => setShowComments(!showComments)}
            id="comment-toggle-btn"
          >
            <span className="watch-immersive__action-icon">💬</span>
            <span className="watch-immersive__action-label">{displayCommentCount}</span>
          </button>
          <button className="watch-immersive__action-btn">
            <span className="watch-immersive__action-icon">👁</span>
            <span className="watch-immersive__action-label">{formatViewCount(video.view_count)}</span>
          </button>
          {isTeacher && (
            <button
              className="watch-immersive__action-btn"
              onClick={() => void handleToggleStatus()}
              disabled={togglingStatus}
              id="toggle-status-btn"
            >
              <span className="watch-immersive__action-icon">{currentStatus === "published" ? "👁‍🗨" : "🚫"}</span>
              <span className="watch-immersive__action-label">
                {currentStatus === "published" ? "非表示" : "公開"}
              </span>
            </button>
          )}
          {canDelete && (
            <button
              className="watch-immersive__action-btn watch-immersive__action-btn--danger"
              onClick={() => void handleDelete()}
              disabled={deleting}
              id="delete-video-btn"
            >
              <span className="watch-immersive__action-icon">🗑</span>
              <span className="watch-immersive__action-label">{deleting ? "..." : "削除"}</span>
            </button>
          )}
        </div>

        {/* 下部オーバーレイ：ユーザー情報 + タイトル + 説明 */}
        <div className="watch-immersive__bottom">
          <div className="watch-immersive__user" onClick={() => navigate(`/channel/${video.uploader.id}`)}>
            <ChannelAvatar displayName={video.uploader.display_name} size={36} />
            <span className="watch-immersive__username">{video.uploader.display_name}</span>
            <span className="watch-immersive__time">{formatTimeAgo(video.created_at)}</span>
          </div>
          <h1 className="watch-immersive__title">{video.title}</h1>
          <div
            className={`watch-immersive__desc ${!descExpanded ? "watch-immersive__desc--collapsed" : ""}`}
            onClick={() => setDescExpanded(!descExpanded)}
          >
            {video.description}
          </div>
          {video.description.length > 60 && (
            <button className="watch-immersive__desc-toggle" onClick={() => setDescExpanded(!descExpanded)}>
              {descExpanded ? "閉じる" : "もっと見る"}
            </button>
          )}
        </div>
      </div>

      {/* コメントパネル（スライドイン） */}
      {showComments && (
        <div className="watch-immersive__comments-overlay" onClick={() => setShowComments(false)}>
          <div className="watch-immersive__comments-panel" onClick={(e) => e.stopPropagation()}>
            <div className="watch-immersive__comments-header">
              <h2 className="watch-immersive__comments-title">コメント ({comments.length})</h2>
              <button className="watch-immersive__comments-close" onClick={() => setShowComments(false)}>✕</button>
            </div>
            <div className="watch-immersive__comments-body">
              <div className="watch-immersive__comment-input-wrap">
                <input
                  className="watch-immersive__comment-input"
                  type="text"
                  placeholder="コメントを追加..."
                  id="comment-input"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handlePostComment()}
                  disabled={posting}
                />
                <button
                  onClick={handlePostComment}
                  disabled={posting || !commentText.trim()}
                  style={{
                    marginTop: 8,
                    padding: "8px 16px",
                    background: "var(--accent)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 8,
                    cursor: "pointer",
                    fontSize: 13,
                    width: "100%",
                  }}
                  id="comment-submit"
                >
                  {posting ? "送信中..." : "コメントを送信"}
                </button>
              </div>
              <CommentList
                comments={comments}
                loading={commentsLoading}
                canDeleteComment={(c) =>
                  Boolean(user && (user.id === c.author.id || user.role === "teacher"))
                }
                onDeleteComment={(commentId) => void deleteComment(commentId)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
