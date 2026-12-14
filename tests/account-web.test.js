import assert from "node:assert/strict";
import { createAccount } from "../js/account.js";

function setup({ signedIn = true } = {}) {
  const el = { dataset: {}, querySelector: () => el, replaceChildren() {} };
  const listeners = new Map();
  globalThis.document = {
    hidden: false, querySelector: () => el, querySelectorAll: () => [],
    createElement: () => ({ content: { firstElementChild: { ...el } } }),
    getElementById: () => null,
    addEventListener: (name, fn) => listeners.set(name, fn),
  };
  el.append = () => {};
  globalThis.window = { addEventListener: (name, fn) => listeners.set(name, fn) };
  const store = new Map(signedIn ? [["test:session", "nms_test"]] : []);
  const calls = [];
  let streak = 3;
  let applied = null;
  let offline = false;
  let heldRead;
  const response = (body) => ({ ok: true, status: 200, json: async () => body });
  const account = () => ({
    id: "test-account", social: { groups: [] },
    stats: { played: streak, wins: streak, streak, maxStreak: streak, dist: [] },
  });
  const client = createAccount({
    prefix: "test", readStore: (key, fallback) => store.get(key) ?? fallback,
    writeStore: (key, value) => store.set(key, value),
    setStats: (next) => { applied = next.streak; },
    getFriends: () => ({}), setFriends() {}, toast() {},
    fetchImpl: async (url, init) => {
      calls.push([url, init.method]);
      if (url === "/api/config") return response({ accounts: true });
      if (offline) throw new Error("offline");
      const body = { account: account() };
      if (init.method === "GET" && heldRead) await heldRead;
      return response(body);
    },
  });
  return { client, calls, store, fire: (name) => listeners.get(name)(), get applied() { return applied; },
    set streak(value) { streak = value; }, set offline(value) { offline = value; }, holdRead(promise) { heldRead = promise; } };
}

const live = setup();
await live.client.init();
assert.equal(live.applied, 3);
live.streak = 4;
document.hidden = true;
await live.fire("visibilitychange");
assert.equal(live.applied, 3);
document.hidden = false;
await Promise.all([live.fire("visibilitychange"), live.fire("online")]);
assert.equal(live.applied, 4);
assert.equal(live.calls.filter(([path, method]) => path === "/api/account" && method === "GET").length, 2);

live.streak = 5;
live.offline = true;
live.client.recordGame({ puzzle: { dateKey: "2026-12-10" }, status: "won", guesses: ["Name"] });
await new Promise(setImmediate);
assert.equal(live.store.get("test:accountPending").length, 1);
const before = live.calls.length;
await live.fire("visibilitychange");
assert.deepEqual(live.calls.slice(before), [["/api/account/result", "POST"]]);
assert.equal(live.applied, 4);
live.offline = false;
await live.fire("online");
assert.equal(live.applied, 5);
assert.deepEqual(live.store.get("test:accountPending"), []);

let release;
live.holdRead(new Promise(resolve => { release = resolve; }));
const staleRead = live.fire("online");
await new Promise(setImmediate);
live.streak = 6;
live.client.recordGame({ puzzle: { dateKey: "2026-12-11" }, status: "won", guesses: ["Name"] });
await new Promise(setImmediate);
assert.equal(live.applied, 6);
release();
await staleRead;
assert.equal(live.applied, 6);

const guest = setup({ signedIn: false });
await guest.client.init();
await guest.fire("online");
await guest.fire("visibilitychange");
assert.deepEqual(guest.calls, [["/api/config", undefined]]);
console.log("account-web: visibility, reconnect, pending results, stale response and guest checks passed");
