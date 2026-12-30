// Cortex tests/join-finder.test.ts at 885dae2, ported: the same cases hold this copy to the same rule.
// What only main's old list of rules caught. The one finder must not let any of it out. Made-up and built from pieces.
import { it } from "vitest";
import assert from "./node-assert";
import { removeSecrets } from "../../src/core/secrets";

const letters = "aBcDeFgHiJkLmNoPqRsTuVwXyZqWeRtY".slice(0, 30);
const lower = "qwfpgjluyarstdhneiozxcvbkmqaz";

it("takes out what has a key's shape or both cases, with no digit in it", () => {
  for (const text of [
    `${"sk-" + "proj-"}${letters}`, `${"sk-" + "live-"}${lower}`, `${"sk-" + "test-"}${lower}`, `${"sk-"}${letters}`,
    `${"ey" + "J"}${letters.slice(0, 20)}.${letters.slice(0, 20)}.${letters.slice(5, 25)}`,
    `Authorization: ${"Bear" + "er"} ${letters}`, `send ${"Bear" + "er"} ${letters} along`,
    `api_key=${letters}`, `client_secret = "${letters}"`, `password: ${letters}`, `token: ${letters}`, `private-key: ${letters}`,
  ]) {
    const out = removeSecrets(text);
    assert.ok(out.removed.length, `not taken: ${text.slice(0, 16)}`);
    assert.ok(!out.text.includes(letters.slice(3, 17)) && !out.text.includes(lower.slice(3, 17)), `stayed: ${text.slice(0, 16)}`);
  }
});

it("holds back what is all small letters and may be words", () => {
  for (const text of [`${"Bear" + "er"} ${lower}`, `api_key=${lower}`, `secret: ${lower}`]) {
    const out = removeSecrets(text);
    assert.ok(out.removed.length + out.unsure.length, text.slice(0, 16));
  }
});
