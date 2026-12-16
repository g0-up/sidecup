package httpx

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestImageURL(t *testing.T) {
	str := func(s string) *string { return &s }

	for name, raw := range map[string]*string{"nil": nil, "rỗng": str(""), "chỉ khoảng trắng": str("  \t ")} {
		t.Run("không có ảnh: "+name, func(t *testing.T) {
			got, err := ImageURL(raw)
			require.NoError(t, err)
			assert.Nil(t, got)
		})
	}

	t.Run("https được giữ và bỏ khoảng trắng hai đầu", func(t *testing.T) {
		got, err := ImageURL(str("  https://img.example.com/a.webp "))
		require.NoError(t, err)
		require.NotNil(t, got)
		assert.Equal(t, "https://img.example.com/a.webp", *got)
	})

	for name, raw := range map[string]string{
		"http":            "http://img.example.com/a.webp",
		"không có scheme": "img.example.com/a.webp",
		"không có host":   "https:///a.webp",
		"scheme khác":     "javascript:alert(1)",
		"data":            "data:image/png;base64,AAAA",
		"không parse nổi": "https://img.example.com/%zz",
	} {
		t.Run("từ chối: "+name, func(t *testing.T) {
			got, err := ImageURL(&raw)
			assert.Nil(t, got)
			assert.Equal(t, map[string]string{"image_url": "Đường dẫn ảnh phải bắt đầu bằng https://"}, fieldsOf(t, err))
		})
	}
}
