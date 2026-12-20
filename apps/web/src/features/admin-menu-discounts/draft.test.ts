import { describe, expect, it } from "vitest";
import { formatVNShort, fromVNInput, newDraft, nextHourInput, parsePercent, toInput, toVNInput, validateDraft, type Draft } from "./draft";

const valid: Draft = {
  name: "Khai trương",
  percent: "5",
  custom: false,
  starts_at: "2027-01-10T08:00",
  ends_at: "2027-01-12T08:00",
  partner_ids: ["p1"],
  active: true,
};

describe("giờ Việt Nam", () => {
  it("ô datetime-local hiểu theo giờ Việt Nam, không theo múi giờ của máy", () => {
    expect(fromVNInput("2027-01-10T08:00")).toBe("2027-01-10T01:00:00.000Z");
    expect(fromVNInput("2027-01-10T00:30")).toBe("2027-01-09T17:30:00.000Z");
    expect(toVNInput("2027-01-09T17:30:00Z")).toBe("2027-01-10T00:30");
    expect(formatVNShort("2027-01-10T01:00:00Z")).toBe("10/01 08:00");
  });

  it("ngày không có thật hoặc không đọc được thì null", () => {
    expect(fromVNInput("2027-02-30T08:00")).toBeNull();
    expect(fromVNInput("20271-01-10T08:00")).toBeNull();
    expect(fromVNInput("")).toBeNull();
  });

  it("giờ bắt đầu gợi ý là đầu giờ kế tiếp", () => {
    expect(nextHourInput(Date.parse("2027-01-10T01:20:00Z"))).toBe("2027-01-10T09:00");
    expect(nextHourInput(Date.parse("2027-01-10T01:00:00Z"))).toBe("2027-01-10T09:00");
    expect(newDraft(Date.parse("2027-01-10T16:59:00Z")).starts_at).toBe("2027-01-11T00:00");
  });
});

describe("validateDraft", () => {
  it("bản hợp lệ không có lỗi và đổi sang body của API", () => {
    expect(validateDraft(valid)).toEqual({});
    expect(toInput({ ...valid, name: "  Khai trương  " })).toEqual({
      name: "Khai trương",
      percent: 5,
      starts_at: "2027-01-10T01:00:00.000Z",
      ends_at: "2027-01-12T01:00:00.000Z",
      active: true,
      partner_ids: ["p1"],
    });
  });

  it.each(["0", "100", "", "5.5", "-3", "abc"])("mức giảm %j ngoài 1–99 bị chặn", (p) => {
    expect(validateDraft({ ...valid, percent: p, custom: true }).percent).toBe("Mức giảm từ 1% đến 99%");
  });

  it.each([
    ["1", 1],
    ["99", 99],
    [" 15 ", 15],
  ])("mức giảm %j hợp lệ", (p, want) => {
    expect(parsePercent(p)).toBe(want);
    expect(validateDraft({ ...valid, percent: p, custom: true }).percent).toBeUndefined();
  });

  it("giờ kết thúc phải sau giờ bắt đầu", () => {
    expect(validateDraft({ ...valid, ends_at: valid.starts_at }).ends_at).toBe("Thời gian kết thúc phải sau thời gian bắt đầu");
    expect(validateDraft({ ...valid, ends_at: "2027-01-10T07:59" }).ends_at).toBe("Thời gian kết thúc phải sau thời gian bắt đầu");
    expect(validateDraft({ ...valid, ends_at: "" }).ends_at).toBe("Chọn thời gian kết thúc");
    expect(validateDraft({ ...valid, starts_at: "" }).starts_at).toBe("Chọn thời gian bắt đầu");
  });

  it("phải chọn ít nhất một quán", () => {
    expect(validateDraft({ ...valid, partner_ids: [] }).partner_ids).toBe("Chọn ít nhất một quán");
  });

  it("tên bắt buộc, tối đa 40 ký tự tính theo chữ chứ không theo byte", () => {
    expect(validateDraft({ ...valid, name: "   " }).name).toBe("Nhập tên đợt giảm");
    expect(validateDraft({ ...valid, name: "ữ".repeat(40) }).name).toBeUndefined();
    expect(validateDraft({ ...valid, name: "ữ".repeat(41) }).name).toBe("Tên đợt tối đa 40 ký tự");
  });
});
