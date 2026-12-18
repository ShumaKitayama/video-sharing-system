/* ===================================================
 * components/internal/Pagination.tsx
 * [保護] ページネーションコントロール
 * =================================================== */

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}

export default function Pagination({
  page,
  totalPages,
  onPageChange,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="pagination" role="navigation" aria-label="ページ切り替え">
      <button
        type="button"
        className="pagination__btn"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        ← 前へ
      </button>
      <span className="pagination__info">
        {page} / {totalPages}
      </span>
      <button
        type="button"
        className="pagination__btn"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        次へ →
      </button>
    </div>
  );
}
