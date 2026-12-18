/* ===================================================
 * components/student/CommentItem.tsx
 * [学生編集可] 個別コメント表示
 * =================================================== */

import type { Comment } from "../../types";
import ChannelAvatar from "./ChannelAvatar";
import { formatTimeAgo } from "./VideoCard";

interface CommentItemProps {
  comment: Comment;
  canDelete?: boolean;
  onDelete?: (commentId: string) => void;
}

export default function CommentItem({
  comment,
  canDelete = false,
  onDelete,
}: CommentItemProps) {
  return (
    <div className="comment fade-in">
      <ChannelAvatar displayName={comment.author.display_name} size={40} />
      <div className="comment__body">
        <div className="comment__header">
          <span className="comment__author">{comment.author.display_name}</span>
          <span className="comment__date">{formatTimeAgo(comment.created_at)}</span>
          {canDelete && onDelete && (
            <button
              type="button"
              className="comment__delete-btn"
              onClick={() => onDelete(comment.id)}
              title="コメントを削除"
              aria-label="コメントを削除"
            >
              🗑
            </button>
          )}
        </div>
        <p className="comment__text">{comment.body}</p>
      </div>
    </div>
  );
}
