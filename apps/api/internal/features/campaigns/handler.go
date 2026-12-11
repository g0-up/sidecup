package campaigns

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"sidecup/api/internal/platform/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// Danh sách loại nằm ở /campaign-kinds (không phải /campaigns/kinds) để không đụng route :id.
func (h *Handler) RegisterSeller(g *gin.RouterGroup) {
	g.GET("/campaign-kinds", h.kinds)
	g.GET("/campaigns", h.list)
	g.POST("/campaigns", h.create)
	g.GET("/campaigns/:id", h.get)
	g.PUT("/campaigns/:id", h.update)
	g.DELETE("/campaigns/:id", h.delete)
	g.PUT("/campaigns/:id/active", h.setActive)
}

func (h *Handler) kinds(c *gin.Context) {
	httpx.OK(c, gin.H{"kinds": h.svc.Kinds()})
}

func (h *Handler) list(c *gin.Context) {
	out, err := h.svc.List(c.Request.Context())
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"campaigns": out})
}

func (h *Handler) get(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	v, err := h.svc.Get(c.Request.Context(), id)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, v)
}

func (h *Handler) create(c *gin.Context) {
	var req UpsertReq
	if err := httpx.BindJSON(c, &req); err != nil {
		httpx.Fail(c, err)
		return
	}
	v, err := h.svc.Create(c.Request.Context(), req)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.Created(c, v)
}

func (h *Handler) update(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	var req UpsertReq
	if err := httpx.BindJSON(c, &req); err != nil {
		httpx.Fail(c, err)
		return
	}
	v, err := h.svc.Update(c.Request.Context(), id, req)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, v)
}

func (h *Handler) setActive(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	var req ActiveReq
	if err := httpx.BindJSON(c, &req); err != nil {
		httpx.Fail(c, err)
		return
	}
	v, err := h.svc.SetActive(c.Request.Context(), id, *req.Active)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, v)
}

func (h *Handler) delete(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	if err := h.svc.Delete(c.Request.Context(), id); err != nil {
		httpx.Fail(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}
