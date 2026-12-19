// Copies the committed circuit artifacts and the testnet deployment into public/
// so the browser can prove and find the contracts. Runs before dev and build.
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("public/circuits", { recursive: true });
for (const f of ["bid_validity.wasm", "bid_validity.zkey", "clear.wasm", "clear.zkey"]) cpSync(`../circuits/build/${f}`, `public/circuits/${f}`);
console.log("copied circuit artifacts to public/circuits");
