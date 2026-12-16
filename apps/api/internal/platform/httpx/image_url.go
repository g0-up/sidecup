package httpx

import (
	"net/url"
	"strings"

	"sidecup/api/internal/platform/apperr"
)

// ImageURL chuẩn hoá trường image_url của request: nil hoặc chỉ có khoảng trắng nghĩa là không có ảnh (trả nil);
// còn lại phải là URL https có host, nếu không thì trả lỗi theo trường image_url.
func ImageURL(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	v := strings.TrimSpace(*raw)
	if v == "" {
		return nil, nil
	}
	u, err := url.Parse(v)
	// Chỉ https: trang chạy trên https nên ảnh http bị trình duyệt chặn (mixed content, CSP).
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return nil, apperr.Field("image_url", "Đường dẫn ảnh phải bắt đầu bằng https://")
	}
	return &v, nil
}
