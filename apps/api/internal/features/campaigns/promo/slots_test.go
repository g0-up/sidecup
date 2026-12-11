package promo

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

// Danh mục dùng chung trong test: trà, nước, cơm.
var (
	catTea   = uuid.MustParse("00000000-0000-0000-0000-00000000000a")
	catWater = uuid.MustParse("00000000-0000-0000-0000-00000000000b")
	catFood  = uuid.MustParse("00000000-0000-0000-0000-00000000000c")

	groupT   = ItemGroup{CategoryIDs: []uuid.UUID{catTea}}
	groupW   = ItemGroup{CategoryIDs: []uuid.UUID{catWater}}
	groupF   = ItemGroup{CategoryIDs: []uuid.UUID{catFood}}
	groupAll = ItemGroup{All: true}
)

type lineSpec struct {
	price int64
	qty   int
	cat   uuid.UUID
}

// cart dựng giỏ theo thứ tự; Index = vị trí, mỗi dòng một món riêng.
func cart(specs ...lineSpec) Cart {
	var c Cart
	for i, s := range specs {
		c.Lines = append(c.Lines, Line{Index: i, ProductID: uuid.New(), CategoryIDs: []uuid.UUID{s.cat}, UnitPrice: s.price, Qty: s.qty})
	}
	return c
}

func TestUnits(t *testing.T) {
	c := cart(lineSpec{10000, 1, catTea}, lineSpec{30000, 2, catTea}, lineSpec{30000, 1, catWater})
	assert.Equal(t, []Unit{{1, 30000}, {1, 30000}, {2, 30000}, {0, 10000}}, Units(c, func(Line) bool { return true }))
	assert.Equal(t, []Unit{{2, 30000}}, Units(c, groupW.Match))
}

func TestFillSlots(t *testing.T) {
	cases := []struct {
		name    string
		slots   []Slot
		cart    Cart
		maxSets int
		want    [][][]Unit
	}{
		{"a", []Slot{{groupT, 2}, {groupT, 1}}, cart(lineSpec{30000, 3, catTea}), 0,
			[][][]Unit{{{{0, 30000}, {0, 30000}}, {{0, 30000}}}}},
		{"b", []Slot{{groupT, 2}, {groupT, 1}}, cart(lineSpec{30000, 3, catTea}, lineSpec{10000, 1, catTea}), 0,
			[][][]Unit{{{{0, 30000}, {0, 30000}}, {{0, 30000}}}}},
		{"c", []Slot{{groupT, 2}, {groupT, 1}}, cart(lineSpec{30000, 2, catTea}, lineSpec{30000, 1, catTea}), 0,
			[][][]Unit{{{{0, 30000}, {0, 30000}}, {{1, 30000}}}}},
		{"f", []Slot{{groupAll, 1}, {groupW, 1}}, cart(lineSpec{30000, 1, catFood}, lineSpec{40000, 1, catWater}), 0,
			[][][]Unit{{{{0, 30000}}, {{1, 40000}}}}},
		{"g", []Slot{{groupAll, 1}, {groupW, 1}}, cart(lineSpec{40000, 1, catWater}), 0, nil},
		{"h", []Slot{{groupF, 1}, {groupW, 1}},
			cart(lineSpec{35000, 1, catFood}, lineSpec{20000, 1, catFood}, lineSpec{25000, 1, catWater}, lineSpec{15000, 1, catWater}), 0,
			[][][]Unit{{{{0, 35000}}, {{2, 25000}}}, {{{1, 20000}}, {{3, 15000}}}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, FillSlots(tc.cart, tc.slots, tc.maxSets))
		})
	}
	six := cart(lineSpec{30000, 6, catTea})
	assert.Len(t, FillSlots(six, []Slot{{groupT, 2}, {groupT, 1}}, 0), 2, "d")
	assert.Len(t, FillSlots(six, []Slot{{groupT, 2}, {groupT, 1}}, 1), 1, "e")
	assert.Nil(t, FillSlots(six, []Slot{{groupT, 0}}, 0), "ô Qty 0 không dựng bộ nào")
}
