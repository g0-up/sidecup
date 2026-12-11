package promo

// unitDiscounts cộng phần giảm của từng đơn vị vào dòng của nó; finalize sẽ gộp và sắp lại.
func unitDiscounts(units []Unit, adj Adjustment) []LineDiscount {
	out := make([]LineDiscount, 0, len(units))
	for _, u := range units {
		out = append(out, LineDiscount{Index: u.Line, Amount: adj.Discount(u.Price)})
	}
	return out
}
