/* ===================================================
 * App.tsx
 * ルーティング定義
 * =================================================== */

import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./components/internal/AuthContext";
import Layout from "./components/internal/Layout";
import HomePage from "./pages/HomePage";
import WatchPage from "./pages/WatchPage";
import SearchResultsPage from "./pages/SearchResultsPage";
import ChannelPage from "./pages/ChannelPage";
import RegisterPage from "./pages/RegisterPage";
import LoginPage from "./pages/LoginPage";
import TeacherPage from "./pages/TeacherPage";

// Lab はエディタなど大きな部品を使うので、開いたときだけ読み込む
const LabPage = lazy(() => import("./lab/LabPage"));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/lab"
            element={
              <Suspense fallback={<div className="lab-loading">Lab を準備中...</div>}>
                <LabPage />
              </Suspense>
            }
          />
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/watch/:id" element={<WatchPage />} />
            <Route path="/search" element={<SearchResultsPage />} />
            <Route path="/channel/:id" element={<ChannelPage />} />
            <Route path="/teacher" element={<TeacherPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
