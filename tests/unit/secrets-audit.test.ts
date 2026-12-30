// Cortex tests/secrets-audit.test.ts at 885dae2, ported: the same cases hold this copy to the same rule. Change both together.
// What the audit of 2026-12-30 found the key rule missing. Every "key" here is made up, and built from pieces.
import { describe, it } from "vitest";
import assert from "./node-assert";
import { removeSecrets } from "../../src/core/secrets";

const R = "a1B2c3D4e5F6g7H8j9K0".repeat(2);
const HEX = "9f86d081884c7d659a2feaa0c55ad015";

const REMOVED: Array<[string, string]> = [
  ["space in the name", `API key: ${R}`],
  ["no separator", `APIkey=${R}`],
  ["access token", `Access Token = ${R}`],
  ["private key", `private key: ${R}`],
  ["secret key", `Secret Key: ${R}`],
  ["client secret", `client secret: ${R}`],
  ["client key", `Client key: ${R}`],
  ["a value with a backslash", `secret: ${R.slice(0, 20)}\\n${R.slice(0, 10)}`],
  ["auth token", `auth token: ${R}`],
  ["bold name", `**API key:** \`${R}\``],
  ["bold name, colon outside", `**API key**: ${R}`],
  ["bold value", `- API key: **${R}**`],
  ["code name", `\`client_secret\`: "${R}"`],
  ["table cell", `| API key | ${R} |`],
  ["table cell, hex", `| access token | \`${HEX}\` |`],
  ["next line", `API key:\n${R}`],
  ["next line, no colon", `**Client secret**\n\n\`${R}\``],
  ["is", `the API key is ${R}.`],
  ["bare key is", `the key is \`${R}\``],
  ["access token is, hex", `my access token is ${HEX}`],
];

const PREFIXED: Array<[string, string]> = [
  ["cfk_", R + "1a2b3c4d"], ["cfut_", R + "1a2b3c4d"], ["cfat_", R + "1a2b3c4d"], ["cfast_", R + "1a2b3c4d"],
  ["glpat-", R.slice(0, 20)], ["gldt-", R.slice(0, 20)], ["glrt-", R.slice(0, 20)], ["glptt-", R], ["glcbt-", R.slice(0, 24)],
  ["glft-", R.slice(0, 20)], ["glimt-", R.slice(0, 25)], ["glagent-", R], ["gloas-", R],
  ["shpat_", HEX], ["shpca_", HEX], ["shppa_", HEX], ["shpss_", HEX],
  ["dop_v1_", HEX + HEX], ["doo_v1_", HEX + HEX], ["dor_v1_", HEX + HEX],
  ["whsec_", R.slice(0, 32)],
];

/** A long random value by a key word that no rule takes out: it must be held back, and left as it is. */
const UNSURE: Array<[string, string]> = [
  ["a token with no prefix in a sentence", `Cloudflare token for the DNS job ${R} works`],
  ["a key word before", `paste this into the key box (${R})`],
  ["a key word on the line before", `Here is the token from the dashboard\nuse it today: ${R}`],
  ["a key word after", `${R} is the deploy token`],
];

const UNTOUCHED = [
  `commit 9fceb02d0ae598e95dc970b74767f19372d61af8 rotated the API key`,
  "the primary key is 550e8400-e29b-41d4-a716-446655440000",
  "the cache key is 9f86d081884c7d659a2feaa0c55ad015",
  "the token count for eng_01HZ3K8Q7W2M5N4P6R8S9T0V1X is high",
  "the secret is in D:\\Projects\\App2024\\config\\Prod01Settings.json",
  "token: src/components/AuthTokenProvider2Factory.tsx",
  "client secret: see ./docs/AuthSetup2024V3.md",
  `the key file has integrity sha512-${R}${R}`,
  "| API key | string | required |",
  "| primary key | engram_id |",
  "The access token is short-lived and refreshed by the client.",
  "API key:\n\nSee the dashboard for details.",
  "the key is handleApiKeyValidation2ForUserAccounts",
  "the key lesson is at https://github.com/org/repo/commit/9fceb02d0ae598e95dc970b74767f19372d61af8",
  "session key toolu_01XtiKTjJCGuvAzMfmvNvRgG was reused",
  "Keep the token\nAuthenticationMiddlewareV2 handles it.",
  `a long random ${R} with no such word near it`,
];

describe("credentials the audit found", () => {
  it("takes out a key under every way of naming it", () => {
    for (const [name, text] of REMOVED) {
      const out = removeSecrets(text);
      assert.ok(out.removed.length >= 1, `${name}: not found`);
      assert.ok(!out.text.includes(R.slice(0, 12)) && !out.text.includes(HEX.slice(0, 12)), `${name}: part of the key stayed`);
      assert.deepEqual(removeSecrets(out.text), { text: out.text, removed: [], unsure: [] }, `${name}: not settled`);
    }
    assert.equal(removeSecrets(`**API key:** \`${R}\``).text, "**API key:** `[key removed: assigned-secret]`");
    assert.equal(removeSecrets(`| API key | ${R} |`).text, "| API key | [key removed: assigned-secret] |");
  });

  it("knows the prefixes their makers document", () => {
    for (const [prefix, rest] of PREFIXED) {
      const out = removeSecrets(`see ${prefix.slice(0, 2)}${prefix.slice(2)}${rest} now.`);
      assert.equal(out.removed.length, 1, `${prefix}: not found`);
      assert.match(out.text, /^see \[key removed: [a-z-]+\] now\.$/, prefix);
    }
  });

  it("holds back a long random value by a key word that nothing else took out", () => {
    for (const [name, text] of UNSURE) {
      const out = removeSecrets(text);
      assert.equal(out.text, text, name);
      assert.ok(out.unsure.length >= 1, `${name}: not noticed`);
    }
  });

  it("leaves hashes, ids, paths, links, identifiers and ordinary words alone", () => {
    for (const text of UNTOUCHED) assert.deepEqual(removeSecrets(text), { text, removed: [], unsure: [] }, text);
  });
});
