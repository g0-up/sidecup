package products

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func decodeUpsert(t *testing.T, body string) (UpsertReq, error) {
	t.Helper()
	var req UpsertReq
	dec := json.NewDecoder(strings.NewReader(body))
	dec.DisallowUnknownFields()
	return req, dec.Decode(&req)
}

func TestOptionalUUIDDistinguishesOmittedNullAndID(t *testing.T) {
	req, err := decodeUpsert(t, `{"name":"Trà"}`)
	require.NoError(t, err)
	assert.False(t, req.PairedProductID.Set)
	assert.Nil(t, req.PairedProductID.ID)

	req, err = decodeUpsert(t, `{"name":"Trà","paired_product_id":null}`)
	require.NoError(t, err)
	assert.True(t, req.PairedProductID.Set)
	assert.Nil(t, req.PairedProductID.ID)

	id := uuid.New()
	req, err = decodeUpsert(t, `{"name":"Trà","paired_product_id":"`+id.String()+`"}`)
	require.NoError(t, err)
	assert.True(t, req.PairedProductID.Set)
	require.NotNil(t, req.PairedProductID.ID)
	assert.Equal(t, id, *req.PairedProductID.ID)
}

func TestOptionalUUIDRejectsBadValueWithFieldName(t *testing.T) {
	for _, body := range []string{`{"paired_product_id":"x"}`, `{"paired_product_id":12}`} {
		_, err := decodeUpsert(t, body)
		var typeErr *json.UnmarshalTypeError
		require.True(t, errors.As(err, &typeErr), body)
		assert.Equal(t, "paired_product_id", typeErr.Field, body)
	}
}
