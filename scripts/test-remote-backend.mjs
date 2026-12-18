import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  RemoteServer, RemoteError, roleToken, authenticateRole, validateRemotePng,
  clientIdentity, remoteConfiguration, getRemoteServer, REMOTE_MAX_IMAGE_BYTES,
} from "../src/lib/remote-server.ts";

const secret = "test-only-secret-".repeat(4);
let now = Date.parse("2026-12-18T08:00:00Z");
const clone = value => structuredClone(value);
const rejectCode = (promise, code) => assert.rejects(promise, error => error instanceof RemoteError && error.code === code);
const rooms = new Map();
const batches = new Map();
const objects = new Map();
let failStorageDelete = false;
let commitDelay = null;
const removed = [];
const repo = {
  async createRoom(id, frameId, filterId) {
    const room = { id, frame_id: frameId, filter_id: filterId, created_at: new Date(now).toISOString(), expires_at: new Date(now + 48*3600_000).toISOString(), left_batch: null, right_batch: null };
    rooms.set(id, room); return clone(room);
  },
  async room(id) { return rooms.has(id) ? clone(rooms.get(id)) : null; },
  async batch(id) { return batches.has(id) ? clone(batches.get(id)) : null; },
  async createBatch(roomId, id, side, capturedAt) {
    const r = rooms.get(roomId);
    if (Date.parse(r.expires_at) <= now) throw new RemoteError(410, "REMOTE_EXPIRED", "expired");
    if (side === "guest" && !r.left_batch) throw new RemoteError(409, "REMOTE_HOST_NOT_READY", "host");
    if (r[side === "owner" ? "left_batch" : "right_batch"]) throw new RemoteError(409, "REMOTE_SIDE_COMPLETE", "done");
    const b = { id, room_id: roomId, side, captured_at: capturedAt, paths: [0,1,2,3].map(i => `${roomId}/${id}/${i}.png`), created_at: new Date(now).toISOString(), last_cleanup_at: null };
    batches.set(id,b); return clone(b);
  },
  async complete(roomId, batchId, side) {
    if (commitDelay) await commitDelay();
    // Models the RPC's locked transaction: recheck state after any waiting.
    const r = rooms.get(roomId), b = batches.get(batchId), key = side === "owner" ? "left_batch" : "right_batch";
    if (Date.parse(r.expires_at) <= now) throw new RemoteError(410,"REMOTE_EXPIRED","expired");
    if (!b || b.room_id !== roomId || b.side !== side) throw new RemoteError(403,"REMOTE_INVALID_BATCH","batch");
    if (r[key] && r[key] !== batchId) throw new RemoteError(409,"REMOTE_SIDE_COMPLETE","done");
    r[key] = batchId; return clone(r);
  },
  async rate() {},
  async expiredBatches(limit) {
    return [...batches.values()].filter(b => {
      const r=rooms.get(b.room_id);
      return Date.parse(r.expires_at) <= now || (Date.parse(b.created_at) < now-2.25*3600_000 && b.id!==r.left_batch && b.id!==r.right_batch);
    }).slice(0,limit).map(b => ({ batch: clone(b), expiredRoom: Date.parse(rooms.get(b.room_id).expires_at) <= now }));
  },
  async removeBatch(id) { batches.delete(id); },
  async markBatchCleaned(id) { batches.get(id).last_cleanup_at = new Date(now).toISOString(); },
  async purgeExpiredMetadata() {
    for (const r of rooms.values()) {
      const bs=[...batches.values()].filter(b=>b.room_id===r.id);
      if (Date.parse(r.expires_at) < now-2.25*3600_000 && bs.every(b=>Date.parse(b.last_cleanup_at) >= Date.parse(r.expires_at)+2*3600_000)) {
        for(const b of bs) batches.delete(b.id);
        rooms.delete(r.id);
      }
    }
  },
};
const signedReadTimes=[];
const storage = {
  async signUpload(path) { return `https://storage.test/upload/${path}?token=upload-only`; },
  async signRead(paths, seconds) { signedReadTimes.push(seconds); return paths.map(path=>`https://storage.test/read/${path}?expires=${seconds}`); },
  async download(path) { if (!objects.has(path)) throw new RemoteError(422,"REMOTE_UPLOAD_INCOMPLETE","missing"); return objects.get(path); },
  async remove(paths) { if(failStorageDelete) throw new Error("storage offline"); for(const path of paths) { objects.delete(path); removed.push(path); } },
};
const server = new RemoteServer(repo, storage, secret, ()=>now);
const png = await sharp({create:{width:160,height:120,channels:3,background:"#d9aa8c"}}).png().toBuffer();
const upload = async (room,side) => {
  const token=side==="owner"?room.ownerToken:room.inviteToken;
  const batch=await server.createUploads(room.roomId,token,{capturedAt:[now-3000,now-2000,now-1000,now]});
  for(const path of batches.get(batch.batchId).paths) objects.set(path,png);
  return batch;
};

// Role capabilities bind both room and operation; knowing an ID is insufficient.
const a=await server.createRoom({frameId:"frame-2",filterId:"koreanSoftBeauty"},"hash");
const b=await server.createRoom({frameId:"frame-3",filterId:"vintage-bw-film"},"hash");
assert.equal(authenticateRole(secret,a.roomId,a.ownerToken),"owner");
assert.throws(()=>authenticateRole(secret,b.roomId,a.ownerToken),{code:"REMOTE_UNAUTHORIZED"});
assert.throws(()=>authenticateRole(secret,a.roomId,a.ownerToken.replace("owner.","guest.")),{code:"REMOTE_UNAUTHORIZED"});
assert.throws(()=>authenticateRole(secret,"../x",a.ownerToken),{code:"REMOTE_NOT_FOUND"});
await rejectCode(server.getRoom(a.roomId,a.viewToken),"REMOTE_NOT_READY");
await rejectCode(server.createUploads(a.roomId,a.viewToken,{capturedAt:[now,now,now,now]}),"REMOTE_READ_ONLY");
await rejectCode(server.createUploads(a.roomId,a.inviteToken,{capturedAt:[now,now,now,now]}),"REMOTE_HOST_NOT_READY");
await rejectCode(server.createRoom({frameId:"frame-4",filterId:"classic"},"hash"),"REMOTE_INVALID_OPTIONS");
await rejectCode(server.createRoom({frameId:["frame-1"],filterId:"classic"},"hash"),"REMOTE_INVALID_OPTIONS");
for(const capturedAt of [[],[now,now,now],[now,now,now,"today"],[now,now,now,now+600_000]]) await rejectCode(server.createUploads(a.roomId,a.ownerToken,{capturedAt}),"REMOTE_INVALID_PHOTOS");
console.log("PASS role isolation, frame/filter allowlist, viewer restrictions, capture validation");

await validateRemotePng(png);
await rejectCode(validateRemotePng(new Uint8Array(REMOTE_MAX_IMAGE_BYTES+1)),"REMOTE_INVALID_IMAGE");
await rejectCode(validateRemotePng(Buffer.from("not a picture")),"REMOTE_INVALID_IMAGE");
await rejectCode(validateRemotePng(png.subarray(0,50)),"REMOTE_INVALID_IMAGE");
const tiny=await sharp({create:{width:8,height:8,channels:3,background:"white"}}).png().toBuffer();
await rejectCode(validateRemotePng(tiny),"REMOTE_INVALID_IMAGE");
const oversized=await sharp({create:{width:4097,height:64,channels:3,background:"white"}}).png().toBuffer();
await rejectCode(validateRemotePng(oversized),"REMOTE_INVALID_IMAGE");
console.log("PASS full PNG decode, corrupt/truncated/oversized/tiny images rejected");

const left=await upload(a,"owner");
await rejectCode(server.complete(b.roomId,b.ownerToken,{batchId:left.batchId}),"REMOTE_INVALID_BATCH");
const missingPath=batches.get(left.batchId).paths[3]; objects.delete(missingPath);
await rejectCode(server.complete(a.roomId,a.ownerToken,{batchId:left.batchId}),"REMOTE_UPLOAD_INCOMPLETE");
assert.equal(rooms.get(a.roomId).left_batch,null);
objects.set(missingPath,png);
const host=await server.complete(a.roomId,a.ownerToken,{batchId:left.batchId});
assert.equal(host.status,"awaiting_guest"); assert.equal(host.left.length,4); assert.equal(host.right.length,0);
assert.equal(host.frameId,"frame-2"); assert.equal(host.filterId,"koreanSoftBeauty");
assert.equal((await server.complete(a.roomId,a.ownerToken,{batchId:left.batchId})).left.length,4);
await rejectCode(server.createUploads(a.roomId,a.ownerToken,{capturedAt:[now,now,now,now]}),"REMOTE_SIDE_COMPLETE");
const guestSnapshot=await server.getRoom(a.roomId,a.inviteToken); assert.equal(guestSnapshot.inviteToken,undefined); assert.equal(guestSnapshot.viewToken,undefined);
console.log("PASS exactly four objects required, immutable host side, lost-response retry idempotence");

const right1=await upload(a,"guest"), right2=await upload(a,"guest");
const race=await Promise.allSettled([server.complete(a.roomId,a.inviteToken,{batchId:right1.batchId}),server.complete(a.roomId,a.inviteToken,{batchId:right2.batchId})]);
assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
assert.equal(race.find(x=>x.status==="rejected").reason.code,"REMOTE_SIDE_COMPLETE");
const final=await server.getRoom(a.roomId,a.viewToken);
assert.equal(final.left.length,4); assert.equal(final.right.length,4); assert.equal(final.status,"complete");
assert.equal(final.inviteToken,undefined); assert.equal(final.role,"viewer");
await rejectCode(server.complete(a.roomId,a.inviteToken,{batchId:left.batchId}),"REMOTE_INVALID_BATCH");
console.log("PASS concurrent guest completion has one winner, result restores eight images with original frame/filter");

const late=await upload(b,"owner");
commitDelay=async()=>{now=Date.parse(rooms.get(b.roomId).expires_at)+1;};
await rejectCode(server.complete(b.roomId,b.ownerToken,{batchId:late.batchId}),"REMOTE_EXPIRED");
assert.equal(rooms.get(b.roomId).left_batch,null); commitDelay=null;
for(const token of [b.ownerToken,b.inviteToken,b.viewToken]) await rejectCode(server.getRoom(b.roomId,token),"REMOTE_EXPIRED");
await rejectCode(server.createUploads(b.roomId,b.ownerToken,{capturedAt:[now,now,now,now]}),"REMOTE_EXPIRED");
console.log("PASS room expiry enforced on read/upload and rechecked during atomic commit");

const draftRoom=await server.createRoom({frameId:"frame-1",filterId:"classic"},"hash");
const draft=await upload(draftRoom,"owner");
now+=2.1*3600_000;
await rejectCode(server.complete(draftRoom.roomId,draftRoom.ownerToken,{batchId:draft.batchId}),"REMOTE_BATCH_EXPIRED");
now+=.2*3600_000; await server.cleanup();
assert(!batches.has(draft.batchId)); assert(rooms.has(draftRoom.roomId));
console.log("PASS abandoned upload commit expires before the 15-minute cleanup grace, active room retained");

// Signed reads can never outlive the remaining room lifetime.
// Earlier cleanup may have purged expired room A; use a fresh completed fixture.
const remainingRoom=await server.createRoom({frameId:"frame-1",filterId:"classic"},"hash");
const remainingBatch=await upload(remainingRoom,"owner");
await server.complete(remainingRoom.roomId,remainingRoom.ownerToken,{batchId:remainingBatch.batchId});
rooms.get(remainingRoom.roomId).expires_at=new Date(now+37_900).toISOString();
await server.getRoom(remainingRoom.roomId,remainingRoom.ownerToken); assert.equal(signedReadTimes.at(-1),37);
assert(signedReadTimes.every(seconds=>seconds>0&&seconds<=300));
const identity=clientIdentity(new Headers({"x-forwarded-for":"198.51.100.19"}),secret);
assert.match(identity,/^[0-9a-f]{64}$/); assert(!identity.includes("198.51.100.19"));
assert.notEqual(identity,clientIdentity(new Headers({"x-forwarded-for":"198.51.100.20"}),secret));
console.log("PASS bounded signed-read lifetime and hashed visitor identity");

// Cleanup retains manifests on failures and while a signed upload can replay.
now+=60_000; failStorageDelete=true;
await assert.rejects(server.cleanup()); assert(batches.has(remainingBatch.batchId));
failStorageDelete=false; await server.cleanup(); assert(!objects.has(batches.get(remainingBatch.batchId).paths[0])); assert(batches.has(remainingBatch.batchId));
const replay=batches.get(remainingBatch.batchId).paths[0]; objects.set(replay,png);
await server.cleanup(); assert(!objects.has(replay)); assert(batches.has(remainingBatch.batchId));
now+=2.5*3600_000; await server.cleanup(); assert(!rooms.has(remainingRoom.roomId)); assert(!batches.has(remainingBatch.batchId));
console.log("PASS failed delete retains manifests, late-upload replay deleted, final purge after capability expiry");

// Exercise the official SDK wire contract without network or live credentials.
const originalFetch=globalThis.fetch;
const envKeys=["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","REMOTE_LINK_SECRET","REMOTE_CLEANUP_SECRET"];
const saved=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
for(const key of envKeys) delete process.env[key];
assert.throws(remoteConfiguration,{code:"REMOTE_NOT_CONFIGURED"});
process.env.SUPABASE_URL="https://remote-sdk.test"; process.env.SUPABASE_SERVICE_ROLE_KEY="test-service-key";
process.env.REMOTE_LINK_SECRET=secret; process.env.REMOTE_CLEANUP_SECRET="cleanup".repeat(8);
const sdkRoom=await repo.createRoom(randomUUID(),"frame-1","classic");
const sdkBatch=await repo.createBatch(sdkRoom.id,randomUUID(),"owner",[now,now,now,now]);
let signed=0, sawService=false;
globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  const h=new Headers(init.headers); sawService ||= h.get("apikey")==="test-service-key";
  if(url.pathname==="/rest/v1/remote_rooms") return Response.json(sdkRoom);
  if(url.pathname==="/rest/v1/rpc/remote_create_batch") return Response.json(sdkBatch);
  if(url.pathname.startsWith("/storage/v1/object/upload/sign/")) {
    assert.notEqual(h.get("x-upsert"),"true"); signed++;
    return Response.json({url:`/object/upload/sign/remote-photos/${sdkBatch.paths[signed-1]}?token=fake`});
  }
  throw new Error(`Unexpected SDK URL ${url.pathname}`);
};
try {
  const sdk=getRemoteServer(); sdk.now=()=>now;
  const grant=await sdk.createUploads(sdkRoom.id,roleToken(secret,sdkRoom.id,"owner"),{capturedAt:[now,now,now,now]});
  assert.equal(grant.uploads.length,4); assert.equal(signed,4); assert(sawService);
  assert(grant.uploads.every(item=>item.url.startsWith("https://remote-sdk.test/storage/v1/object/upload/sign/")));
} finally {
  globalThis.fetch=originalFetch;
  for(const key of envKeys) { if(saved[key]===undefined) delete process.env[key]; else process.env[key]=saved[key]; }
}
console.log("PASS unconfigured fail-closed and official Supabase SDK immutable signed-upload wire contract");
console.log("Remote backend contract checks passed. Live PostgreSQL/RLS/cron delivery needs configured Supabase deployment.");
