import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {registerAnonymousQuoteRoutes,signGuestClaim,verifyGuestClaim,normalizeGuestAddress,sameGuestProperty} from "./anonymous-quote";
for (const [left,right,expected] of [
  ["100 Main St, Unit 2, Tampa, FL 33607","100 Main St, Unit 5, Tampa, FL 33607",false],
  ["100 Main St, Tampa, FL 33607","100 Main St, Apt 5, Tampa, FL 33607",false],
  ["12345 Main St, Tampa, FL","12345 Main St, Orlando, FL",false],
  ["12345 Main Street, Tampa, Florida","12345 Main St, Tampa, FL",true],
  ["7400 36th Ave N, St Petersburg, FL 33710","7400 36th Ave N, Kenneth City, FL 33710",true],
  ["7400 36th Ave N, St Petersburg, FL 33710","7400 36th Ave S, Kenneth City, FL 33710",false],
  ["100 Main St, #2, Tampa, FL 33607","100 Main St, #5, Tampa, FL 33607",false],
  ["100 Main St, Ste 2, Tampa, FL 33607","100 Main Street, Suite 2, Other City, Florida 33607, USA",true],
  ["100 Main St, Apt 2, Tampa, FL","100 Main St, Apt 2, Orlando, FL 33607",false],
] as const) test(`property identity regression: ${left} vs ${right}`,()=>{
  assert.equal(sameGuestProperty(left,right),expected);
  assert.equal(sameGuestProperty(right,left),expected);
});
test("same street and ZIP tolerate canonical city spelling but not another unit or ZIP",()=>{
  assert.equal(sameGuestProperty("7400 36th Ave N, Saint Petersburg, FL 33710","7400 36th Avenue North, St Pete, Florida 33710, USA"),true);
  assert.equal(sameGuestProperty("7400 36th Ave N, St Pete, FL 33710","7400 36th Ave N, St Pete, FL 33711"),false);
  assert.equal(sameGuestProperty("7400 36th Ave N Unit 1, St Pete, FL 33710","7400 36th Ave N Unit 2, St Pete, FL 33710"),false);
});

test("anonymous claim is signed, expiring, and address-normalized",()=>{
  const claim={id:"test",quoteType:"purchase",address:normalizeGuestAddress("3102 W Nassau St, Tampa, FL 33607, USA"),expires:2000};
  const token=signGuestClaim(claim,"test-signing-key");
  assert.deepEqual(verifyGuestClaim(token,"test-signing-key",1000),claim);
  assert.equal(verifyGuestClaim(token+"x","test-signing-key",1000),null);
  assert.equal(verifyGuestClaim(token,"other-key",1000),null);
  assert.equal(verifyGuestClaim(token,"test-signing-key",2001),null);
  assert.equal(claim.address,"3102 w nassau st tampa fl 33607");
});

test("each quote type gets one address-bound run; signed-in requests bypass the quota",async()=>{
  const previous=process.env.SESSION_SECRET;
  process.env.SESSION_SECRET="anonymous-route-test-secret";
  const app=express();app.use(express.json());
  registerAnonymousQuoteRoutes(app,async req=>req.get("Authorization")==="Bearer valid-test-session");
  app.post("/api/property-tax/quick",(_req,res)=>res.json({ok:true}));
  app.post("/api/leads/notify-new-scenario",(_req,res)=>res.json({sent:true}));
  const lookupPaths=["/api/property-tax/hillsborough","/api/zillow-property-lookup","/api/properties/search","/api/properties/zestimate","/api/properties/lookup-by-address"];
  for(const path of lookupPaths)app.post(path,(_req,res)=>res.json({ok:true}));
  app.get("/api/ami",(_req,res)=>res.json({ok:true}));
  app.post("/api/fub/showing-request",(_req,res)=>res.json({ok:true}));
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
  try {
    for(const quoteType of ["purchase","cash","refinance","insurance","seller","rent"]){
      const headers:Record<string,string>={"Content-Type":"application/json","User-Agent":`test-${quoteType}`};
      const body={quoteType,address:"3102 W Nassau St, Tampa, FL 33607"};
      const start=await fetch(base+"/api/anonymous-quote/start",{method:"POST",headers,body:JSON.stringify(body)});
      assert.equal(start.status,200);
      headers.Cookie=start.headers.get("set-cookie")!.split(";")[0];
      assert.match(start.headers.get("set-cookie")!,/HttpOnly/i);
      const post=(path:string,data:unknown)=>fetch(base+path,{method:"POST",headers,body:JSON.stringify(data)});
      if(quoteType==="purchase"){
        const formatted="3102 West Nassau Street, Tampa, Florida 33607, USA";
        assert.equal((await post("/api/anonymous-quote/start",{...body,address:formatted})).status,200);
        for(const path of lookupPaths){
          const field=path.includes("zillow")?"addressOrUrl":path.endsWith("search")?"location":"address";
          assert.equal((await post(path,{[field]:formatted})).status,200,path);
          assert.equal((await post(path,{[field]:"3104 W Nassau St, Tampa FL 33607"})).status,401,path);
          const {Cookie,...noCookie}=headers;
          assert.equal((await fetch(base+path,{method:"POST",headers:noCookie,body:JSON.stringify({[field]:formatted})})).status,401,path);
        }
        assert.equal((await fetch(base+"/api/ami?address="+encodeURIComponent(formatted),{headers})).status,200);
        assert.equal((await fetch(base+"/api/ami?address="+encodeURIComponent(formatted))).status,401);
        assert.equal((await post("/api/property-tax/hillsborough",{address:"999 Other Street, Tampa FL 33607",addressOrUrl:formatted,location:formatted})).status,401,"extraneous fields cannot bypass the address check");
        for(const [path,field] of [
          ["/api/properties/search/","location"],["/API/PROPERTIES/SEARCH","location"],
          ["/api/zillow-property-lookup/","addressOrUrl"],["/API/zillow-property-lookup","addressOrUrl"],
        ]){
          assert.equal((await post(path,{address:formatted,[field]:"999 Other Street, Tampa FL 33607"})).status,401,path);
          assert.equal((await post(path,{address:"999 Other Street, Tampa FL 33607",[field]:formatted})).status,200,path);
        }
        assert.equal((await post("/api/fub/showing-request",{})).status,401);
        assert.equal((await fetch(base+"/api/fub/showing-request",{method:"POST",headers:{...headers,Authorization:"Bearer valid-test-session"},body:"{}"})).status,200);
      }
      assert.equal((await post("/api/anonymous-quote/start",body)).status,200);
      assert.equal((await post("/api/anonymous-quote/start",{...body,address:"7400 36th Ave N, St Petersburg FL 33710"})).status,401);
      assert.equal((await post("/api/anonymous-quote/start",{...body,quoteType:quoteType==="cash"?"purchase":"cash"})).status,200);
      assert.equal((await post("/api/property-tax/quick",{address:body.address})).status,200);
      assert.equal((await post("/api/property-tax/quick",{address:"different address"})).status,401);
      assert.equal((await post("/api/leads/notify-new-scenario",{})).status,401);
      delete headers.Cookie;
      assert.equal((await post("/api/anonymous-quote/start",{...body,address:"different address"})).status,401,"cookie deletion cannot immediately reset coarse device quota");
      headers.Authorization="Bearer valid-test-session";
      assert.equal((await post("/api/anonymous-quote/start",{...body,address:"different address"})).status,200);
    }
  }finally {
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(previous===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=previous;
  }
});

test("native clients can reuse the signed guest claim from the response header", async () => {
  const previous=process.env.SESSION_SECRET;
  process.env.SESSION_SECRET="anonymous-route-test-secret";
  const app=express();app.use(express.json());
  registerAnonymousQuoteRoutes(app,async req=>req.get("Authorization")==="Bearer valid-test-session");
  app.post("/api/property-tax/quick",(_req,res)=>res.json({ok:true}));
  const server=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>server.once("listening",resolve));
  const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
  try {
    const start=await fetch(base+"/api/anonymous-quote/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({quoteType:"purchase",address:"3102 W Nassau St, Tampa, FL 33607"})});
    assert.equal(start.status,200);
    const payload=await start.json() as {guestToken?:string};
    assert.equal(typeof payload.guestToken,"string");
    assert.ok((payload.guestToken??"").length>20);
    const withHeader=await fetch(base+"/api/property-tax/quick",{method:"POST",headers:{"Content-Type":"application/json","X-Havo-Guest-Quote":payload.guestToken!},body:JSON.stringify({address:"3102 W Nassau St, Tampa, FL 33607"})});
    assert.equal(withHeader.status,200);
    const other=await fetch(base+"/api/property-tax/quick",{method:"POST",headers:{"Content-Type":"application/json","X-Havo-Guest-Quote":payload.guestToken!},body:JSON.stringify({address:"999 Other Street, Tampa FL 33607"})});
    assert.equal(other.status,401);
    const cookieOnly=await fetch(base+"/api/property-tax/quick",{method:"POST",headers:{"Content-Type":"application/json",Cookie:start.headers.get("set-cookie")!.split(";")[0]},body:JSON.stringify({address:"3102 W Nassau St, Tampa, FL 33607"})});
    assert.equal(cookieOnly.status,200);
  } finally {
    server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(previous===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=previous;
  }
});

test("signed-in property lookups need no first-quote cookie", async () => {
  const app = express();
  app.use(express.json());
  registerAnonymousQuoteRoutes(app, async req => req.get("Authorization") === "Bearer valid-test-session");
  const paths = ["/api/properties/lookup-by-address", "/api/properties/zestimate", "/api/zillow-property-lookup"];
  for (const path of paths) app.post(path, (_req, res) => res.json({ok:true}));
  app.get("/api/flood-zone", (_req, res) => res.json({ok:true}));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as {port:number}).port}`;
  try {
    for (const path of paths) {
      assert.equal((await fetch(base + path, {method:"POST", headers:{Authorization:"Bearer valid-test-session","Content-Type":"application/json"},body:JSON.stringify({address:"7400 36th Ave N",addressOrUrl:"7400 36th Ave N"})})).status, 200);
    }
    assert.equal((await fetch(base + "/api/flood-zone?address=test", {headers:{Authorization:"Bearer valid-test-session"}})).status,200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
