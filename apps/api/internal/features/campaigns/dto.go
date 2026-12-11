package campaigns

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"

	"sidecup/api/internal/features/partners"
)

type UpsertReq struct {
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Active      bool               `json:"active"`
	Kind        string             `json:"kind"`
	Config      json.RawMessage    `json:"config"`
	Conditions  json.RawMessage    `json:"conditions"`
	Limits      json.RawMessage    `json:"limits"`
	StartsAt    *time.Time         `json:"starts_at"`
	EndsAt      *time.Time         `json:"ends_at"`
	Schedule    partners.OpenHours `json:"schedule"`
	PartnerIDs  []uuid.UUID        `json:"partner_ids"`
}

type ActiveReq struct {
	Active *bool `json:"active" validate:"required"`
}

// Trạng thái hiển thị cho người bán; không xét khung giờ trong ngày.
const (
	StatusOff       = "off"
	StatusExpired   = "expired"
	StatusScheduled = "scheduled"
	StatusExhausted = "exhausted"
	StatusRunning   = "running"
)

type View struct {
	ID            uuid.UUID          `json:"id"`
	Name          string             `json:"name"`
	Description   string             `json:"description"`
	Kind          string             `json:"kind"`
	Status        string             `json:"status"`
	Active        bool               `json:"active"`
	ConfigVersion int                `json:"config_version"`
	Config        json.RawMessage    `json:"config"`
	Conditions    json.RawMessage    `json:"conditions"`
	Limits        json.RawMessage    `json:"limits"`
	StartsAt      *time.Time         `json:"starts_at"`
	EndsAt        *time.Time         `json:"ends_at"`
	Schedule      partners.OpenHours `json:"schedule"`
	PartnerIDs    []uuid.UUID        `json:"partner_ids"`
	Usage         UsageCount         `json:"usage"`
	CreatedAt     time.Time          `json:"created_at"`
	UpdatedAt     time.Time          `json:"updated_at"`
}

type KindView struct {
	Kind    string `json:"kind"`
	Version int    `json:"version"`
}

func rawOr(b []byte, empty string) json.RawMessage {
	if len(b) == 0 || string(b) == "null" {
		return json.RawMessage(empty)
	}
	return json.RawMessage(b)
}

func toView(c Campaign, partnerIDs []uuid.UUID, usage UsageCount, status string) View {
	if partnerIDs == nil {
		partnerIDs = []uuid.UUID{}
	}
	schedule := partners.OpenHours(c.Schedule)
	if schedule == nil {
		schedule = partners.OpenHours{}
	}
	return View{
		ID: c.ID, Name: c.Name, Description: c.Description, Kind: c.Kind, Status: status, Active: c.Active,
		ConfigVersion: c.ConfigVersion, Config: rawOr(c.Config, "{}"),
		Conditions: rawOr(c.Conditions, "[]"), Limits: rawOr(c.Limits, "[]"),
		StartsAt: c.StartsAt, EndsAt: c.EndsAt, Schedule: schedule, PartnerIDs: partnerIDs, Usage: usage,
		CreatedAt: c.CreatedAt, UpdatedAt: c.UpdatedAt,
	}
}
