import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, basename, join } from "node:path";
import assert from "node:assert/strict";

const [source, out, notesPath] = process.argv.slice(2);
assert(source && out && notesPath, "Usage: node scripts/prepare-release.mjs <installer.exe> <output-dir> <release-notes.md>");
const config = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const { version } = config;
assert(/^\d+\.\d+\.\d+$/.test(version), "Expected a stable numeric version");
const bytes = readFileSync(source);
const sigEncoded = readFileSync(source + ".sig", "utf8").trim();
const [ , publicLine ] = Buffer.from(config.plugins.updater.pubkey, "base64").toString("utf8").trim().split(/\r?\n/);
const [ , sigLine, comment, globalLine ] = Buffer.from(sigEncoded, "base64").toString("utf8").trim().split(/\r?\n/);
const pk = Buffer.from(publicLine, "base64");
const signature = Buffer.from(sigLine, "base64");
assert(bytes.subarray(0, 2).equals(Buffer.from("MZ")), "Not a Windows executable");
assert(basename(source).endsWith("_" + version + "_x64-setup.exe"), "Installer version or architecture differs from config");
assert(pk.length === 42 && signature.length === 74, "Invalid public key or signature size");
assert(signature.subarray(2, 10).equals(pk.subarray(2, 10)), "Wrong updater key");
assert(comment.startsWith("trusted comment: "), "No Minisign trusted comment");
const ed25519 = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pk.subarray(10)]), format: "der", type: "spki" });
assert.equal(signature.subarray(0, 2).toString("ascii"), "ED", "Expected a prehashed signature");
const payloadSignature = signature.subarray(10);
const digest = createHash("blake2b512").update(bytes).digest();
assert(verify(null, digest, ed25519, payloadSignature), "Installer signature verification failed");
assert(verify(null, Buffer.concat([payloadSignature, Buffer.from(comment.slice("trusted comment: ".length))]), ed25519, Buffer.from(globalLine, "base64")), "Trusted comment signature verification failed");
const signedVersion = comment.match(/(?:^|\t)version:(\S+)/);
assert.equal(signedVersion?.[1], version, "Signature must bind the configured version");

const filename = "OptimasiWindows-Setup-" + version + "-x64.exe";
const release = {
  version, notes: readFileSync(notesPath, "utf8").trim(), pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": {
    url: "https://github.com/whiskyyyyys/optimasi/releases/download/v" + version + "/" + filename,
    signature: sigEncoded,
  } },
};
const sha = createHash("sha256").update(bytes).digest("hex");
const dir = resolve(out);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, filename), bytes, { flag: "wx" });
writeFileSync(join(dir, filename + ".sig"), sigEncoded + "\n", { flag: "wx" });
writeFileSync(join(dir, "latest.json"), JSON.stringify(release, null, 2) + "\n", { flag: "wx" });
writeFileSync(join(dir, "SHA256SUMS.txt"), sha + "  " + filename + "\n", { flag: "wx" });
console.log("Signature verified. SHA-256:", sha);
