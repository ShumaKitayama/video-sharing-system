/* ===================================================
 * pages/TeacherPage.tsx
 * [保護] 先生用管理ページ（/teacher）
 * 動画の公開/非表示切り替え、生徒アカウントの有効/無効管理を行う。
 * =================================================== */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import {
  userService,
  videoService,
  type AdminUser,
} from "../services/api";
import type { Video } from "../types";

export default function TeacherPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"videos" | "users">("videos");
  const [videos, setVideos] = useState<Video[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== "teacher") {
      navigate("/", { replace: true });
      return;
    }

    let cancelled = false;
    if (tab === "videos") {
      videoService
        .getVideos({ status: "all", per_page: 50 })
        .then((res) => {
          if (!cancelled) setVideos(res.data);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      userService
        .listUsers({ per_page: 50 })
        .then((res) => {
          if (!cancelled) setUsers(res.data);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, tab, navigate]);

  const handleTabChange = (nextTab: "videos" | "users") => {
    if (nextTab === tab) return;
    setLoading(true);
    setTab(nextTab);
  };

  const toggleVideoStatus = async (v: Video) => {
    setBusyId(v.id);
    try {
      const nextStatus = v.status === "published" ? "hidden" : "published";
      const updated = await videoService.updateVideo(v.id, { status: nextStatus });
      setVideos((prev) => prev.map((item) => (item.id === v.id ? updated : item)));
    } finally {
      setBusyId(null);
    }
  };

  const toggleUserActive = async (u: AdminUser) => {
    setBusyId(u.id);
    try {
      const updated = await userService.patchUser(u.id, { is_active: !u.is_active });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || !user || user.role !== "teacher") {
    return null;
  }

  return (
    <div className="teacher-page fade-in" id="teacher-page">
      <div className="teacher-page__header">
        <h1 className="teacher-page__title">先生用管理メニュー</h1>
        <div className="teacher-page__tabs">
          <button
            type="button"
            className={`teacher-page__tab ${tab === "videos" ? "teacher-page__tab--active" : ""}`}
            onClick={() => handleTabChange("videos")}
          >
            動画の管理
          </button>
          <button
            type="button"
            className={`teacher-page__tab ${tab === "users" ? "teacher-page__tab--active" : ""}`}
            onClick={() => handleTabChange("users")}
          >
            ユーザー管理
          </button>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 32, color: "var(--text-secondary)" }}>読み込み中...</div>
      ) : tab === "videos" ? (
        <div className="teacher-table">
          {videos.map((v) => (
            <div key={v.id} className="teacher-row">
              <div className="teacher-row__main">
                <a
                  className="teacher-row__title"
                  onClick={() => navigate(`/watch/${v.id}`)}
                  style={{ cursor: "pointer" }}
                >
                  {v.title}
                </a>
                <span className="teacher-row__meta">
                  {v.uploader.display_name} • {v.status === "published" ? "公開中" : "非表示"}
                </span>
              </div>
              <button
                type="button"
                className="teacher-row__btn"
                disabled={busyId === v.id}
                onClick={() => void toggleVideoStatus(v)}
              >
                {v.status === "published" ? "非表示にする" : "公開に戻す"}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="teacher-table">
          {users.map((u) => (
            <div key={u.id} className="teacher-row">
              <div className="teacher-row__main">
                <span className="teacher-row__title">
                  {u.display_name} (@{u.username})
                </span>
                <span className="teacher-row__meta">
                  {u.role === "teacher" ? "先生" : "生徒"} •{" "}
                  {u.is_active ? "有効" : "停止中"}
                </span>
              </div>
              {u.id !== user.id && (
                <button
                  type="button"
                  className="teacher-row__btn"
                  disabled={busyId === u.id}
                  onClick={() => void toggleUserActive(u)}
                >
                  {u.is_active ? "利用停止" : "有効化"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
