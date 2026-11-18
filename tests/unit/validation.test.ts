import { describe, expect, it } from "vitest";
import { flightInputSchema, flightSearchSignature, parseProductUrl } from "@/domain/validation";

describe("parseProductUrl", () => {
  it.each([
    ["https://www.bestbuy.com/site/apple-macbook-air/6565837.p?skuId=6565837", "6565837"],
    ["https://www.bestbuy.com/site/some-product/6565837.p", "6565837"],
    ["bestbuy.com/site/x/6565837.p?skuId=6565837&intl=nosplash", "6565837"],
    ["6565837", "6565837"],
  ])("extracts the SKU from %s", (url, sku) => {
    const r = parseProductUrl(url);
    expect(r.ok && r.sku).toBe(sku);
  });

  it("rejects unsupported retailers with an explanation", () => {
    const r = parseProductUrl("https://www.amazon.com/dp/B0XYZ");
    expect(r).toMatchObject({ ok: false, reason: "unsupported_retailer" });
    expect(!r.ok && r.message).toMatch(/amazon\.com isn’t supported yet/);
  });

  it("rejects look-alike hosts", () => {
    expect(parseProductUrl("https://bestbuy.com.evil.example/site/x/6565837.p").ok).toBe(false);
  });

  it("rejects a Best Buy link without a SKU and garbage input", () => {
    expect(parseProductUrl("https://www.bestbuy.com/site/searchpage.jsp?st=laptop")).toMatchObject({ reason: "no_sku" });
    expect(parseProductUrl("not a url at all %%")).toMatchObject({ ok: false });
    expect(parseProductUrl("javascript:alert(1)")).toMatchObject({ ok: false });
  });
});

describe("flightInputSchema", () => {
  const today = new Date("2027-01-10T12:00:00Z");
  const schema = flightInputSchema(today);
  const base = { origin: "clt", destination: "MIA", departureDate: "2027-03-15", returnDate: "", passengers: "2", cabin: "economy", trackingMode: "cheapest_comparable" };

  it("normalizes valid input", () => {
    const r = schema.parse({ ...base, nonstopOnly: "on" });
    expect(r).toMatchObject({ origin: "CLT", passengers: 2, nonstopOnly: true, returnDate: undefined });
    expect(flightSearchSignature(r)).toBe("CLT-MIA|2027-03-15|OW|PAX=2|CABIN=ECONOMY|MAXSTOPS=0|AIRLINE=ANY");
  });

  it.each([
    [{ destination: "CLT" }, "destination"],
    [{ departureDate: "2027-01-01" }, "departureDate"],
    [{ departureDate: "2028-06-01" }, "departureDate"],
    [{ returnDate: "2027-03-01" }, "returnDate"],
    [{ passengers: "0" }, "passengers"],
    [{ passengers: "10" }, "passengers"],
    [{ origin: "CL" }, "origin"],
    [{ cabin: "luxury" }, "cabin"],
  ])("rejects %j", (patch, field) => {
    const r = schema.safeParse({ ...base, ...patch });
    expect(r.success).toBe(false);
    expect(r.error!.issues.some((i) => i.path[0] === field)).toBe(true);
  });
});
