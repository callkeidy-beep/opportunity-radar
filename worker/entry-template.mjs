const page = __PAGE_JSON__;
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, s-maxage=300, stale-while-revalidate=600" };
function isMediaOpportunity(title, description="") {
  const name=String(title||"").trim();
  const haystack=(name+" "+String(description||"")).toLowerCase();
  const excluded=/차량\s*임차|폐기물|청소|소방|전기안전|수전설비|채용|원서접수|여행사|여행용역|여행자보험|항공권|급식|식자재|운송|운반|처리\s*용역|관리\s*업무대행|유지보수|유지관리|시스템\s*유지|클라우드\s*디지털서비스|기구\s*설계|장치\s*설계|청사|시설관리|경비|방역|수집[· ]운반|현금\s*및\s*중요증서류|빔프로젝터\s*유지|민원상담|불법\s*유동광고물\s*정비|정비\s*용역|위탁관리|임차|소방안전|청소관리|유지·운영\s*용역|여행용역/i;
  if (!name || excluded.test(name)) return false;
  const included=/행사|축제|박람회|공연|음악회|전시|포럼|컨퍼런스|세미나|시상식|기념식|회의\s*대행|행사\s*통합|행사\s*운영|행사운영|행사기획|문화행사|생태관광\s*프로그램|SNS|동영상|영상|콘텐츠|홍보|광고|마케팅|브랜드|편집디자인|소식지|방송콘텐츠|방송미디어|출판|보고서\s*발간|K-박람회|교육\s*콘텐츠|프로모션|캠페인|온라인\s*홍보|덕수궁|석조전|고궁/i;
  return included.test(haystack);
}
function mediaFitScore(title) {
  const value=String(title||"");
  if (/행사|축제|박람회|공연|음악회|전시|포럼|컨퍼런스|세미나|시상식|기념식|회의\s*대행|생태관광|덕수궁|석조전|고궁/i.test(value)) return 90;
  if (/광고|홍보|마케팅|브랜드|SNS|캠페인|프로모션/i.test(value)) return 88;
  if (/콘텐츠|영상|동영상|방송|출판|보고서\s*발간|소식지|편집디자인|교육\s*콘텐츠/i.test(value)) return 86;
  return 78;
}

const NOTICE_TERMS = /(지원|공모|모집|행사|입찰|용역|콘텐츠|마케팅|홍보|영상|축제|협력|선정|문화|미디어)/;
const response = (data, status=200) => new Response(JSON.stringify(data), { status, headers: status>=400||data?.ok===false ? {"content-type":"application/json; charset=utf-8","cache-control":"no-store"} : JSON_HEADERS });
const privateResponse = (data, status=200) => new Response(JSON.stringify(data), { status, headers: {"content-type":"application/json; charset=utf-8","cache-control":"no-store"} });
const xmlText = (s="") => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").trim();
const tag = (block, name) => xmlText(block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`,"i"))?.[1] || "");
function dateOnly(value) {
  const raw=String(value||"").replace(/\D/g,"");
  return raw.length>=8 ? `${raw.slice(0,4)}-${raw.slice(4,6)}-${raw.slice(6,8)}` : null;
}
function currentKstWindow() {
  const kstNow = new Date(Date.now()+9*60*60*1000);
  const end = kstNow.toISOString().slice(0,10).replaceAll("-","");
  const start = new Date(kstNow.getTime()-6*24*60*60*1000).toISOString().slice(0,10).replaceAll("-","");
  return { begin:`${start}0000`, end:`${end}2359` };
}
async function readJsonOrApiError(upstream,label) {
  const text=await upstream.text();
  try { return {payload:JSON.parse(text)}; } catch {}
  const code=tag(text,"returnReasonCode")||tag(text,"resultCode");
  const msg=tag(text,"returnAuthMsg")||tag(text,"resultMsg")||tag(text,"errMsg");
  if (code||msg) return {error:`${label} 인증·서비스 오류 ${code||""} ${msg||""}`.replace(/\s+/g," ").trim()};
  if (/<html/i.test(text)) return {error:`${label}가 JSON 대신 HTML 페이지를 돌려줬습니다. 차단·점검·주소 변경 여부를 확인하세요.`};
  return {error:`${label} 응답 형식을 확인할 수 없습니다.`};
}
function safeUpstreamMessage(value, secret="") {
  let message=(value&&typeof value==="object"?JSON.stringify(value):String(value??"")).replace(/\s+/g," ").trim();
  if (secret) message=message.split(secret).join("[redacted]");
  message=message.replace(/(crtfcKey|serviceKey|ServiceKey)=([^&\s]+)/gi,"$1=[redacted]");
  return message.slice(0,240);
}
function toG2BItem(x) {
  const title=String(x.bidNtceNm||x.bidNtceNmEng||"").replace(/<[^>]*>/g,"").trim();
  if (!title) return null;
  const close=dateOnly(x.bidClseDt||x.bidClseDtFmt);
  const id=`g2b-${x.bidNtceNo||title}-${x.bidNtceOrd||"0"}`;
  const date=dateOnly(x.ntceDt||x.bidNtceDt||x.bidNtceRegDt) || null;
  const amount=Number(x.asignBdgtAmt||x.presmptPrce||0);
  const budget=amount ? `${new Intl.NumberFormat("ko-KR").format(amount)}원` : "공고 원문 확인";
  const org=x.ntceInsttNm||x.dminsttNm||"나라장터 공고기관";
  const detail=x.bidNtceDtlUrl||"https://www.g2b.go.kr/";
  const field=/광고|홍보|마케팅|브랜딩|캠페인|프로모션/.test(title)?"광고·마케팅":/행사|축제|공연|전시|마라톤|스포츠|포럼|컨퍼런스|박람회|콘서트|세미나|기념식|시상식|이벤트/.test(title)?"행사·축제":"콘텐츠·미디어";
  return {id,title,org,source:"나라장터",field,kind:"용역입찰",deadline:close,start:date,budget,match:mediaFitScore(title),open:close?new Date(close+"T23:59:59+09:00")>=new Date():null,link:detail,description:`나라장터 입찰공고 API에서 수집한 용역 공고입니다. 공고기관: ${org}. 참가자격과 과업 범위는 원문과 제안요청서에서 확인하세요.`,requirements:"입찰참가자격, 유사 실적, 공동수급 허용 여부, 제출 서류와 평가 기준을 원문에서 확인",idea:"콘텐츠 기획·영상·행사 운영·온라인 홍보를 결합할 수 있는지 제안요청서의 과업 범위부터 대조합니다.",demo:false,live:true};
}
function responseRows(payload) {
  const body=payload?.response?.body;
  let rows=body?.items??body?.item??[];
  if (!Array.isArray(rows) && rows && typeof rows==="object" && rows.item!==undefined) rows=rows.item;
  return Array.isArray(rows)?rows:rows&&typeof rows==="object"?[rows]:[];
}
async function fetchG2BEligibility(env, operation, item) {
  const u=new URL("https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/"+operation);
  for(const [k,v] of Object.entries({serviceKey:env.G2B_SERVICE_KEY,type:"json",inqryDiv:"2",bidNtceNo:item.id.replace(/^g2b-/,"").replace(/-\d+$/,""),bidNtceOrd:item.id.match(/-(\d+)$/)?.[1]||"000",pageNo:"1",numOfRows:"100"})) u.searchParams.set(k,v);
  try {
    const upstream=await fetch(u.toString(),{headers:{accept:"application/json"},cf:{cacheTtl:300,cacheEverything:true},signal:AbortSignal.timeout(10000)});
    if(!upstream.ok) return {error:"HTTP "+upstream.status};
    const parsed=await readJsonOrApiError(upstream,"나라장터 참가자격 상세 API");
    if(parsed.error) return {error:parsed.error};
    const payload=parsed.payload;
    const header=payload?.response?.header;
    if(header && !["00","0"].includes(String(header.resultCode))) return {error:String(header.resultMsg||header.resultCode)};
    const gateway=payload?.["nkoneps.com.response.ResponseError"];
    if(gateway) return {error:safeUpstreamMessage(gateway,env.G2B_SERVICE_KEY)};
    return {rows:responseRows(payload)};
  } catch { return {error:"상세 자격정보 API 연결 실패"}; }
}
async function enrichG2BEligibility(env, items) {
  const delayMs=env.G2B_DETAIL_DELAY_MS!==undefined?Math.max(0,Number(env.G2B_DETAIL_DELAY_MS)||0):1100;
  const maxChecks=5;
  const eligibleCandidates=items.filter(item=>item.open===true).slice(0,maxChecks);
  const checked=new Map();
  let lastCallAt=0;
  const pacedFetch=async(operation,item)=>{
    const wait=delayMs-(Date.now()-lastCallAt);
    if(lastCallAt&&wait>0) await new Promise(resolve=>setTimeout(resolve,wait));
    const result=await fetchG2BEligibility(env,operation,item);
    lastCallAt=Date.now();
    return result;
  };
  for(const item of eligibleCandidates){
    const licenses=await pacedFetch("getBidPblancListInfoLicenseLimit02",item);
    const regions=await pacedFetch("getBidPblancListInfoPrtcptPsblRgn02",item);
    if(licenses.error||regions.error){
      checked.set(item.id,{...item,eligibilityStatus:"확인 필요",eligibilityDetailError:[licenses.error,regions.error].filter(Boolean).join(" / "),requirements:"입찰참가자격·면허제한·참가지역 상세 API 확인에 실패했습니다. 공고 원문과 제안요청서를 확인해야 합니다."});
      continue;
    }
    const licenseRows=licenses.rows||[], regionRows=regions.rows||[];
    const licenseNames=[...new Set(licenseRows.flatMap(row=>[row.lcnsLmtNm,row.permsnIndstrytyList,row.indstrytyNm].filter(Boolean).map(String)))];
    const regionNames=[...new Set(regionRows.map(row=>row.prtcptPsblRgnNm||row.prtcptLmtRgnNm).filter(Boolean).map(String))];
    const detail=[licenseNames.length?"면허·업종 제한: "+licenseNames.join(", "):"면허·업종 제한정보 응답 없음",regionNames.length?"참가 가능 지역: "+regionNames.join(", "):"참가 가능 지역정보 응답 없음"];
    checked.set(item.id,{...item,eligibilityStatus:"상세정보 수신",licenseRestrictionCount:licenseRows.length,eligibleRegionCount:regionRows.length,licenseRestrictions:licenseNames,eligibleRegions:regionNames,requirements:detail.join(" / ")+" — 최종 자격은 공고문·첨부 제안요청서 원문 대조 필요"});
  }
  return items.map(item=>checked.get(item.id)||{...item,eligibilityStatus:item.open===true?"확인 대기":item.open===false?"마감":"기한 미확인",requirements:"참가자격 상세 조회 대기. 공고 원문과 제안요청서에서 자격·실적·지역 조건 확인 필요."});
}
async function getG2B(env) {
  if (!env.G2B_SERVICE_KEY) return response({ok:false,source:"나라장터",error:"API 서비스 키가 설정되지 않았습니다.",items:[]},503);
  const {begin,end}=currentKstWindow();
  const fetchPage=async(pageNo)=>{
    const u=new URL("https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoServc02");
    for (const [k,v] of Object.entries({serviceKey:env.G2B_SERVICE_KEY,type:"json",inqryDiv:"1",inqryBgnDt:begin,inqryEndDt:end,pageNo:String(pageNo),numOfRows:"100"})) u.searchParams.set(k,v);
    let upstream;
    try { upstream=await fetch(u.toString(),{headers:{accept:"application/json"},cf:{cacheTtl:300,cacheEverything:true},signal:AbortSignal.timeout(12000)}); }
    catch { return {error:"조달청 API에 연결하지 못했습니다."}; }
    if (!upstream.ok) return {error:`조달청 API 응답 오류 (${upstream.status}).`,upstreamStatus:upstream.status};
    const parsed=await readJsonOrApiError(upstream,"조달청 API");
    if (parsed.error) return {error:parsed.error};
    const payload=parsed.payload, head=payload?.response?.header, body=payload?.response?.body;
    const gatewayError=payload?.["nkoneps.com.response.ResponseError"];
    if (gatewayError) {
      let detail=gatewayError;
      if (typeof detail==="string") { try { detail=JSON.parse(detail); } catch {} }
      const gatewayHeader=detail?.header||{};
      return {error:`조달청 API 코드 ${gatewayHeader.resultCode||"확인 불가"}: ${gatewayHeader.resultMsg||"게이트웨이 오류"}`,upstreamMessage:safeUpstreamMessage(detail,env.G2B_SERVICE_KEY),payloadKeys:Object.keys(payload||{})};
    }
    if (head && !["00","0"].includes(String(head.resultCode))) return {error:`조달청 API 코드 ${head.resultCode||"확인 불가"}: ${head.resultMsg||"요청 실패"}`};
    if (!body || typeof body!=="object") return {error:"조달청 응답에 response.body가 없습니다.",responseKeys:Object.keys(payload?.response||{}),payloadKeys:Object.keys(payload||{}),upstreamMessage:safeUpstreamMessage(payload?.reqErr||payload?.message||payload?.error||payload?.response?.header?.resultMsg,env.G2B_SERVICE_KEY)};
    let rows=body.items??[];
    if (!Array.isArray(rows) && rows && typeof rows==="object" && rows.item!==undefined) rows=rows.item;
    if (!Array.isArray(rows)) rows=rows?[rows]:[];
    return {rows,totalCount:Number(body.totalCount)||0};
  };
  const first=await fetchPage(1);
  if (first.error) return response({ok:false,source:"나라장터",layer:"upstream",upstreamStatus:first.upstreamStatus||null,responseKeys:first.responseKeys||[],payloadKeys:first.payloadKeys||[],upstreamMessage:first.upstreamMessage||null,error:first.error,items:[]},502);
  const totalPages=Math.ceil((first.totalCount||first.rows.length)/100);
  const pageLimit=50;
  const targetPages=Math.min(pageLimit,Math.max(1,totalPages));
  const pages=[first];
  let pageError=null;
  for(let start=2;start<=targetPages;start+=5){
    const batch=await Promise.all(Array.from({length:Math.min(5,targetPages-start+1)},(_,i)=>fetchPage(start+i)));
    const failed=batch.find(page=>page.error);
    pages.push(...batch.filter(page=>!page.error));
    if(failed){pageError=failed.error;break;}
  }
  const rows=pages.flatMap(page=>page.rows);
  const mappedAll=rows.map(toG2BItem).filter(Boolean);
  const unique=new Map();
  for(const item of mappedAll) if(!unique.has(item.id)) unique.set(item.id,item);
  const mapped=[...unique.values()];
  const duplicateCount=mappedAll.length-mapped.length;
  const filtered=mapped.filter(item=>isMediaOpportunity(item.title,item.description));
  const items=filtered.slice(0,250);
  const enriched=await enrichG2BEligibility(env,items);
  const openCount=enriched.filter(item=>item.open===true).length;
  const closedCount=enriched.filter(item=>item.open===false).length;
  const unknownCount=enriched.filter(item=>item.open==null).length;
  const truncated=targetPages<totalPages;
  return response({ok:true,source:"나라장터",updatedAt:new Date().toISOString(),count:enriched.length,rawCount:rows.length,mappedCount:mapped.length,duplicateCount,filteredCount:filtered.length,excludedCount:mapped.length-filtered.length,openCount,closedCount,unknownCount,eligibilityDetailFetchedCount:enriched.filter(item=>item.eligibilityStatus==="상세정보 수신").length,eligibilityPendingCount:enriched.filter(item=>item.eligibilityStatus==="확인 대기").length,eligibilityErrorCount:enriched.filter(item=>item.eligibilityStatus==="확인 필요").length,eligibilityReviewCount:enriched.length,sourceTotalCount:first.totalCount||null,pagesFetched:pages.length,pageLimit,partial:!!pageError||truncated,warning:pageError||(truncated?("원천 "+first.totalCount+"건 중 "+rows.length+"건만 조회했습니다. 페이지 상한 "+pageLimit+"에 도달했습니다."):null),items:enriched});
}

function recentTradeMonths() {
  const now = new Date(Date.now()+9*60*60*1000);
  const current = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  const end = new Date(current.getTime()-86400000);
  const start = new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-2,1));
  const ym = d => `${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,"0")}`;
  return {start:ym(start),end:ym(end)};
}
async function getCustomsTrade(env, requestUrl) {
  if (!env.CUSTOMS_SERVICE_KEY) return response({ok:false,source:"관세청",error:"관세청 API 키가 서버에 설정되지 않았습니다.",items:[]},503);
  const country=(requestUrl.searchParams.get("country")||"US").toUpperCase();
  const hs=requestUrl.searchParams.get("hs")||"";
  if (!/^[A-Z]{2}$/.test(country) || (hs && !/^\d{2,10}$/.test(hs))) return response({ok:false,source:"관세청",error:"국가코드 또는 HS 품목코드 형식을 확인해 주세요.",items:[]},400);
  const {start,end}=recentTradeMonths();
  const u=new URL("https://apis.data.go.kr/1220000/nitemtrade/getNitemtradeList");
  for (const [k,v] of Object.entries({serviceKey:env.CUSTOMS_SERVICE_KEY,strtYymm:start,endYymm:end,cntyCd:country})) u.searchParams.set(k,v);
  if (hs) u.searchParams.set("hsSgn",hs);
  let upstream;
  try { upstream=await fetch(u.toString(),{headers:{accept:"application/xml, text/xml"},cf:{cacheTtl:3600,cacheEverything:true},signal:AbortSignal.timeout(10000)}); }
  catch { return response({ok:false,source:"관세청",error:"관세청 API에 연결하지 못했습니다.",items:[]},502); }
  if (!upstream.ok) return response({ok:false,source:"관세청",error:`관세청 API 응답 오류 (${upstream.status}).`,items:[]},502);
  const text=await upstream.text();
  const code=tag(text,"resultCode"), message=tag(text,"resultMsg");
  if (code && code!=="00" && code!=="0") return response({ok:false,source:"관세청",error:`관세청 API 코드 ${code}: ${message||"요청 실패"}`,items:[]},502);
  const rows=[...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(m=>m[1]).map(row=>({
    month:tag(row,"year"),country:tag(row,"statCdCntnKor1"),countryCode:tag(row,"statCd"),product:tag(row,"statKor"),hsCode:tag(row,"hsCd"),
    exportWeight:tag(row,"expWgt"),exportUsd:tag(row,"expDlr"),importWeight:tag(row,"impWgt"),importUsd:tag(row,"impDlr"),balanceUsd:tag(row,"balPayments")
  }));
  return response({ok:true,source:"관세청 품목별 국가별 수출입실적",updatedAt:new Date().toISOString(),country,count:rows.length,statistics:rows,items:[]});
}

function bizinfoRows(payload) {
  const candidates=[
    ["jsonArray.item",payload?.jsonArray?.item],
    ["jsonArray",payload?.jsonArray],
    ["response.body.items.item",payload?.response?.body?.items?.item],
    ["response.body.items",payload?.response?.body?.items],
    ["response.body.item",payload?.response?.body?.item],
    ["response.body",payload?.response?.body],
    ["data.items",payload?.data?.items],
    ["data",payload?.data],
    ["items",payload?.items],
    ["item",payload?.item]
  ];
  for (const [path,value] of candidates) {
    if (Array.isArray(value)) return {rows:value,path,valid:true};
    if (value && typeof value==="object") {
      for (const key of ["item","items","list","resultList"]) {
        const nested=value[key];
        if (Array.isArray(nested)) return {rows:nested,path:path+"."+key,valid:true};
        if (nested && typeof nested==="object") return {rows:[nested],path:path+"."+key,valid:true};
      }
      if (path==="jsonArray" || path==="response.body") return {rows:[value],path,valid:true};
    }
  }
  return {rows:[],path:"unrecognized",valid:false};
}
function periodEnd(value) {
  const text=String(value||"");
  const matches=[...text.matchAll(/(20\d{2})[-./ ]?(\d{2})[-./ ]?(\d{2})/g)];
  return matches.length?`${matches.at(-1)[1]}-${matches.at(-1)[2]}-${matches.at(-1)[3]}`:null;
}
function cleanHtml(value="") { return String(value).replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/\s+/g," ").trim(); }
function mapBizinfoSupport(row,i) {
  const title=row.title||row.pblancNm||"";
  if (!title) return null;
  const period=row.reqstMthPapersCn||row.reqstBeginEndDe||row.reqstDt||"";
  const deadline=periodEnd(period);
  const id=row.seq||row.pblancId||`support-${i}`;
  return {id:`bizinfo-${id}`,title,org:row.author||row.jrsdInsttNm||row.excInsttNm||"기업마당 공고기관",source:"기업마당",field:row.lcategory||row.pldirSportRealmLclasCodeNm||"창업·경영",kind:"지원사업",deadline,start:dateOnly(row.pubDate||row.creatPnttm)||null,budget:"공고 원문 확인",match:84,open:!deadline||new Date(deadline+"T23:59:59+09:00")>=new Date(),link:row.pblancUrl||row.link||row.pblancUrl||"https://www.bizinfo.go.kr/",description:cleanHtml(row.bsnsSumryCn||row.description||"기업마당 지원사업 API에서 수집했습니다."),requirements:`지원 대상: ${row.trgetNm||"원문 확인"}. 신청기간과 제출서류는 원문에서 확인하세요.`,idea:"사업 목적과 당사 콘텐츠·행사 역량을 대조한 뒤 제작·홍보·지역 행사 제안으로 연결합니다.",demo:false,live:true};
}
function mapBizinfoEvent(row,i) {
  const title=row.title||row.nttNm||"";
  if (!title) return null;
  const deadline=periodEnd(row.rceptPd||row.receptionPeriod||"");
  const id=row.seq||row.eventInfoId||`event-${i}`;
  const eventDate=String(row.eventPeriod||row.BeginEndDe||"").match(/20\d{2}[-./ ]?\d{2}[-./ ]?\d{2}/)?.[0];
  return {id:`bizinfo-event-${id}`,title,org:row.originOrg||row.originEngnNm||"행사 주관기관 원문 확인",source:"기업마당",field:row.lcategory||row.pldirSportRealmLclasCodeNm||row.eventType||row.eventInfoTyNm||"행사·축제",kind:row.eventType||row.eventInfoTyNm||"행사정보",deadline,start:dateOnly(eventDate||row.registDe||row.pubDate)||null,budget:"참가 조건 원문 확인",match:79,open:!deadline||new Date(deadline+"T23:59:59+09:00")>=new Date(),link:row.bizinfoUrl||row.originUrl||row.originUrlAdres||row.link||"https://www.bizinfo.go.kr/",description:cleanHtml(row.description||row.nttCn||"기업마당 행사정보 API에서 수집했습니다."),requirements:"참가 대상, 접수기간, 행사 일정과 비용을 원문에서 확인하세요.",idea:"포럼·세미나·전시 정보를 파트너 발굴과 콘텐츠 취재 기회로 검토합니다.",demo:false,live:true};
}
async function getBizinfo(env, kind) {
  const serviceKey=kind==="event"?env.BIZINFO_EVENT_KEY:env.BIZINFO_SUPPORT_KEY;
  if (!serviceKey) return response({ok:false,source:kind,error:"기업마당 서비스 키가 필요합니다.",items:[]},503);
  const isEvent=kind==="event";
  const source=isEvent?"기업마당 행사정보":"기업마당 지원사업";
  const endpoint=isEvent?"https://www.bizinfo.go.kr/uss/rss/bizinfoEventApi.do":"https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do";
  const fetchPage=async(pageIndex)=>{
    const u=new URL(endpoint);
    for (const [k,v] of Object.entries({crtfcKey:serviceKey,dataType:"json",searchCnt:"100",pageUnit:"100",pageIndex:String(pageIndex)})) u.searchParams.set(k,v);
    let upstream;
    try { upstream=await fetch(u.toString(),{headers:{accept:"application/json"},cf:{cacheTtl:300,cacheEverything:true},signal:AbortSignal.timeout(12000)}); }
    catch { return {error:"기업마당 API에 연결하지 못했습니다."}; }
    if (!upstream.ok) return {error:`기업마당 API 응답 오류 (${upstream.status}).`,upstreamStatus:upstream.status};
    const parsed=await readJsonOrApiError(upstream,"기업마당 API");
    if (parsed.error) return {error:parsed.error};
    const extracted=bizinfoRows(parsed.payload);
    if (!extracted.valid) {
      const reqErr=parsed.payload?.reqErr;
      const detail=safeUpstreamMessage(reqErr||parsed.payload?.message||parsed.payload?.error||parsed.payload?.msg,serviceKey);
      return {error:reqErr?"기업마당 API가 공고 목록 대신 요청 오류(reqErr)를 반환했습니다. 인증키·활용신청·요청 파라미터를 확인하세요.":"기업마당 응답 구조에서 공고 항목(jsonArray.item 등)을 찾지 못했습니다.",shape:"unrecognized",keys:Object.keys(parsed.payload||{}),upstreamMessage:detail};
    }
    const total=Number(extracted.rows.find(row=>row&&row.totCnt)?.totCnt||parsed.payload?.jsonArray?.totCnt||parsed.payload?.totCnt||parsed.payload?.totalCount||0);
    return {rows:extracted.rows,path:extracted.path,totalCount:total,keys:Object.keys(parsed.payload||{})};
  };
  const first=await fetchPage(1);
  if (first.error) return response({ok:false,source,layer:"upstream",error:first.error,responseShape:first.shape||null,responseKeys:first.keys||[],upstreamMessage:first.upstreamMessage||null,items:[]},502);
  const totalPages=Math.ceil((first.totalCount||first.rows.length)/100);
  const pageLimit=50;
  const targetPages=Math.min(pageLimit,Math.max(1,totalPages));
  const pages=[first];
  let pageError=null;
  for(let start=2;start<=targetPages;start+=5){
    const batch=await Promise.all(Array.from({length:Math.min(5,targetPages-start+1)},(_,i)=>fetchPage(start+i)));
    const failed=batch.find(page=>page.error);
    pages.push(...batch.filter(page=>!page.error));
    if(failed){pageError=failed.error;break;}
  }
  const rows=pages.flatMap(page=>page.rows);
  const mapper=isEvent?mapBizinfoEvent:mapBizinfoSupport;
  const mappedAll=rows.map(mapper).filter(Boolean);
  const unique=new Map();
  for(const item of mappedAll) if(!unique.has(item.id)) unique.set(item.id,item);
  const mapped=[...unique.values()];
  const duplicateCount=mappedAll.length-mapped.length;
  const filtered=mapped.filter(item=>isMediaOpportunity(item.title,item.description));
  const items=filtered.slice(0,250);
  const openCount=items.filter(item=>item.open===true).length;
  const closedCount=items.filter(item=>item.open===false).length;
  const unknownCount=items.filter(item=>item.open==null).length;
  const truncated=targetPages<totalPages;
  return response({ok:true,source,updatedAt:new Date().toISOString(),count:items.length,rawCount:rows.length,mappedCount:mapped.length,duplicateCount,filteredCount:filtered.length,excludedCount:mapped.length-filtered.length,openCount,closedCount,unknownCount,sourceTotalCount:first.totalCount||null,responseShape:first.path,responseKeys:first.keys,pagesFetched:pages.length,pageLimit,partial:!!pageError||truncated,warning:pageError||(truncated?("원천 "+first.totalCount+"건 중 "+rows.length+"건만 조회했습니다. 페이지 상한 "+pageLimit+"에 도달했습니다."):null),items});
}
async function getCultureRss(feed="notice") {
  const endpoint=feed==="press"?"https://www.mcst.go.kr/common/rss/press.jsp":"https://www.mcst.go.kr/common/rss/notice.jsp";
  const source=feed==="press"?"문화체육관광부 보도자료 RSS":"문화체육관광부 공지 RSS";
  let upstream;
  try { upstream=await fetch(endpoint,{headers:{accept:"application/rss+xml, application/xml, text/xml"},cf:{cacheTtl:600,cacheEverything:true},signal:AbortSignal.timeout(10000)}); }
  catch { return response({ok:false,source,error:"문체부 RSS에 연결하지 못했습니다.",items:[]},502); }
  if (!upstream.ok) return response({ok:false,source,error:`문체부 RSS 응답 오류 (${upstream.status}).`,items:[]},502);
  const text=await upstream.text();
  const items=[...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m,i)=>{
    const b=m[1], title=tag(b,"title"), link=tag(b,"link"), description=tag(b,"description"), pubDate=tag(b,"pubDate");
    if (!title || (feed!=="press"&&!NOTICE_TERMS.test(title))) return null;
    const date=pubDate ? new Date(pubDate) : null;
    return {id:`mcst-${feed}-${link||i}`,title,org:"문화체육관광부",source:feed==="press"?"문화체육관광부 보도자료":"문화·지역기관",field:/행사|축제|공연|전시|관광/.test(title)?"행사·축제":"콘텐츠·미디어",kind:feed==="press"?"정책 보도자료":"공고·정책 알림",deadline:null,start:date&&!Number.isNaN(date.valueOf())?date.toISOString().slice(0,10):null,budget:"원문 확인",match:76,open:true,link:link||"https://www.mcst.go.kr/",description:description||"문체부 RSS에서 수집한 게시물입니다. 지원 자격과 모집 기간은 원문에서 확인하세요.",requirements:"RSS에는 마감일과 세부 자격이 포함되지 않을 수 있습니다. 공고 원문과 첨부파일을 확인하세요.",idea:"문화·관광·콘텐츠 정책 또는 행사와 사업 기회를 원문에서 확인합니다.",demo:false,live:true};
  }).filter(Boolean).slice(0,30);
  return response({ok:true,source:"문화체육관광부 RSS",updatedAt:new Date().toISOString(),count:items.length,items});
}

function safeCustomEndpoint(raw) {
  let u;
  try { u=new URL(raw); } catch { return null; }
  const host=u.hostname.toLowerCase();
  if (u.protocol!=="https:" || u.username || u.password || (u.port && u.port!=="443")) return null;
  if (!(host==="go.kr" || host.endsWith(".go.kr"))) return null;
  if (host==="localhost" || host.endsWith(".localhost") || /^\d+(\.\d+){3}$/.test(host) || host.includes(":")) return null;
  for (const key of [...u.searchParams.keys()]) if (/^(servicekey|crtfcKey|api[_-]?key|access[_-]?token|token)$/i.test(key)) return null;
  return u;
}
function xmlBlockValue(block,names) {
  for (const name of names) {
    const match=block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`,`i`));
    if (match) return xmlText(match[1]);
  }
  return "";
}
function recordsAt(payload,path="") {
  let value=payload;
  if (path.trim()) for (const part of path.trim().split(".")) value=value?.[part];
  else value=payload?.items??payload?.data?.items??payload?.data?.item??payload?.data??payload?.response?.body?.items?.item??payload?.response?.body?.items??payload?.response?.body?.item??payload?.jsonArray??payload?.results??payload?.item??payload;
  if (value?.item!==undefined && !Array.isArray(value)) value=value.item;
  if (!Array.isArray(value)) value=value&&typeof value==="object"?[value]:[];
  return value;
}
function mapCustomRecord(row,index,name) {
  const pick=(...keys)=>{for(const key of keys){const value=row?.[key];if(value!==undefined&&value!==null&&String(value).trim())return String(value).trim()}return ""};
  const title=pick("title","pblancNm","pblancName","bidNtceNm","nttSj","subject","name","bizNm","eventNm");
  if (!title) return null;
  const link=pick("link","url","pblancUrl","bidNtceDtlUrl","detailUrl","originUrl","homepageUrl");
  const rawDate=pick("pubDate","start","startDate","registDe","creatPnttm","createdAt","ntceDt","bidNtceDt");
  const parsedDate=rawDate?new Date(rawDate):null;
  const date=parsedDate&&!Number.isNaN(parsedDate.valueOf())?parsedDate.toISOString().slice(0,10):null;
  const period=pick("deadline","endDate","reqstDt","reqstBeginEndDe","rceptEndDt","bidClseDt","closeDate","applyEnd");
  const endMatch=period.match(/(20\d{2})[-./ ]?(\d{2})[-./ ]?(\d{2})/g)?.at(-1);
  const deadline=endMatch?dateOnly(endMatch):null;
  return {id:`custom-${name}-${pick("id","seq","pblancId","eventInfoId")||index}`,title,org:pick("org","author","jrsdInsttNm","excInsttNm","agency","organNm")||name,source:name,field:pick("field","category","lcategory","supportField")||"공공사업",kind:pick("kind","type","eventType","businessType")||"지원·공모",deadline,start:date,budget:pick("budget","amount","supportBudget")||"공고 원문 확인",match:70,open:!deadline||new Date(deadline+"T23:59:59+09:00")>=new Date(),link:link.startsWith("https://")?link:"https://www.go.kr/",description:cleanHtml(pick("description","bsnsSumryCn","summary","content","contents","overview")),requirements:cleanHtml(pick("requirements","target","trgetNm","eligibility"))||"지원 자격·신청기간·제출 서류는 원문에서 확인하세요.",idea:"공고의 지원대상과 사업 목적을 검토한 뒤 당사 사업과 연결할 수 있는지 확인합니다.",demo:false,live:true};
}
function mapCustomXmlRecord(block,index,name) {
  const row={title:xmlBlockValue(block,["title","pblancNm","bidNtceNm","nttSj"]),link:xmlBlockValue(block,["link","url","pblancUrl","bidNtceDtlUrl"]),description:xmlBlockValue(block,["description","summary","bsnsSumryCn","content"]),pubDate:xmlBlockValue(block,["pubDate","registDe","createdAt","ntceDt"]),deadline:xmlBlockValue(block,["deadline","endDate","reqstDt","rceptEndDt"]),author:xmlBlockValue(block,["author","org","agency"]),category:xmlBlockValue(block,["category","lcategory"]),id:xmlBlockValue(block,["id","seq","pblancId"])};
  return mapCustomRecord(row,index,name);
}
async function collectCustomSource(request) {
  try {
    const raw=await request.text();
    if (raw.length>12000) return privateResponse({ok:false,error:"요청 크기가 너무 큽니다."},413);
    const input=JSON.parse(raw||"{}");
    const name=String(input.name||"").trim().slice(0,80),kind=input.kind==="rss"||input.kind==="xml"?input.kind:"json";
    const endpoint=safeCustomEndpoint(String(input.url||""));
    if (!name || !endpoint) return privateResponse({ok:false,error:"공공기관 HTTPS API/RSS 주소만 연결할 수 있습니다."},400);
    const authMode=input.authMode==="query"||input.authMode==="header"?input.authMode:"none";
    const authName=String(input.authName|| (authMode==="query"?"crtfcKey":"Authorization")).trim().slice(0,100);
    const apiKey=String(input.apiKey||"").trim().slice(0,2000);
    if (authMode!=="none" && (!authName || !apiKey)) return privateResponse({ok:false,error:"인증 방식과 키 값을 확인해 주세요."},400);
    if (authMode==="query" && !/^[A-Za-z0-9_.~-]{1,100}$/.test(authName)) return privateResponse({ok:false,error:"인증 파라미터 이름을 확인해 주세요."},400);
    if (authMode==="header" && (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(authName) || /^(host|cookie|set-cookie|content-length|connection|transfer-encoding)$/i.test(authName))) return privateResponse({ok:false,error:"인증 헤더 이름을 확인해 주세요."},400);
    const target=new URL(endpoint);
    const headers=new Headers({accept:kind==="json"?"application/json, application/*+json":"application/rss+xml, application/atom+xml, application/xml, text/xml"});
    if (authMode==="query") target.searchParams.set(authName,apiKey);
    if (authMode==="header") headers.set(authName,apiKey);
    let upstream;
    try { upstream=await fetch(target.toString(),{method:"GET",headers,signal:AbortSignal.timeout(12000),cache:"no-store",redirect:"manual"}); }
    catch { return privateResponse({ok:false,error:"출처 API에 연결하지 못했습니다."},502); }
    if (upstream.status>=300 && upstream.status<400) return privateResponse({ok:false,error:"출처 주소가 다른 주소로 이동해 수집을 중단했습니다. 최종 HTTPS API 주소를 입력해 주세요."},502);
    if (!upstream.ok) return privateResponse({ok:false,error:`출처 API 응답 오류 (${upstream.status}).`},502);
    const body=await upstream.text();
    if (body.length>2_000_000) return privateResponse({ok:false,error:"응답이 너무 커서 수집을 중단했습니다."},502);
    let items=[];
    if (kind==="json") {
      let payload;
      try { payload=JSON.parse(body); } catch { return privateResponse({ok:false,error:"JSON 응답을 확인하지 못했습니다. API 형식을 확인해 주세요."},502); }
      items=recordsAt(payload,String(input.itemsPath||"")).map((row,i)=>mapCustomRecord(row,i,name)).filter(Boolean);
    } else {
      const blocks=[...body.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)].map(match=>match[1]);
      items=blocks.map((block,i)=>mapCustomXmlRecord(block,i,name)).filter(Boolean);
    }
    return privateResponse({ok:true,source:name,updatedAt:new Date().toISOString(),count:items.length,items:items.slice(0,100)});
  } catch {
    return privateResponse({ok:false,error:"출처 설정 또는 응답 형식을 확인해 주세요."},400);
  }
}
async function getKstartup(env) {
  if (!env.DATA_GO_KR_SERVICE_KEY) return response({ok:false,error:"공공데이터 인증키가 서버에 설정되지 않았습니다.",items:[]},503);
  const endpoint=new URL("https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation01");
  for(const [key,value] of Object.entries({ServiceKey:env.DATA_GO_KR_SERVICE_KEY,page:"1",perPage:"100",returnType:"json"})) endpoint.searchParams.set(key,value);
  try {
    const upstream=await fetch(endpoint,{signal:AbortSignal.timeout(10000),redirect:"error"});
    if(!upstream.ok) return response({ok:false,error:`K-Startup API 응답 오류 (${upstream.status})`,items:[]},502);
    const text=await upstream.text();
    let payload;
    try { payload=JSON.parse(text); } catch {
      const code=tag(text,"returnReasonCode")||tag(text,"resultCode");
      return response({ok:false,error:code?`K-Startup 인증·서비스 오류 (${code})`:"K-Startup JSON 응답 형식을 확인해 주세요.",items:[]},502);
    }
    const rows=recordsAt(payload);
    if(!Array.isArray(payload?.data)&&!Array.isArray(payload?.items)&&!payload?.response&&!Array.isArray(payload)) return response({ok:false,error:"K-Startup 응답 항목 또는 인증 상태를 확인해 주세요.",items:[]},502);
    const items=rows.map((row,index)=>{
      const title=cleanHtml(row.biz_pbanc_nm||"");if(!title)return null;
      let link=String(row.detl_pg_url||"").trim();if(link.startsWith("www.k-startup.go.kr/"))link="https://"+link;
      const item=mapCustomRecord({title,link,id:row.pbanc_sn||link||title,start:dateOnly(row.pbanc_rcpt_bgng_dt),deadline:dateOnly(row.pbanc_rcpt_end_dt),org:row.pbanc_ntrp_nm||row.sprv_inst,description:row.pbanc_ctnt,requirements:row.aply_trgt_ctnt||row.aply_trgt},index,"K-Startup");
      const fieldText=String(row.supt_biz_clsfc||"");
      const flag=String(row.rcrt_prgs_yn||row.Rcrt_prgs_yn||"").toUpperCase();
      return {...item,id:"kstartup-"+encodeURIComponent(String(row.pbanc_sn||link||title)),field:/행사|네트워/.test(fieldText)?"행사·축제":/기술|R&D/.test(fieldText)?"기술·R&D":"창업·경영",kind:"창업지원",open:flag==="N"?false:item.open};
    }).filter(Boolean);
    return response({ok:true,source:"K-Startup",count:items.length,items,updatedAt:new Date().toISOString()});
  } catch { return response({ok:false,error:"K-Startup API 연결 실패 또는 응답 시간 초과",items:[]},502); }
}
async function getMsit(env) {
  if (!env.DATA_GO_KR_SERVICE_KEY) return response({ok:false,error:"공공데이터 인증키가 서버에 설정되지 않았습니다.",items:[]},503);
  const endpoint=new URL("https://apis.data.go.kr/1721000/msitannouncementinfo/businessAnnouncMentList");
  for(const [key,value] of Object.entries({serviceKey:env.DATA_GO_KR_SERVICE_KEY,pageNo:"1",numOfRows:"10",returnType:"xml"})) endpoint.searchParams.set(key,value);
  try {
    const upstream=await fetch(endpoint,{signal:AbortSignal.timeout(10000),redirect:"error"});
    if(!upstream.ok) return response({ok:false,error:`과기정통부 API 응답 오류 (${upstream.status})`,items:[]},502);
    const text=await upstream.text();
    const code=tag(text,"resultCode")||tag(text,"returnReasonCode");
    if(code && !["00","0"].includes(code)) return response({ok:false,error:`과기정통부 API 코드 ${code}: ${tag(text,"resultMsg")||tag(text,"returnAuthMsg")||"요청 실패"}`,items:[]},502);
    const rows=[...text.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
    const items=rows.map(([_,block],index)=>{
      const link=tag(block,"viewUrl"),title=tag(block,"subject");
      const item=mapCustomRecord({title,link,pubDate:tag(block,"pressDt"),org:tag(block,"deptName"),id:link||title},index,"과학기술정보통신부 사업공고");
      return item?{...item,id:"msit-"+encodeURIComponent(link||title),field:"기술·R&D",kind:"사업공고"}:null;
    }).filter(Boolean);
    if(!code) return response({ok:false,error:"과기정통부 API 응답 형식 또는 인증 상태를 확인해 주세요.",items:[]},502);
    return response({ok:true,source:"과기정통부",count:items.length,items,updatedAt:new Date().toISOString()});
  } catch { return response({ok:false,error:"과기정통부 API 연결 실패 또는 응답 시간 초과",items:[]},502); }
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if (request.method==="POST" && url.pathname==="/api/custom-source") return collectCustomSource(request);
    if (request.method!=="GET") return new Response("Method not allowed",{status:405,headers:{allow:"GET, POST"}});
    if (url.pathname==="/api/g2b") return getG2B(env);
    if (url.pathname==="/api/msit") return getMsit(env);
    if (url.pathname==="/api/kstartup") return getKstartup(env);
    if (url.pathname==="/api/customs-trade") return getCustomsTrade(env,url);
    if (url.pathname==="/api/bizinfo/support") return getBizinfo(env,"support");
    if (url.pathname==="/api/bizinfo/events") return getBizinfo(env,"event");
    if (url.pathname==="/api/mcst-rss") return getCultureRss("notice");
    if (url.pathname==="/api/mcst-press-rss") return getCultureRss("press");
    if (url.pathname!=="/") return new Response("Not found",{status:404});
    return new Response(page,{headers:{"content-type":"text/html; charset=utf-8","x-content-type-options":"nosniff","referrer-policy":"strict-origin-when-cross-origin"}});
  },
};
