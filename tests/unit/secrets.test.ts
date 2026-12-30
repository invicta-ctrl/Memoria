// Cortex tests/secrets.test.ts at 885dae2, ported: the same cases hold this copy to the same rule. Change both together.
// Keys are neither saved nor sent. Every "key" here is made up, and built from pieces so that no file holds one.
import { describe, it } from "vitest";
import assert from "./node-assert";
import { removeSecrets } from "../../src/core/secrets";

const run = (ch: string, n: number) => ch.repeat(n);
const mixed = (n: number) => "a1B2c3D4e5F6g7H8j9K0".repeat(Math.ceil(n / 20)).slice(0, n);
const pem = (kind: string) => `-----BEGIN ${kind}PRIVATE ${"KEY"}-----\nMIIEvQIBADAN${mixed(60)}\n${mixed(64)}\n-----END ${kind}PRIVATE ${"KEY"}-----`;

/** [what, text with a key in it, the key] */
const KEYS: Array<[string, string, string]> = [
  ["private key block", `before\n${pem("RSA ")}\nafter`, mixed(64)],
  ["openssh key block", pem("OPENSSH "), mixed(60)],
  ["a block cut off", `-----BEGIN PRIVATE ${"KEY"}-----\n${mixed(64)}\n${mixed(64)}`, mixed(64)],
  ["anthropic", `key ${"sk-" + "ant-"}api03-${mixed(40)} ok`, mixed(40)],
  ["openai", `OPENAI ${"sk-" + "proj-"}${mixed(40)}`, mixed(40)],
  ["github", `${"gh" + "p_"}${mixed(36)}`, mixed(36)],
  ["github fine-grained", `${"github" + "_pat_"}${mixed(60)}`, mixed(60)],
  ["aws id", `id ${"AK" + "IA"}${run("Q7", 8)}`, run("Q7", 8)],
  ["google", `${"AI" + "za"}${mixed(35)}`, mixed(35)],
  ["google oauth", `${"ya" + "29."}${mixed(40)}`, mixed(40)],
  ["google client secret", `${"GOC" + "SPX-"}${mixed(28)}`, mixed(28)],
  ["slack", `${"xo" + "xb-"}1234567890-${mixed(24)}`, mixed(24)],
  ["stripe", `${"sk_" + "live_"}${mixed(30)}`, mixed(30)],
  ["slack, short", `${"xo" + "xp-"}${mixed(10)}`, mixed(10)],
  ["github fine-grained, short", `${"github" + "_pat_"}${mixed(20)}`, mixed(20)],
  ["npm", `${"np" + "m_"}${mixed(36)}`, mixed(36)],
  ["hugging face", `${"h" + "f_"}${mixed(34)}`, mixed(34)],
  ["sendgrid", `${"S" + "G."}${mixed(22)}.${mixed(43)}`, mixed(43)],
  ["jwt", `${"ey" + "J"}${mixed(20)}.${"ey" + "J"}${mixed(30)}.${mixed(30)}`, mixed(30)],
  ["bearer header", `Authorization: Bearer ${mixed(40)}`, mixed(40)],
  ["basic header", `Authorization: Basic ${btoa("user:" + mixed(20))}`, btoa("user:" + mixed(20))],
  ["connection string", `postgres://admin:${mixed(14)}@db.example.net:5432/app`, mixed(14)],
  ["env line", `API_KEY=${mixed(32)}\nDEBUG=true`, mixed(32)],
  ["env line quoted", `export DB_PASSWORD="${mixed(18)}"`, mixed(18)],
  ["json field", `{"client_secret": "${mixed(30)}"}`, mixed(30)],
  ["assignment", `token: ${mixed(48)}`, mixed(48)],
];

/** Text that may hold one: it must not go, and it must not be changed. */
const UNSURE: Array<[string, string]> = [
  ["a short password", "password: Tr0ub4dor!"],
  ["a password in an env line", "SMTP_PASSWORD=Summer2026!"],
  ["a seed phrase", "my recovery phrase: apple river stone cloud tiger lemon chair ocean piano green maple house"],
  ["a password said in words", 'the password is "Blue$Horse42"'],
];

const PLAIN = [
  "commit 9fceb02d0ae598e95dc970b74767f19372d61af8 fixed it",
  `sha256 ${run("9f86d081884c7d65", 4)} of the file`,
  "record eng_01HZ3K8Q7W2M5N4P6R8S9T0V1X links to fol_slab-curing",
  "id 550e8400-e29b-41d4-a716-446655440000",
  "see https://example.com/search?q=concrete+slab+curing&page=3&session=abcdefghij1234567890&utm_source=newsletter#results",
  "The password reset flow sends an email. Never share your password or API key.",
  "Nakalimutan ko ang password ko kahapon, kaya pinalitan ko na lang. Ang token ay nasa opisina.",
  "password: nakalimutan",
  "token = process.env.ASTRAL_CORTEX_TOKEN",
  "password = req.body.password",
  "set PASSWORD=$DB_PASSWORD and API_KEY=${API_KEY}",
  "API_KEY=<your-key-here>\nSECRET=changeme\nTOKEN=xxxxxxxxxxxxxxxx",
  "interface Login { password: string; token?: string }",
  "use sk-learn-pipeline-v2 for the task-runner-configuration-module",
  "Bearer authentication is required for this route",
  "The key takeaway: cure the slab for seven days.",
  "postgres://localhost:5432/app and https://user@example.com/page",
  `The header "-----BEGIN PRIVATE ${"KEY"}-----" starts a PEM file.`,
  "max_tokens: 4096, token_count=1234567, secret_santa: December",
  "const PASSWORD_MIN_LENGTH = 12; const tokenExpirySeconds = 3600;",
  "Seed phrase safety: write the words on paper and keep them offline, never in a note or a photo of any kind.",
];

describe("credentials", () => {
  it("replaces each key with a mark that keeps none of it, and leaves the rest of the text", () => {
    for (const [name, text, key] of KEYS) {
      const out = removeSecrets(text);
      assert.ok(out.removed.length >= 1, `${name}: not found`);
      assert.ok(!out.text.includes(key.slice(0, 10)), `${name}: part of the key stayed`);
      assert.match(out.text, /\[key removed: [a-z-]+\]/, name);
    }
    const kept = removeSecrets(`Notes on the deploy.\nAPI_KEY=${mixed(32)}\nRun it on Friday.`);
    assert.equal(kept.text, "Notes on the deploy.\nAPI_KEY=[key removed: assigned-secret]\nRun it on Friday.");
    assert.equal(removeSecrets(`postgres://admin:${mixed(14)}@db.example.net/app`).text, "postgres://admin:[key removed: connection-password]@db.example.net/app");
  });

  it("does not change what it is unsure of, and says so", () => {
    for (const [name, text] of UNSURE) {
      const out = removeSecrets(text);
      assert.equal(out.text, text, name);
      assert.ok(out.unsure.length >= 1, `${name}: not noticed`);
    }
  });

  it("raises no false alarm on hashes, ids, links, code or ordinary English and Filipino", () => {
    for (const text of PLAIN) assert.deepEqual(removeSecrets(text), { text, removed: [], unsure: [] }, text);
  });

  it("takes out the start of a key that an older mark kept, and is settled after one pass", () => {
    const old = `x [REDACTED:GITHUB_TOKEN:${"gh" + "p_"}a1B2] y`;
    assert.equal(removeSecrets(old).text, "x [key removed: github-token] y");
    for (const [, text] of KEYS) {
      const once = removeSecrets(text).text;
      assert.deepEqual(removeSecrets(once), { text: once, removed: [], unsure: [] });
    }
  });

  it("leaves a placeholder mark written in a text, whose kind only stands in for one", () => {
    for (const text of ["the old build wrote [REDACTED:TYPE:prefix] in place of a key", "[REDACTED:KIND:abc]", "[REDACTED:NAME:...]"]) {
      assert.deepEqual(removeSecrets(text), { text, removed: [], unsure: [] });
    }
  });

  it("stays quick on a long text made to be slow", () => {
    const text = `${"password=".repeat(2000)}${"a".repeat(200_000)}\n${"-----BEGIN ".repeat(2000)}${"x:".repeat(50_000)}`;
    const started = performance.now();
    removeSecrets(text);
    assert.ok(performance.now() - started < 2000);
  });
});
