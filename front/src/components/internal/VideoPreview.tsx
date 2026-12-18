/* ===================================================
 * components/internal/VideoPreview.tsx
 * [保護] サムネイル用プレビュー
 * - thumbnailUrl がある場合は軽量な静止画像を表示する
 * - /lab プレビュー内では動画リクエストを発生させない
 * - それ以外はメタデータのみ読み込み、ホバー時のみ冒頭3秒を再生する
 * =================================================== */

import { useEffect, useRef } from "react";
import { API_BASE_URL, endpoints } from "../../api/endpoints";
import { isLabPreview } from "../../lab/runtime/labMessages";

const PREVIEW_LOOP_SECONDS = 3;

interface VideoPreviewProps {
  videoId: string;
  thumbnailUrl?: string;
  /** メタデータ読み込み後に再生時間（秒）を親へ通知する */
  onDurationLoaded?: (seconds: number) => void;
}

export default function VideoPreview({
  videoId,
  thumbnailUrl,
  onDurationLoaded,
}: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const durationReportedRef = useRef(false);

  useEffect(() => {
    durationReportedRef.current = false;
  }, [videoId]);

  if (thumbnailUrl) {
    return (
      <div className="video-preview">
        <img
          className="video-preview__video"
          src={thumbnailUrl}
          alt=""
          loading="lazy"
        />
      </div>
    );
  }

  if (isLabPreview()) {
    return (
      <div className="video-preview video-preview--placeholder" aria-hidden>
        <span className="video-preview__play-icon">▶</span>
      </div>
    );
  }

  const reportDuration = () => {
    if (durationReportedRef.current || !onDurationLoaded) return;
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    durationReportedRef.current = true;
    onDurationLoaded(Math.floor(video.duration));
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (video && video.currentTime >= PREVIEW_LOOP_SECONDS) {
      video.currentTime = 0;
    }
  };

  const handleMouseEnter = () => {
    videoRef.current?.play().catch(() => {});
  };

  const handleMouseLeave = () => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  };

  const src = `${API_BASE_URL}${endpoints.videos.stream(videoId)}?preview=1`;

  return (
    <div
      className="video-preview"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <video
        ref={videoRef}
        className="video-preview__video"
        src={src}
        muted
        playsInline
        preload="metadata"
        onLoadedMetadata={reportDuration}
        onDurationChange={reportDuration}
        onTimeUpdate={handleTimeUpdate}
        aria-hidden
      />
    </div>
  );
}
