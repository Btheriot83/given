import assert from "node:assert/strict";
import { createAudio } from "../js/audio.js";

let resumeFanfare;
const calls = [];
const audioParam = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} };
globalThis.window = {
  AudioContext: class {
    currentTime = 0;
    state = "running";
    createGain() { return { gain: { ...audioParam }, connect() {} }; }
    createBuffer() { return { name: "blip" }; }
    createBufferSource() {
      return {
        connect(target) { return target; },
        start() { calls.push(["start", this.buffer?.name]); },
        stop() { calls.push(["stop", this.buffer?.name]); },
      };
    }
    decodeAudioData(data, resolve) { resolve({ name: data, duration: 1 }); }
  },
};
globalThis.fetch = async (url) => {
  if (url.endsWith("/win_fanfare.m4a")) await new Promise(resolve => { resumeFanfare = resolve; });
  return { ok: true, arrayBuffer: async () => url };
};
const audio = createAudio({ music: false });
audio.unlock();
const pending = audio.playWin(false);
audio.cancelWin();
resumeFanfare();
await pending;
assert.equal(audio.debug().holding, false);
assert.ok(!calls.some(([, name]) => name?.includes("fanfare") || name?.includes("sparkle")));

await audio.playWin(false);
assert.ok(calls.some(([op, name]) => op === "start" && name.endsWith("/win_fanfare.m4a")));
audio.cancelWin();
assert.ok(calls.some(([op, name]) => op === "stop" && name.endsWith("/win_fanfare.m4a")));
assert.equal(audio.debug().holding, false);
console.log("audio: pending and scheduled win cues cancel");
