package menudiscounts

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"sidecup/api/internal/platform/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

func (h *Handler) RegisterSeller(g *gin.RouterGroup) {
	g.GET("/menu-discounts", h.list)
	g.POST("/menu-discounts", h.create)
	g.GET("/menu-discounts/:id", h.get)
	g.PUT("/menu-discounts/:id", h.update)
	g.DELETE("/menu-discounts/:id", h.delete)
	g.PUT("/menu-discounts/:id/active", h.setActive)
}

func (h *Handler) list(c *gin.Context) {
	out, err := h.svc.List(c.Request.Context())
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"menu_discounts": out})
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
