import { readFileSync } from "fs";
import { describeName } from "../js/name-notes.js";
import { normalizeGroup, rankEntries, validDateKey, validateResult } from "../js/leaderboard-core.js";
import {
  evaluateGuess,
  validateGuess,
  pickDailyPuzzle,
  pickObscurePuzzle,
  pickLongPuzzle,
  pickRandomPuzzle,
  normalizePracticeLength,
  checkHardMode,
  createGame,
  migrateSavedGame,
  typeLetter,
  backspace,
  submitGuess,
  shareGrid,
  utcDateKey,
  puzzleNumber,
  bestKeyStates,
  applyStreak,
  shiftDateKey,
  dailyOrder,
  MAX_GUESSES,
  PLAY_LENGTH,
  dateKeyFromPuzzleNumber,
  FAMILIAR_START_DATE,
  historyEndDate,
} from "../js/engine.js";

const names = JSON.parse(readFileSync(new URL("../data/names.json", import.meta.url)));
const nameNotes = JSON.parse(readFileSync(new URL("../data/name-notes.json", import.meta.url)));
const answerPools = JSON.parse(readFileSync(new URL("../data/answer-pools.json", import.meta.url)));

for (const status of ["won", "lost", "playing"]) {
  const saved = { puzzle: { dateKey: "2026-09-27" }, status };
  equal(historyEndDate("2026-09-27", saved), status === "playing" ? "2026-09-26" : "2026-09-27", "archive guards today's answer");
  equal(historyEndDate("2026-09-28", saved), "2026-09-27", "yesterday's finished game does not reveal today");
}
equal(historyEndDate("2026-09-27", null), "2026-09-26", "archive includes missed past days without a save");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function equal(a, b, msg) {
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  if (left !== right) throw new Error(`${msg || "assert"}: ${left} !== ${right}`);
}

equal(evaluateGuess("BETH", "BETH"), ["correct", "correct", "correct", "correct"], "exact");
equal(evaluateGuess("BERT", "BETH"), ["correct", "correct", "absent", "present"], "bert vs beth");
equal(evaluateGuess("ELLE", "ELLA"), ["correct", "correct", "correct", "absent"], "elle vs ella");
equal(evaluateGuess("EMMA", "AMEL"), ["present", "correct", "absent", "present"], "emma vs amel");
equal(evaluateGuess("ANNA", "NANA"), ["present", "present", "correct", "correct"], "anna vs nana");
equal(evaluateGuess("ARRAY", "ARMOR"), ["correct", "correct", "present", "absent", "absent"], "array vs armor");
equal(evaluateGuess("SPEED", "ERASE"), ["present", "absent", "present", "present", "absent"], "speed vs erase");
equal(evaluateGuess("EEEEL", "STEAL"), ["absent", "absent", "correct", "absent", "correct"], "eeeel vs steal");

const puzzle = { name: "BETH", length: 4 };
const dict = new Set(["BETH", "BART", "BENT", "BERT", "BRET", "BEAU", "BEAH", "KATE"]);

equal(validateGuess("BETH", puzzle, dict).ok, true, "beth valid");
equal(validateGuess("BART", puzzle, dict).ok, true, "no required contained letter");
equal(validateGuess("KATE", puzzle, dict).ok, true, "no required first letter");
assert(validateGuess("BET", puzzle, dict).reason.includes("Not enough letters"), "short");
assert(validateGuess("BASH", puzzle, dict).reason.includes("Not in name list"), "unknown name");

const misplacedFail = checkHardMode("BEAU", ["BERT"], [evaluateGuess("BERT", "BETH")]);
equal(misplacedFail.ok, false, "hard mode requires misplaced T");
assert(misplacedFail.reason.includes("T"), "misplaced reason names T");
const hard = checkHardMode("BETH", ["BERT"], [evaluateGuess("BERT", "BETH")]);
equal(hard.ok, true, "hard mode allows beth after bert");

let game = createGame(puzzle);
equal(game.current, "", "board starts empty");
game = typeLetter(game, "B", 4);
equal(game.current, "B", "first letter is typed normally");
game = typeLetter(game, "E", 4);
game = typeLetter(game, "T", 4);
game = typeLetter(game, "H", 4);
equal(game.current, "BETH", "typed full name");
game = typeLetter(game, "X", 4);
equal(game.current, "BETH", "does not overflow");
game = backspace(game);
equal(game.current, "BET", "backspace");
game = backspace(backspace(backspace(game)));
equal(game.current, "", "can delete first letter");
equal(backspace(game).current, "", "backspace on empty row is safe");

game = createGame(puzzle);
for (const ch of "BETH") game = typeLetter(game, ch, 4);
const submitted = submitGuess(game, dict);
equal(submitted.game.status, "won", "win on beth");
assert(shareGrid(submitted.game).includes("🟩🟩🟩🟩"), "share greens");
assert(shareGrid(submitted.game).startsWith("NAMED PRACTICE"), "practice share is labeled");
assert(!shareGrid(submitted.game).includes("http"), "share has no link");
assert(puzzleNumber("2026-01-01") === 1, "puzzle number origin");

const afterWin = submitGuess(submitted.game, dict);
assert(afterWin.error === "Game is over", "no submit after win");

let nextRow = createGame(puzzle);
nextRow.current = "KATE";
nextRow = submitGuess(nextRow, dict).game;
equal(nextRow.current, "", "next guess starts empty");
equal(nextRow.guesses, ["KATE"], "different-first-letter guess is recorded");
assert(shareGrid(nextRow).includes("🟨") && shareGrid(nextRow).includes("⬛"), "share marks misplaced yellow and absent black");

const oldSave = { ...nextRow, puzzle: { ...puzzle, start: "B", contain: "H" }, current: "BE" };
const migrated = migrateSavedGame(oldSave);
equal(migrated.current, "", "legacy prefilled row is cleared");
equal(migrated.guesses, ["KATE"], "legacy submitted guesses are preserved");
equal(migrated.puzzle, puzzle, "legacy clue metadata is removed without changing the answer");
equal(migrateSavedGame(migrated), migrated, "migration is idempotent");
equal(migrateSavedGame({ ...oldSave, status: "won" }).current, "BE", "completed game is untouched");
const olderPuzzle = { name: "ROBERT", length: 6, dateKey: "2026-09-23", index: 266, start: "R", contain: "O" };
const olderSave = { ...oldSave, puzzle: olderPuzzle, guesses: ["RONALD"], evaluations: [evaluateGuess("RONALD", "ROBERT")] };
const olderMigrated = migrateSavedGame(olderSave);
equal(olderMigrated.puzzle.name, "ROBERT", "migration never changes a saved six-letter answer");
equal(olderMigrated.puzzle.length, 6, "migration preserves older board size");
equal(olderMigrated.guesses, ["RONALD"], "migration retains prior guesses");

let loss = createGame(puzzle);
for (let i = 0; i < MAX_GUESSES; i++) {
  loss.current = "BEAH";
  const step = submitGuess(loss, dict);
  loss = step.game;
}
equal(loss.status, "lost", "loss at 6");

const mixedAnswers = ["BETH", "JAMES", "MARIA", "SARAH", "AARON", "ELLA"];
const a = pickDailyPuzzle(mixedAnswers, "2026-08-13");
const b = pickDailyPuzzle(mixedAnswers, "2026-08-13");
equal(a.name, b.name, "daily is stable");
equal(a.length, PLAY_LENGTH, "daily uses five letters");
const c = pickDailyPuzzle(mixedAnswers, "2026-08-14");
assert(a.name !== c.name, "next day moves in shuffled order");
equal(pickRandomPuzzle(mixedAnswers, () => 0).length, PLAY_LENGTH, "practice uses five letters");
equal(pickRandomPuzzle(["LAKEN", "SARAH"], () => 0, "LAKEN").name, "SARAH", "another name differs from the prior answer");
equal(normalizePracticeLength("6"), 6, "saved six-letter choice is restored");
equal(normalizePracticeLength(7), 7, "seven-letter choice is accepted");
equal(normalizePracticeLength(8), PLAY_LENGTH, "unsupported length falls back to five");
const six = pickRandomPuzzle(["SARAH", "ROBERT", "JESSICA"], () => 0, null, 6);
const seven = pickRandomPuzzle(["SARAH", "ROBERT", "JESSICA"], () => 0, null, 7);
equal(six.name, "ROBERT", "six-letter practice answer is selected");
equal(seven.name, "JESSICA", "seven-letter practice answer is selected");
let challenge = createGame(seven);
for (const ch of seven.name) challenge = typeLetter(challenge, ch, seven.length);
equal(submitGuess(challenge, new Set([seven.name])).game.status, "won", "seven-letter round can be solved");
assert(shareGrid(submitGuess(challenge, new Set([seven.name])).game).includes("7 LETTERS"), "practice share shows its length");
let unsupportedLength = false;
try { pickRandomPuzzle(names.answers, () => 0, null, 8); } catch { unsupportedLength = true; }
assert(unsupportedLength, "practice does not silently choose more than seven letters");
assert(names.answers.filter((name) => name.length === PLAY_LENGTH).length > 365, "five-letter pool spans a year");
assert(names.answers.filter((name) => name.length === 6).length > 365, "six-letter pool supports varied practice");
assert(names.answers.filter((name) => name.length === 7).length > 365, "seven-letter pool supports varied practice");
assert(answerPools.familiar.filter((name) => name.length === 5).length > 150, "official pool has many familiar names");
assert(answerPools.familiar.filter((name) => name.length === 6).length > 150, "six-letter practice has familiar names");
assert(answerPools.familiar.filter((name) => name.length === 7).length > 100, "seven-letter practice has familiar names");
assert(answerPools.obscure.length > 300, "obscure daily has a varied pool");
assert(!answerPools.familiar.includes("AUDIE") && !answerPools.familiar.includes("LAKEN"), "recent obscure answers leave the official pool");
assert(answerPools.obscure.includes("AUDIE") && answerPools.obscure.includes("LAKEN"), "uncommon names belong in the optional pool");
assert(answerPools.familiar.every((name) => names.answers.includes(name)), "familiar answers are valid names");
assert(answerPools.obscure.every((name) => names.answers.includes(name) && !answerPools.familiar.includes(name)), "obscure answers are valid and distinct");
assert(answerPools.familiar.every((name) => {
  const fact = nameNotes.counts[name];
  return fact.total >= 150_000 || (fact.peakYear >= 2010 && fact.peakCount >= 2_000);
}), "familiar names meet the documented popularity rule");
equal(FAMILIAR_START_DATE, "2026-09-27", "familiar schedule preserves September 26's existing puzzle");
equal(pickDailyPuzzle(names.answers, "2026-09-25", answerPools.familiar).name, "AUDIE", "today's existing official puzzle stays unchanged");
equal(pickDailyPuzzle(names.answers, "2026-09-26", answerPools.familiar).name, "WENDY", "tomorrow's existing official puzzle stays unchanged");
const daily = (date) => pickDailyPuzzle(names.answers, date, answerPools.familiar, answerPools.lengthWeights, answerPools);
assert(answerPools.familiar.includes(daily(FAMILIAR_START_DATE).name), "familiar schedule starts September 27");
assert(answerPools.familiar.includes("BRANDON"), "Brandon is eligible for the official daily");
const lengthCounts = { 4: 0, 5: 0, 6: 0, 7: 0 };
const replayDates = {};
// Mixed lengths ran from the familiar start until the five-letter daily (tested at the end).
const mixedDays = puzzleNumber("2026-11-01") - puzzleNumber(FAMILIAR_START_DATE);
for (let offset = 0; offset < mixedDays; offset++) {
  const date = dateKeyFromPuzzleNumber(puzzleNumber(FAMILIAR_START_DATE) + offset);
  const puzzle = daily(date);
  equal(puzzle, daily(date), "daily length and answer stay stable for a date");
  assert(answerPools.familiar.includes(puzzle.name), "official answer remains familiar");
  lengthCounts[puzzle.length]++;
  replayDates[puzzle.length] ||= date;
}
const obscurePuzzle = pickObscurePuzzle(answerPools.obscure, "2026-09-27");
equal(obscurePuzzle.kind, "obscure", "bonus puzzle is labeled separately");
assert(obscurePuzzle.name !== daily("2026-09-27").name, "daily puzzles have different answers");
equal(pickObscurePuzzle(answerPools.obscure, "2026-09-27"), obscurePuzzle, "obscure answer is stable for the day");
assert(pickObscurePuzzle(answerPools.obscure, "2026-09-28").name !== obscurePuzzle.name, "obscure answer changes tomorrow");
let obscureWin = createGame(obscurePuzzle);
obscureWin.current = obscurePuzzle.name;
obscureWin = submitGuess(obscureWin, new Set(names.guesses)).game;
assert(shareGrid(obscureWin).startsWith("NAMED OBSCURE "), "obscure sharing cannot be mistaken for official score");
{
  const longPuzzle = pickLongPuzzle(answerPools.dailySeven, "2026-11-02");
  let longGame = createGame(longPuzzle);
  longGame = { ...longGame, guesses: [longPuzzle.name], evaluations: [Array(7).fill("correct")], status: "won" };
  assert(shareGrid(longGame).startsWith(`NAMED LONG ${puzzleNumber("2026-11-02")} 1/6`), "Long name shares as NAMED LONG N, like the iPhone");
}
assert(utcDateKey(new Date("2026-08-13T12:00:00Z")) === "2026-08-13", "local date key at noon utc");

const keys = bestKeyStates(["BERT"], [evaluateGuess("BERT", "BETH")]);
equal(keys.B, "correct", "key B");
equal(keys.E, "correct", "key E");
equal(keys.T, "present", "key T");
equal(keys.R, "absent", "key R");

const streak0 = { played: 3, wins: 3, streak: 3, maxStreak: 3, lastDate: "2026-08-10", dist: [0, 0, 3, 0, 0, 0] };
const broken = applyStreak(streak0, "2026-08-13", true);
equal(broken.streak, 1, "skipped day breaks streak");
const continued = applyStreak(streak0, shiftDateKey("2026-08-10", 1), true);
equal(continued.streak, 4, "yesterday continues streak");

assert(!names.guesses.includes("BOOT"), "BOOT is not a valid name");
assert(!names.answers.includes("MAMA"), "MAMA is not an answer");
assert(!names.answers.includes("BETH"), "BETH is teaching-only, not a singleton daily");

const order = dailyOrder(names.answers);
assert(new Set(order).size === names.answers.length, "shuffled daily order is a permutation");

equal(dateKeyFromPuzzleNumber(1), "2026-01-01", "puzzle 1");
equal(puzzleNumber(dateKeyFromPuzzleNumber(225)), 225, "puzzle number roundtrip");

const numbered = { ...submitted.game, puzzle: { ...submitted.game.puzzle, dateKey: "2026-08-13" } };
const shared = shareGrid(numbered);
assert(shared.startsWith("NAMED "), "share title");
assert(shared.includes("1/6"), "share score");
assert(!shared.includes("B · H"), "share is grid only");
const linkedShare = shareGrid(numbered, { url: "https://namedgame.com" });
assert(linkedShare.endsWith("https://namedgame.com"), "share includes play link");
assert(!linkedShare.includes("BETH"), "share does not spoil the answer");

assert(nameNotes.source === "https://www.ssa.gov/oact/babynames/limits.html", "name facts have primary source");
assert(nameNotes.counts.JAMES.total > 1_000_000, "common name has SSA count");
assert(describeName("JAMES", nameNotes).includes("1880–2025"), "fact gives data window");
assert(describeName("ZZZZZ", nameNotes).includes("does not appear"), "missing fact avoids invented count");
assert(normalizeGroup("ABCD2345") === "ABCD2345", "invite code accepted");
assert(normalizeGroup("BAD!CODE") === null, "invite code rejects punctuation");
assert(validDateKey("2026-09-23", new Date("2026-09-23T12:00:00Z")), "current daily date accepted");
assert(!validDateKey("2026-09-31", new Date("2026-09-23T12:00:00Z")), "invalid calendar date rejected");
assert(!validDateKey("2026-08-23", new Date("2026-09-23T12:00:00Z")), "old results rejected");
const testDate = "2026-09-23";
const testAnswer = pickDailyPuzzle(names.answers, testDate).name;
const playerId = "12345678-1234-4234-8234-123456789abc";
const payload = { group: "ABCD2345", dateKey: testDate, nickname: "Name Fan", playerId, guesses: [testAnswer] };
const verified = validateResult(payload, names, new Date("2026-09-23T12:00:00Z"));
assert(verified.score === 1 && verified.nickname === "Name Fan", "server replays valid win");
const differentStart = names.guesses.find((name) => name.length === PLAY_LENGTH && name[0] !== testAnswer[0]);
assert(differentStart, "five-letter alternate opener exists");
const verifiedTwo = validateResult({ ...payload, guesses: [differentStart, testAnswer] }, names, new Date("2026-09-23T12:00:00Z"));
equal(verifiedTwo.score, 2, "server accepts an unrestricted first guess");
const futureDate = "2026-09-27";
const futureAnswer = daily(futureDate).name;
const futurePayload = { ...payload, dateKey: futureDate, guesses: [futureAnswer] };
const serverNames = { ...names, familiarAnswers: answerPools.familiar, lengthWeights: answerPools.lengthWeights };
equal(validateResult(futurePayload, serverNames, new Date("2026-09-27T12:00:00Z")).score, 1, "server validates familiar daily results");
for (const date of Object.values(replayDates)) {
  const puzzle = daily(date);
  equal(validateResult({ ...payload, dateKey: date, guesses: [puzzle.name] }, serverNames, new Date(`${date}T12:00:00Z`)).score, 1, `server accepts ${puzzle.length}-letter official win`);
  let wrongLengthRejected = false;
  try { validateResult({ ...payload, dateKey: date, guesses: [puzzle.name + "A"] }, serverNames, new Date(`${date}T12:00:00Z`)); } catch { wrongLengthRejected = true; }
  assert(wrongLengthRejected, "server rejects a guess that does not match that day's length");
}
let obscureRejected = false;
try {
  validateResult({ ...futurePayload, guesses: [obscurePuzzle.name] }, serverNames, new Date("2026-09-27T12:00:00Z"));
} catch { obscureRejected = true; }
assert(obscureRejected, "obscure result does not count on official leaderboard");
for (const bad of [
  { ...payload, guesses: ["AAAAA"] },
  { ...payload, guesses: [] },
  { ...payload, guesses: [testAnswer], forfeit: true },
  { ...payload, guesses: ["AAAAA"], forfeit: true },
  { ...payload, nickname: "<script>" },
  { ...payload, group: "invalid!" },
]) {
  let rejected = false;
  try { validateResult(bad, names, new Date("2026-09-23T12:00:00Z")); } catch { rejected = true; }
  assert(rejected, "invalid leaderboard result rejected");
}
const forfeited = validateResult({ ...payload, guesses: [differentStart], forfeit: true }, names, new Date("2026-09-23T12:00:00Z"));
equal(forfeited.score, null, "forfeited board result scores as X/6 (null)");
const forfeitedEmpty = validateResult({ ...payload, guesses: [], forfeit: true }, names, new Date("2026-09-23T12:00:00Z"));
equal(forfeitedEmpty.score, null, "forfeited zero-guess board result scores as X/6 (null)");
equal(rankEntries([
  { nickname: "Lost", score: null, createdAt: 1 },
  { nickname: "Two", score: 2, createdAt: 2 },
  { nickname: "One", score: 1, createdAt: 3 },
]).map((entry) => entry.nickname), ["One", "Two", "Lost"], "rank by guesses then loss");

console.log("engine.test.js: all passed");

// From 2026-11-01 the daily is five or six letters; seven is the Named+ Long name.
{
  const { readFileSync } = await import("node:fs");
  const { pickDailyPuzzle: pick, pickLongPuzzle, DAILY_SHORT_START_DATE: start } = await import("../js/engine.js");
  const names = JSON.parse(readFileSync(new URL("../data/names.json", import.meta.url)));
  const pools = JSON.parse(readFileSync(new URL("../data/answer-pools.json", import.meta.url)));
  const day = (key) => pick(names.answers, key, pools.familiar, pools.lengthWeights, pools);
  if (start !== "2026-11-01") throw new Error("short daily start moved");
  if (day("2026-10-24").name !== "PAULINE" || day("2026-10-25").name !== "JEAN") throw new Error("days before the switch must not change");
  const counts = { 5: 0, 6: 0 };
  for (let i = 0; i < 730; i++) {
    const d = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
    const p = day(d);
    if (!(p.length in counts)) throw new Error(`${d} is ${p.length} letters`);
    counts[p.length]++;
  }
  if (Math.abs(counts[5] - counts[6]) > 60) throw new Error(`length mix off: ${JSON.stringify(counts)}`);
  const long = pickLongPuzzle(pools.dailySeven, "2026-11-01");
  if (long.length !== 7 || long.kind !== "long" || pickLongPuzzle(pools.dailySeven, "2026-11-01").name !== long.name) throw new Error("long name");
  console.log("short daily: ok", JSON.stringify(counts), [...Array(7)].map((_, i) => day(`2026-11-0${1 + i}`).name).join(" "), "| long:", long.name);
}
