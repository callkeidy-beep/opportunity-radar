// Fixture tests: no network, no real keys. globalThis.fetch is replaced per test.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

const ENV = { G2B_SERVICE_KEY: "dummy", BIZINFO_SUPPORT_KEY: "dummy", BIZINFO_EVENT_KEY: "dummy", G2B_DETAIL_DELAY_MS: "0" };
const realFetch = globalThis.fetch;
function mockFetch(fn) { globalThis.fetch = async (url, init) => fn(String(url), init); }
test.afterEach(() => { globalThis.fetch = realFetch; });
const call = async (path, env = ENV) => {
  const r = await worker.fetch(new Request("https://radar.test" + path), env);
  return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() };
};
const kstDate = (offsetDays) => new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
const g2bRow = (o) => ({ bidNtceNo: "R1", bidNtceOrd: "000", bidNtceNm: "지역축제 홍보 영상 제작 용역", ntceInsttNm: "테스트시", ntceDt: "2026-11-20 10:00:00", bidClseDt: kstDate(5) + " 10:00", bidNtceDtlUrl: "https://www.g2b.go.kr/x", ...o });
const g2bPayload = (rows) => ({ response: { header: { resultCode: "00", resultMsg: "OK" }, body: { items: rows } } });

test("missing key → 503, not an empty success", async () => {
  const r = await call("/api/g2b", {});
  assert.equal(r.status, 503); assert.equal(r.body.ok, false);
  assert.equal(r.cache, "no-store", "failures must not be CDN-cached");
});

test("G2B normal response keeps source rows and reports filter diagnostics", async () => {
  mockFetch(() => Response.json(g2bPayload([g2bRow({}), g2bRow({ bidNtceNo: "R2", bidNtceNm: "도로 포장 공사" })])));
  const r = await call("/api/g2b");
  assert.equal(r.body.ok, true); assert.equal(r.body.count, 1, "non-media title filtered out");
  assert.equal(r.body.rawCount, 2); assert.equal(r.body.mappedCount, 2); assert.equal(r.body.filteredCount, 1); assert.equal(r.body.excludedCount, 1);
  assert.equal(r.body.items[0].id, "g2b-R1-000");
});

test("G2B legacy shape items.item also parses", async () => {
  mockFetch(() => Response.json({ response: { header: { resultCode: "00" }, body: { items: { item: g2bRow({}) } } } }));
  const r = await call("/api/g2b");
  assert.equal(r.body.count, 1);
});

test("Bizinfo legacy shape jsonArray.item also parses", async () => {
  mockFetch(() => Response.json({ jsonArray: { item: [{ seq: "9", title: "행사", reqstBeginEndDe: "상시" }] } }));
  const r = await call("/api/bizinfo/support");
  assert.equal(r.body.count, 1);
});


test("G2B missing closing date is unknown, not open or closed", async () => {
  mockFetch(() => Response.json(g2bPayload([g2bRow({ bidNtceNo: "NOEND", bidClseDt: "" })])));
  const r = await call("/api/g2b");
  assert.equal(r.body.count, 1);
  assert.equal(r.body.openCount, 0);
  assert.equal(r.body.closedCount, 0);
  assert.equal(r.body.unknownCount, 1);
  assert.equal(r.body.items[0].open, null);
});

test("G2B zero rows is ok:true count 0 (distinct from failure)", async () => {
  mockFetch(() => Response.json(g2bPayload([])));
  const r = await call("/api/g2b");
  assert.equal(r.body.ok, true); assert.equal(r.body.count, 0);
});

test("G2B upstream 403 is reported with layer and status", async () => {
  mockFetch(() => new Response("Forbidden", { status: 403 }));
  const r = await call("/api/g2b");
  assert.equal(r.status, 502); assert.equal(r.body.layer, "upstream"); assert.equal(r.body.upstreamStatus, 403);
});

test("G2B 200 with XML auth error is a failure, not a parse mystery", async () => {
  mockFetch(() => new Response("<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>", { status: 200 }));
  const r = await call("/api/g2b");
  assert.equal(r.body.ok, false); assert.match(r.body.error, /30/); assert.match(r.body.error, /SERVICE_KEY_IS_NOT_REGISTERED/);
});

test("G2B 200 with HTML page is a failure", async () => {
  mockFetch(() => new Response("<html><body>점검중</body></html>", { status: 200 }));
  const r = await call("/api/g2b");
  assert.equal(r.body.ok, false); assert.match(r.body.error, /HTML/);
});

test("deadline today (KST) is still open; yesterday is closed", async () => {
  mockFetch(() => Response.json(g2bPayload([g2bRow({ bidNtceNo: "T", bidClseDt: kstDate(0) }), g2bRow({ bidNtceNo: "Y", bidClseDt: kstDate(-1) })])));
  const r = await call("/api/g2b");
  assert.deepEqual(r.body.items.map((i) => i.id), ["g2b-T-000", "g2b-Y-000"]);
  assert.equal(r.body.openCount, 1); assert.equal(r.body.closedCount, 1);
});

test("missing posting date stays null instead of pretending to be today", async () => {
  mockFetch(() => Response.json(g2bPayload([g2bRow({ ntceDt: "" })])));
  const r = await call("/api/g2b");
  assert.equal(r.body.items[0].start, null);
});

test("timeout / network error → 502", async () => {
  mockFetch(() => { throw new DOMException("timeout", "TimeoutError"); });
  const r = await call("/api/g2b");
  assert.equal(r.status, 502); assert.equal(r.body.ok, false);
});

test("Bizinfo preserves closed notices and separates open/closed counts", async () => {
  mockFetch(() => Response.json({ jsonArray: [
    { seq: "1", title: "콘텐츠 기업 지원", reqstBeginEndDe: `20260101 ~ ${kstDate(3).replaceAll("-", "")}` },
    { seq: "2", title: "지난 행사 운영 지원", reqstBeginEndDe: "20200101 ~ 20200201" },
    { seq: "3", title: "상시 문화행사", reqstBeginEndDe: "상시" },
  ] }));
  const r = await call("/api/bizinfo/support");
  assert.deepEqual(r.body.items.map((i) => i.id), ["bizinfo-1", "bizinfo-2", "bizinfo-3"]);
  assert.equal(r.body.items[2].deadline, null);
  assert.equal(r.body.rawCount, 3); assert.equal(r.body.filteredCount, 3);
  assert.equal(r.body.openCount, 2); assert.equal(r.body.closedCount, 1);
});
test("Bizinfo 200 with HTML block page is a failure", async () => {
  mockFetch(() => new Response("<!DOCTYPE html><html>Access Denied</html>", { status: 200 }));
  const r = await call("/api/bizinfo/events");
  assert.equal(r.body.ok, false);
});


test("G2B pages through source totalCount, uses a seven-day window, and reports raw vs matched", async () => {
  mockFetch((url) => {
    const u = new URL(url);
    assert.equal(u.searchParams.has("serviceKey"), true);
    const stamp = value => Date.UTC(Number(value.slice(0,4)),Number(value.slice(4,6))-1,Number(value.slice(6,8)),Number(value.slice(8,10)),Number(value.slice(10,12)));
    assert.ok(stamp(u.searchParams.get("inqryEndDt"))-stamp(u.searchParams.get("inqryBgnDt")) <= 7*24*60*60*1000);
    const page = Number(u.searchParams.get("pageNo"));
    const rows = page === 1 ? [g2bRow({ bidNtceNo: "P1" })] : [g2bRow({ bidNtceNo: "P2", bidNtceNm: "광고 캠페인 영상 제작 용역" })];
    return Response.json({ response: { header: { resultCode: "00" }, body: { totalCount: 150, items: rows } } });
  });
  const r = await call("/api/g2b");
  assert.equal(r.body.pagesFetched, 2);
  assert.equal(r.body.rawCount, 2);
  assert.equal(r.body.filteredCount, 2);
});


test("G2B gateway range error is returned as a readable API error", async () => {
  mockFetch(() => Response.json({ "nkoneps.com.response.ResponseError": JSON.stringify({ header: { resultCode: "07", resultMsg: "입력범위값 초과 에러" } }) }));
  const r = await call("/api/g2b");
  assert.equal(r.status, 502);
  assert.match(r.body.error, /입력범위값 초과 에러/);
});


test("G2B relevance filter keeps media tenders and excludes operational noise", async () => {
  mockFetch(() => Response.json({ response: { header: { resultCode: "00" }, body: { totalCount: 3, items: [
    g2bRow({ bidNtceNo: "MEDIA", bidNtceNm: "2027년 온라인 홍보 콘텐츠 제작 용역" }),
    g2bRow({ bidNtceNo: "EVENT", bidNtceNm: "2027년 과학문화 행사 통합 운영 대행 용역" }),
    g2bRow({ bidNtceNo: "NOISE", bidNtceNm: "2027년 청사 청소관리 대행 용역" }),
    g2bRow({ bidNtceNo: "TRAVEL", bidNtceNm: "2027 KOVO 해외 교류전 여행사 선정 용역" }),
  ] } } }));
  const r = await call("/api/g2b");
  assert.equal(r.body.rawCount, 4);
  assert.equal(r.body.mappedCount, 4);
  assert.equal(r.body.filteredCount, 2);
  assert.equal(r.body.excludedCount, 2);
  assert.deepEqual(r.body.items.map(item => item.id), ["g2b-MEDIA-000", "g2b-EVENT-000"]);
});

test("Bizinfo supports documented jsonArray.item object shape and total count", async () => {
  mockFetch(() => Response.json({ jsonArray: { title: "기업마당", totCnt: 1, item: { seq: "X", title: "콘텐츠 제작 지원", pblancUrl: "https://www.bizinfo.go.kr/x" } } }));
  const r = await call("/api/bizinfo/support");
  assert.equal(r.body.ok, true);
  assert.equal(r.body.responseShape, "jsonArray.item");
  assert.equal(r.body.rawCount, 1);
  assert.equal(r.body.items[0].title, "콘텐츠 제작 지원");
});

test("Bizinfo event API maps official eventPeriod and bizinfoUrl fields", async () => {
  mockFetch(() => Response.json({ jsonArray: { title: "기업마당 행사 정보", item: [{ seq: "E1", title: "콘텐츠 마케팅 세미나", eventPeriod: "20261230 ~ 20261231", rceptPd: "20261201 ~ 20261229", bizinfoUrl: "https://www.bizinfo.go.kr/event/E1" }] } }));
  const r = await call("/api/bizinfo/events");
  assert.equal(r.body.ok, true);
  assert.equal(r.body.items[0].start, "2026-12-30");
  assert.equal(r.body.items[0].link, "https://www.bizinfo.go.kr/event/E1");
});
test("custom source rejects non-.go.kr hosts (SSRF guard)", async () => {
  const r = await worker.fetch(new Request("https://radar.test/api/custom-source", { method: "POST", body: JSON.stringify({ name: "x", url: "https://169.254.169.254/latest" }) }), ENV);
  assert.equal(r.status, 400);
});


test("G2B reads beyond five pages, deduplicates notices, and fetches license and region details", async () => {
  const seenPages = new Set();
  mockFetch((url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("getBidPblancListInfoLicenseLimit02")) {
      return Response.json({ response: { header: { resultCode: "00" }, body: { items: [{ lcnsLmtNm: "행사대행업", permsnIndstrytyList: "행사기획및대행서비스" }] } } });
    }
    if (u.pathname.endsWith("getBidPblancListInfoPrtcptPsblRgn02")) {
      return Response.json({ response: { header: { resultCode: "00" }, body: { items: [{ prtcptPsblRgnNm: "전국" }] } } });
    }
    const page = Number(u.searchParams.get("pageNo"));
    seenPages.add(page);
    return Response.json({ response: { header: { resultCode: "00" }, body: { totalCount: 650, items: [g2bRow({ bidNtceNo: "DUP", bidNtceOrd: "000" })] } } });
  });
  const r = await call("/api/g2b");
  assert.equal(r.body.pagesFetched, 7);
  assert.equal(r.body.rawCount, 7);
  assert.equal(r.body.mappedCount, 1);
  assert.equal(r.body.duplicateCount, 6);
  assert.equal(r.body.count, 1);
  assert.equal(r.body.items[0].eligibilityStatus, "원문 대조 필요");
  assert.deepEqual(r.body.items[0].licenseRestrictions, []);
  assert.deepEqual(r.body.items[0].eligibleRegions, []);
  assert.deepEqual([...seenPages].sort((a,b)=>a-b), [1,2,3,4,5,6,7]);
});

test("Bizinfo reports reqErr payload safely instead of treating it as an empty list", async () => {
  mockFetch(() => Response.json({ reqErr: "Invalid crtfcKey: authentication denied" }));
  const r = await call("/api/bizinfo/support");
  assert.equal(r.status, 502);
  assert.equal(r.body.ok, false);
  assert.equal(r.body.responseShape, "unrecognized");
  assert.match(r.body.error, /reqErr/);
  assert.match(r.body.upstreamMessage, /authentication denied/);
});

test("Bizinfo sends documented JSON paging parameters and reads total count", async () => {
  const pages = [];
  mockFetch((url) => {
    const u = new URL(url);
    assert.equal(u.searchParams.get("dataType"), "json");
    assert.equal(u.searchParams.get("searchCnt"), "100");
    assert.equal(u.searchParams.get("pageUnit"), "100");
    pages.push(Number(u.searchParams.get("pageIndex")));
    const page = Number(u.searchParams.get("pageIndex"));
    return Response.json({ jsonArray: { totCnt: 201, item: [{ seq: "S"+page, title: "문화 콘텐츠 지원사업", reqstBeginEndDe: "상시" }] } });
  });
  const r = await call("/api/bizinfo/support");
  assert.equal(r.body.sourceTotalCount, 201);
  assert.equal(r.body.pagesFetched, 3);
  assert.equal(r.body.rawCount, 3);
  assert.deepEqual(pages.sort((a,b)=>a-b), [1,2,3]);
});


test("G2B carries available qualification fields from the notice list without assuming final eligibility", async () => {
  mockFetch(() => Response.json(g2bPayload([g2bRow({ bidNtceNo: "QUAL", indstrytyNm: "행사대행업", lcnsLmtNm: "행사대행업 등록", prtcptPsblRgnNm: "전국" })])));
  const r = await call("/api/g2b");
  assert.equal(r.body.items[0].eligibilityStatus, "목록 자격조건 수신");
  assert.deepEqual(r.body.items[0].licenseRestrictions, ["행사대행업 등록", "행사대행업"]);
  assert.deepEqual(r.body.items[0].eligibleRegions, ["전국"]);
  assert.match(r.body.items[0].requirements, /제안요청서 대조 필요/);
});
