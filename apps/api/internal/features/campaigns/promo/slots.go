package promo

import (
	"reflect"
	"sort"
)

// Unit là một đơn vị món: một ly, một phần.
type Unit struct {
	Line  int // Line.Index
	Price int64
}

// Units trải mỗi dòng khớp thành Qty đơn vị, sắp Price giảm dần, bằng nhau thì Line tăng dần.
func Units(cart Cart, match func(Line) bool) []Unit {
	var out []Unit
	for _, l := range cart.Lines {
		if !match(l) {
			continue
		}
		for range l.Qty {
			out = append(out, Unit{Line: l.Index, Price: l.UnitPrice})
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Price != out[j].Price {
			return out[i].Price > out[j].Price
		}
		return out[i].Line < out[j].Line
	})
	return out
}

// Slot là một ô của bộ: Qty đơn vị thuộc Group.
type Slot struct {
	Group ItemGroup `json:"group"`
	Qty   int       `json:"qty"`
}

// FillSlots dựng tối đa maxSets bộ (maxSets <= 0: không giới hạn). Kết quả: sets[i][slot] = các đơn vị của ô.
// Mỗi ô ưu tiên đơn vị không khớp các ô sau, để ô rộng (vd. "món bất kỳ") không tranh mất món của ô hẹp.
// Nếu mọi ô cùng nhóm thì lấy liên tiếp từ đầu danh sách đắt trước và chia theo thứ tự ô.
func FillSlots(cart Cart, slots []Slot, maxSets int) [][][]Unit {
	if len(slots) == 0 {
		return nil
	}
	for _, s := range slots {
		if s.Qty <= 0 {
			return nil // ô rỗng sẽ dựng bộ rỗng mãi; Validate của từng loại đã chặn, đây là chốt chặn cuối
		}
	}
	pool := Units(cart, func(Line) bool { return true })
	lines := make(map[int]Line, len(cart.Lines))
	for _, l := range cart.Lines {
		lines[l.Index] = l
	}
	match := func(g ItemGroup, u Unit) bool { return g.Match(lines[u.Line]) }
	used := make([]bool, len(pool))
	sameGroup := true
	for _, s := range slots[1:] {
		if !reflect.DeepEqual(s.Group, slots[0].Group) {
			sameGroup = false
			break
		}
	}

	var sets [][][]Unit
	for maxSets <= 0 || len(sets) < maxSets {
		taken := make([]bool, len(pool))
		set := make([][]Unit, len(slots))
		ok := true
		if sameGroup {
			var picked []int
			need := 0
			for _, s := range slots {
				need += s.Qty
			}
			for i, u := range pool {
				if len(picked) == need {
					break
				}
				if !used[i] && match(slots[0].Group, u) {
					picked = append(picked, i)
				}
			}
			if len(picked) < need {
				break
			}
			k := 0
			for si, s := range slots {
				for range s.Qty {
					taken[picked[k]] = true
					set[si] = append(set[si], pool[picked[k]])
					k++
				}
			}
		} else {
			for si, s := range slots {
				later := slots[si+1:]
				for pass := 0; pass < 2 && len(set[si]) < s.Qty; pass++ {
					for i, u := range pool {
						if len(set[si]) == s.Qty {
							break
						}
						if used[i] || taken[i] || !match(s.Group, u) {
							continue
						}
						if pass == 0 && matchesAny(later, lines[u.Line]) {
							continue
						}
						taken[i] = true
						set[si] = append(set[si], u)
					}
				}
				if len(set[si]) < s.Qty {
					ok = false
					break
				}
			}
		}
		if !ok {
			break
		}
		for i, t := range taken {
			if t {
				used[i] = true
			}
		}
		sets = append(sets, set)
	}
	return sets
}

func matchesAny(slots []Slot, l Line) bool {
	for _, s := range slots {
		if s.Group.Match(l) {
			return true
		}
	}
	return false
}
