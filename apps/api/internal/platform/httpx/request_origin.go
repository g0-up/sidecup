package httpx

import "github.com/gin-gonic/gin"

// SessionIDKey là key trong gin.Context mà middleware SellerAuth đặt: mã ngắn của phiên đăng nhập, không phải cookie.
const SessionIDKey = "session_id"

// HeaderCFConnectingIP là IP khách mà Cloudflare gắn vào request. Ở homelab, mọi request đi qua Cloudflare Tunnel
// rồi Traefik; Traefik chưa tin cloudflared nên ClientIP chỉ ra IP của cloudflared. Sau Caddy (VPS) header này do
// khách tự gửi, không đáng tin.
const HeaderCFConnectingIP = "CF-Connecting-IP"

const maxUserAgent = 300

// RequestOrigin trả các cặp key/value cho slog để biết thao tác của người bán đến từ máy và phiên đăng nhập nào.
// Chỉ dùng cho route người bán: không ghi cho khách.
func RequestOrigin(c *gin.Context) []any {
	ua := c.Request.UserAgent()
	if len(ua) > maxUserAgent {
		ua = ua[:maxUserAgent]
	}
	return []any{
		"session_id", c.GetString(SessionIDKey),
		"ip", c.ClientIP(),
		"cf_ip", c.GetHeader(HeaderCFConnectingIP),
		"user_agent", ua,
	}
}
