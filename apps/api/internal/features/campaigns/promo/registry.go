package promo

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sort"
	"strings"
)

// Error là lỗi cấu hình kèm đường dẫn JSON (vd. config.buy.qty, conditions[0].amount).
type Error struct {
	Field   string
	Message string
}

func (e *Error) Error() string { return e.Field + ": " + e.Message }

func fieldErr(field, msg string) *Error { return &Error{Field: field, Message: msg} }

// RuleDecoder đọc config của một (kind, version) thành Rule đã kiểm tra.
type RuleDecoder func(raw json.RawMessage) (Rule, error)

var (
	rules      = map[string]map[int]RuleDecoder{}
	conditions = map[string]func(raw json.RawMessage) (Condition, error){}
	limits     = map[string]func(raw json.RawMessage) (Limit, error){}
)

// RegisterRule đăng ký decoder cho (kind, version); gọi trong init(). Panic nếu trùng hoặc version < 1.
func RegisterRule(kind string, version int, dec RuleDecoder) {
	if version < 1 {
		panic(fmt.Sprintf("promo: version của %q phải >= 1", kind))
	}
	if rules[kind] == nil {
		rules[kind] = map[int]RuleDecoder{}
	}
	if _, dup := rules[kind][version]; dup {
		panic(fmt.Sprintf("promo: %q version %d đã đăng ký", kind, version))
	}
	rules[kind][version] = dec
}

// DecodeRule đọc config theo đúng (kind, version); field lỗi của decoder luôn mang tiền tố "config".
func DecodeRule(kind string, version int, raw json.RawMessage) (Rule, error) {
	byVersion, ok := rules[kind]
	if !ok {
		return nil, fieldErr("kind", "Loại ưu đãi không hỗ trợ")
	}
	dec, ok := byVersion[version]
	if !ok {
		return nil, fieldErr("config_version", "Phiên bản cấu hình không hỗ trợ")
	}
	r, err := dec(raw)
	if err != nil {
		return nil, withField(err, "config", ".")
	}
	return r, nil
}

// CurrentVersion là version lớn nhất đã đăng ký của kind.
func CurrentVersion(kind string) (int, bool) {
	best := 0
	for v := range rules[kind] {
		if v > best {
			best = v
		}
	}
	return best, best > 0
}

// RuleKinds là danh sách kind đã đăng ký, sắp tăng dần.
func RuleKinds() []string {
	out := make([]string, 0, len(rules))
	for k := range rules {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// RegisterCondition đăng ký decoder điều kiện; panic nếu trùng kind.
func RegisterCondition(kind string, dec func(raw json.RawMessage) (Condition, error)) {
	if _, dup := conditions[kind]; dup {
		panic(fmt.Sprintf("promo: điều kiện %q đã đăng ký", kind))
	}
	conditions[kind] = dec
}

// RegisterLimit đăng ký decoder giới hạn; panic nếu trùng kind.
func RegisterLimit(kind string, dec func(raw json.RawMessage) (Limit, error)) {
	if _, dup := limits[kind]; dup {
		panic(fmt.Sprintf("promo: giới hạn %q đã đăng ký", kind))
	}
	limits[kind] = dec
}

// DecodeConditions đọc mảng JSON [{"kind": "...", ...}]; null hoặc rỗng → slice rỗng, không phải nil.
func DecodeConditions(raw json.RawMessage) ([]Condition, error) {
	return decodeList(raw, "conditions", conditions)
}

// DecodeLimits đọc mảng giới hạn giống DecodeConditions.
func DecodeLimits(raw json.RawMessage) ([]Limit, error) {
	return decodeList(raw, "limits", limits)
}

func decodeList[T any](raw json.RawMessage, name string, decs map[string]func(json.RawMessage) (T, error)) ([]T, error) {
	out := []T{}
	if len(bytes.TrimSpace(raw)) == 0 {
		return out, nil
	}
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, fieldErr(name, "Phải là một danh sách")
	}
	for i, item := range items {
		prefix := fmt.Sprintf("%s[%d]", name, i)
		var head struct {
			Kind string `json:"kind"`
		}
		if err := json.Unmarshal(item, &head); err != nil {
			return nil, fieldErr(prefix, "Dữ liệu không đúng định dạng")
		}
		dec, ok := decs[head.Kind]
		if !ok {
			return nil, fieldErr(prefix+".kind", "Loại không hỗ trợ")
		}
		v, err := dec(item)
		if err != nil {
			return nil, withField(err, prefix, ".")
		}
		out = append(out, v)
	}
	return out, nil
}

// withField gắn tiền tố đường dẫn vào lỗi *Error; field rỗng thì lấy chính tiền tố.
func withField(err error, prefix, sep string) error {
	var e *Error
	if !errors.As(err, &e) {
		return fieldErr(prefix, err.Error())
	}
	switch {
	case e.Field == "":
		return fieldErr(prefix, e.Message)
	case sep == "" || strings.HasPrefix(e.Field, prefix+sep):
		return e
	default:
		return fieldErr(prefix+sep+e.Field, e.Message)
	}
}

// DecodeStrict: json.Decoder với DisallowUnknownFields; lỗi khi còn dữ liệu thừa.
func DecodeStrict(raw json.RawMessage, v any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		if name, ok := strings.CutPrefix(err.Error(), "json: unknown field "); ok {
			return &Error{Message: "Trường không hỗ trợ " + name}
		}
		return &Error{Message: "Dữ liệu không đúng định dạng"}
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return &Error{Message: "Dữ liệu thừa sau cấu hình"}
	}
	return nil
}
