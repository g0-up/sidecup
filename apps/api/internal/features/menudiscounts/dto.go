package menudiscounts

import (
	"time"

	"github.com/google/uuid"
)

type UpsertReq struct {
	Name       string      `json:"name"`
	Percent    int         `json:"percent"`
	StartsAt   *time.Time  `json:"starts_at"`
	EndsAt     *time.Time  `json:"ends_at"`
	Active     bool        `json:"active"`
	PartnerIDs []uuid.UUID `json:"partner_ids"`
}

type ActiveReq struct {
	Active *bool `json:"active" validate:"required"`
}

type View struct {
	ID         uuid.UUID   `json:"id"`
	Name       string      `json:"name"`
	Percent    int         `json:"percent"`
	StartsAt   time.Time   `json:"starts_at"`
	EndsAt     time.Time   `json:"ends_at"`
	Active     bool        `json:"active"`
	Status     string      `json:"status"`
	PartnerIDs []uuid.UUID `json:"partner_ids"`
	CreatedAt  time.Time   `json:"created_at"`
	UpdatedAt  time.Time   `json:"updated_at"`
}

func toView(m MenuDiscount, partnerIDs []uuid.UUID, now time.Time) View {
	if partnerIDs == nil {
		partnerIDs = []uuid.UUID{}
	}
	return View{
		ID: m.ID, Name: m.Name, Percent: m.Percent, StartsAt: m.StartsAt, EndsAt: m.EndsAt, Active: m.Active,
		Status: status(m, now), PartnerIDs: partnerIDs, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt,
	}
}
