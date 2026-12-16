package toppings

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"sidecup/api/internal/platform/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

func (h *Handler) RegisterSeller(g *gin.RouterGroup) {
	g.GET("/toppings", h.list)
	g.POST("/toppings", h.create)
	g.PUT("/toppings/:id", h.update)
	g.PATCH("/toppings/:id/active", h.setActive)
	g.DELETE("/toppings/:id", h.archive)
}

func (h *Handler) list(c *gin.Context) {
	out, err := h.svc.List(c.Request.Context())
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	httpx.OK(c, gin.H{"toppings": out})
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

func (h *Handler) archive(c *gin.Context) {
	id, err := httpx.ParamUUID(c, "id", ErrNotFound.Code, ErrNotFound.Message)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	if err := h.svc.Archive(c.Request.Context(), id); err != nil {
		httpx.Fail(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}
