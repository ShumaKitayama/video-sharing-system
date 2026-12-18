package v1

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"

	"video-sharing-system/server/internal/api"
	"video-sharing-system/server/internal/apperror"
	"video-sharing-system/server/internal/config"
	"video-sharing-system/server/internal/handlerutil"
)

// Register mounts all handlers for /api/v1.
// The caller must create r.Group("/api/v1") and attach middleware.Auth before calling Register.
func Register(g *gin.RouterGroup, cfg config.Config, deps api.Deps) {
	registerAuthRoutes(g, cfg, deps)
	registerTeacherUserRoutes(g, deps)
	registerUserRoutes(g, deps)
	registerVideoRoutes(g, cfg, deps)
	registerCommentAndLikeRoutes(g, deps)
}

func logInternalError(c *gin.Context, op string, err error) {
	slog.Error("internal server error", "op", op, "path", c.Request.URL.Path, "error", err)
	handlerutil.Error(c, http.StatusInternalServerError, apperror.InternalError, "サーバーで問題が発生しました", nil)
}
