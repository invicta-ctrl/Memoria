// Cortex tests/secrets-shapes.test.ts at 885dae2, ported: the same cases hold this copy to the same rule. Change both together.
// More ways a key is written down, and more makers' shapes. Every line is a template: the values are made up and put in
// when the test runs, so that no file holds anything that looks like a key.
import { describe, it } from "vitest";
import assert from "./node-assert";
import { removeSecrets, withoutSecrets } from "../../src/core/secrets";

const R = "a1B2c3D4e5F6g7H8j9K0".repeat(2);
const HEX = "9f86d081884c7d659a2feaa0c55ad015";
const BECH = "QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L".repeat(2).slice(0, 58);
const MARK = "[key removed: assigned-secret]";
const VALUES: Record<string, string> = {
  R, HEX, BECH, R7: R.repeat(7), R37: R.slice(0, 37), R31: R.slice(0, 31), R32: R.slice(0, 32), R24: R.slice(0, 24), R22: R.slice(0, 22), R8: R.slice(0, 8),
  LOW: "k3j9x2m7q8w4z1p6t5r0", MADEUP: "hunter2abc", LETTERS: "sunshine", PAREN: "P@ss(word1", DOLLAR: "$ecret123!", COMMA: "aB3,xY9zQ7kLm2", DIGITS: "829134",
  DOTS: "john.smith1990", WORDS: "correct horse battery staple", LICENCE: "ABCD1-EFGH2-JKLM3-NPQR4", UUID: "550e8400-e29b-41d4-a716-446655440000",
  BOT: "MTIzNDU2Nzg5MDEyMzQ1Njc4", D5: "-----", PK: "PRIVATE " + "KEY", N: "\n", B: "\\", Q: "\"", F: "```", E: "=", ZERO: "\u200B", ARROW: "\u2192", EN: "\u2013", WIDE: "\uFF1A",
  NEEDED: "required", TYPE: "string", CALL: "getToken(request)", FORM: "form.password", COUNT: "12345678", RECORD: "eng_01HZ3K8Q7W2M5N4P6R8S9T0V1X",
};
const fill = (template: string) => template.replace(/\{([A-Z0-9]+)\}/g, (_, name: string) => VALUES[name]!);

const NAMED = `
{B}{Q}api_key{B}{Q}: {B}{Q}{R}{B}{Q}
{B}{Q}token{B}{Q}:{B}{Q}{HEX}{B}{Q}
line one{B}nAPI_KEY{E}{HEX}{B}nline two
run --api-key {R} now
run --token {HEX} now
setx OPENAI_API_KEY {HEX}
'api_key' => '{R}'
API key -> {R}
API key {ARROW} {HEX}
API key - {HEX}
API key {EN} {R}
API key{WIDE}{R}
OPENAI_KEY{E}{HEX}
MASTER_KEY{E}{R}
SECRET_KEY_BASE{E}{HEX}
API_KEY_2{E}{HEX}
AccountKey{E}{R}==;EndpointSuffix
license key: {LICENCE}
client secret: {UUID}
token: {R7}
password: {R}{R7}
Authorization: token {HEX}
Authorization: {R}
Cookie: session{E}{HEX}; theme{E}dark
curl -u admin:{MADEUP} https://api.example.test
curl -s --user admin:{MADEUP} https://api.example.test
https://{R}@git.example.test/a/b.git
api_key: AAAA{R}
API key (production): {HEX}
API key for Groq: {HEX}
<b>API key</b>: {R}
<td>API key</td><td>{HEX}</td>
> API key:{N}> {HEX}
API key:{N}- {HEX}
API key:{N}{F}{N}{R}{N}{F}
API key:{N}{F}text{N}{HEX}{N}{F}
private_key: |{N}  {R}
api_key = ({N}  {Q}{R}{Q})
`;

const MAKERS = `
gsk_{R}{R}
xai-{R}{R}
pplx-{R}
r8_{R37}
lin_api_{R}
ntn_{R}
figd_{R}
pypi-AgEI{R}
dckr_pat_{R24}
dapi{HEX}
sbp_{HEX}12345678
sb_secret_{R31}
xapp-1-A0B1C2D3E-1234567890-{HEX}
hooks.slack.com/services/T01AB2CD3/B01AB2CD3/{R24}
discord.com/api/webhooks/123456789012345678/{R}{R}
{BOT}.GaBcDe.{R37}
sk_{HEX}0123456789abcdef
1//0gAbCdEfGh1jK{R}
tskey-auth-kAbCdEf1CNTRL-{R32}
re_{R8}_{R24}
AGE-SECRET-KEY-1{BECH}
key-{HEX}
ATATT3xFfGF0{R}{R}
PMAK-{R24}-{HEX}12
sntrys_{R}
SK{HEX}
sk-or-v1-{HEX}{HEX}
vcp_{R}
AQ.Ab8RN6{R}
sq0atp-{R22}
sk.eyJ1Ijoi{R}.{R22}
hvs.{R24}
{D5}BEGIN RSA {PK}{D5}{B}nMIIE{R}{B}n{R}
`;

/** Held back and left as they are. */
const HELD = `
https://files.example.test/a.png?se=2026&sig{E}{R}%3D
mysql --password {MADEUP}
my key: {LOW}
Groq key: {HEX}
https://api.example.test/a?key{E}{HEX}&b=1
passphrase: {MADEUP}
passphrase: {WORDS}
passcode: {DIGITS}
PIN: {DIGITS}
pass: {MADEUP}
password: {LETTERS}
password: {PAREN}
password: {DOLLAR}
password: {COMMA}
password: {DOTS}
password ko ay {MADEUP}
ang password: {MADEUP}
login: maker / {MADEUP}
the token {HEX}
api_key: run_{R}
API{ZERO} key: {R}
`;

const UNTOUCHED = `
max_tokens: 4096, tokens: 45.2k/200k, tokens used: 12k
key: {Q}{HEX}{Q}, value: 3
cache_key{E}{HEX}
idempotency_key: session:{UUID}:4:{HEX}{HEX}
public key: ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI{R}
password_hash: {HEX}
API_KEY_ID: {COUNT}
token{E}{E}{E} other
turkey: 250 grams, monkey: 3 bananas
The passage: 12345 words, by-pass: closed
pin 13 is the LED
password: {NEEDED}
password: {TYPE};
token: {TYPE} | undefined
API_KEY{E}%API_KEY%
const token = {CALL}
password: {FORM}
secret: see D:{B}Notes{B}Keys2024.md
docker run -u 1000:1000 image
Authorization: {NEEDED} for every route here
Cookie: theme{E}dark; lang{E}en
token: {RECORD}
the commit for the token fix is {HEX}{HEX}
`;

const lines = (templates: string) => templates.trim().split("\n").map((template) => [template, fill(template)] as const);
const LEFT = new RegExp([R.slice(0, 8), HEX.slice(0, 8), VALUES.MADEUP, VALUES.UUID!.slice(0, 8), VALUES.LICENCE!.slice(0, 5)].join("|"));

describe("ways a key is written down", () => {
  it("takes out a key however its name is tied to it, and all of it however long", () => {
    for (const [template, text] of lines(NAMED)) {
      const out = removeSecrets(text);
      assert.ok(out.removed.length >= 1, `${template}: not found`);
      assert.ok(!LEFT.test(out.text), `${template}: part of the key stayed`);
      assert.deepEqual(removeSecrets(out.text), { text: out.text, removed: [], unsure: [] }, `${template}: not settled`);
    }
  });

  it("knows more makers' shapes, alone, inside a sentence and after a written-out line end", () => {
    for (const [template, text] of lines(MAKERS)) {
      for (const around of [text, `use ${text} here`, `one\\n${text}`, `(${text})`]) {
        const out = removeSecrets(around);
        assert.ok(out.removed.length >= 1, `${template}: not found`);
        assert.ok(!LEFT.test(out.text), `${template}: part of the key stayed`);
      }
    }
  });

  it("holds back what may be one, unchanged", () => {
    for (const [template, text] of lines(HELD)) {
      const out = removeSecrets(text);
      assert.equal(out.text, text, template);
      assert.ok(out.unsure.length >= 1, `${template}: not noticed`);
    }
  });

  it("leaves counts, code, ids, hashes and ordinary words alone", () => {
    for (const [template, text] of lines(UNTOUCHED)) assert.deepEqual(removeSecrets(text), { text, removed: [], unsure: [] }, template);
  });

  it("keeps the text around a key", () => {
    assert.equal(removeSecrets(fill("Use token{E}{R}&page=2, then rest.")).text, `Use token=${MARK}&page=2, then rest.`);
    assert.equal(removeSecrets(fill("{ {Q}api_key{Q}: {Q}{R}{Q}, {Q}n{Q}: 1 }")).text, fill(`{ {Q}api_key{Q}: {Q}${MARK}{Q}, {Q}n{Q}: 1 }`));
    assert.equal(removeSecrets(fill("API key is {R}. Keep it.")).text, `API key is ${MARK}. Keep it.`);
  });

  it("reads a field together with its name", () => {
    const key = `session:${VALUES.UUID}:1:${HEX}`;
    const found = withoutSecrets({ api_key: HEX, title: "plain", payload_hash: HEX, idempotency_key: key, list: [{ clientSecret: HEX }] });
    assert.deepEqual(found, { api_key: MARK, title: "plain", payload_hash: HEX, idempotency_key: key, list: [{ clientSecret: MARK }] });
  });

  it("stays quick on long texts made to be slow", () => {
    const slow = [
      "Bearer ", "password ", "password: ", "a_", "sk-", "x.", "token\n\n\n ", "key ", "aB1", "Authorization: ", "curl -u ", "cookie: a=", "login: a / ", "api_", "-----BEGIN ", "https://a:", "key-", "API key (", "a.b.",
      `-----BEGIN ${VALUES.PK}-----\n`, "seed phrase: abcd ", "token for a ", "``` ", "| key | ",
    ];
    for (const piece of slow) {
      const text = piece.repeat(Math.ceil(200_000 / piece.length));
      const started = performance.now();
      removeSecrets(text);
      const took = Math.round(performance.now() - started);
      assert.ok(took < 3000, `${JSON.stringify(piece)}: ${took} ms`);
    }
    // Each text has its own limit above; all of them together pass 5 seconds on a slow machine.
  }, 60_000);
});
