import { describe, expect, it } from "vitest";
import { isActivePath, NAV_ITEMS } from "@/components/layout/nav-items";

describe("isActivePath", () => {
  it("marks the exact route active", () => {
    expect(isActivePath("/drafts", "/drafts")).toBe(true);
  });

  it("keeps the section active on nested routes", () => {
    expect(isActivePath("/drafts/abc", "/drafts")).toBe(true);
  });

  it("does not match a route that only shares a prefix", () => {
    expect(isActivePath("/topics-archive", "/topics")).toBe(false);
  });

  it("treats / as Topics", () => {
    expect(isActivePath("/", "/topics")).toBe(true);
    expect(isActivePath("/", "/usage")).toBe(false);
  });

  it("has the four MVP sections in order", () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual(["Topics", "Drafts", "Brands", "Usage"]);
  });
});
