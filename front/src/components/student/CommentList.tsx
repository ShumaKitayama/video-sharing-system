/* ===================================================
 * components/student/CommentList.tsx
 * [学生編集可] コメント一覧表示
 * =================================================== */

import type { Comment } from "../../types";
import CommentItem from "./CommentItem";

interface CommentListProps {
  comments: Comment[];
  loading?: boolean;
  canDeleteComment?: (comment: Comment) => boolean;
  onDeleteComment?: (commentId: string) => void;
}

export default function CommentList({
  comments,
  loading,
  canDeleteComment,
  onDeleteComment,
}: CommentListProps) {
  if (loading) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}>
        読み込み中...
      </div>
    );
  }

  if (comments.length === 0) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}>
        まだコメントはありません
      </div>
    );
  }

  return (
    <div className="comments">
      {comments.map((comment) => (
        <CommentItem
          key={comment.id}
          comment={comment}
          canDelete={canDeleteComment ? canDeleteComment(comment) : false}
          onDelete={onDeleteComment}
        />
      ))}
    </div>
  );
}
