package menus

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"sidecup/api/internal/platform/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

func (h *Handler) RegisterSeller(g *gin.RouterGroup) {
	g.GET("/menus", h.list)
	g.POST("/menus", h.create)
	g.GET("/menus/:id", h.get)
	g.PUT("/menus/:id", h.update)
	g.DELETE("/menus/:id", h.delete)
	g.POST("/menus/:id/duplicate", h.duplicate)
}

func (h *Handler) list(c *gin.Context) {
	out, err := h.svc.List(c.Request.Context())
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"menus": out})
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

func (h *Handler) duplicate(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	var req DuplicateReq
	if err := httpx.BindJSON(c, &req); err != nil {
		httpx.Fail(c, err)
		return
	}
	v, err := h.svc.Duplicate(c.Request.Context(), id, req)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.Created(c, v)
}
