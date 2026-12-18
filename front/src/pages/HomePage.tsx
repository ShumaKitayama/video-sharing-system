/* ===================================================
 * pages/HomePage.tsx
 * トップページ - 動画一覧グリッド
 * =================================================== */

import { useState } from "react";
import { useVideos } from "../hooks/useVideos";
import { VideoGrid } from "../components/internal/StudentSlots";
import Pagination from "../components/internal/Pagination";

export default function HomePage() {
  const [page, setPage] = useState(1);
  const { videos, loading, totalPages } = useVideos({ sort: "latest", page });

  return (
    <div id="home-page">
      <VideoGrid videos={videos} loading={loading} />
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
