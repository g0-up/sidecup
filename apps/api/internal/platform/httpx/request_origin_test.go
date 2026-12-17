package httpx

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func originOf(t *testing.T, req *http.Request, sessionID string) map[string]any {
	t.Helper()
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = req
	if sessionID != "" {
		c.Set(SessionIDKey, sessionID)
	}
	attrs := RequestOrigin(c)
	got := map[string]any{}
	for i := 0; i < len(attrs); i += 2 {
		got[attrs[i].(string)] = attrs[i+1]
	}
	return got
}

func TestRequestOriginCarriesSessionIPAndBrowser(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/api/seller/orders/x/transition", nil)
	req.RemoteAddr = "172.18.0.5:41000"
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0) Chrome/131")
	req.Header.Set(HeaderCFConnectingIP, "203.0.113.7")

	got := originOf(t, req, "a1b2c3d4e5f6")
	assert.Equal(t, "a1b2c3d4e5f6", got["session_id"])
	assert.Equal(t, "203.0.113.7", got["cf_ip"])
	assert.Equal(t, "172.18.0.5", got["ip"])
	assert.Equal(t, "Mozilla/5.0 (Windows NT 10.0) Chrome/131", got["user_agent"])
}

func TestRequestOriginWithoutCloudflareOrSessionAndLongUA(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.RemoteAddr = "198.51.100.9:5000"
	req.Header.Set("User-Agent", strings.Repeat("a", 1000))

	got := originOf(t, req, "")
	assert.Equal(t, "", got["session_id"])
	assert.Equal(t, "", got["cf_ip"])
	assert.Equal(t, "198.51.100.9", got["ip"])
	assert.Len(t, got["user_agent"], maxUserAgent, "User-Agent quá dài bị cắt để log không phình")
}
