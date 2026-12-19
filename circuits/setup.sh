#!/usr/bin/env bash
# Local Groth16 trusted setup for the hackathon build.
# PRODUCTION NEEDS A PUBLIC MULTI-PARTY CEREMONY: whoever knows the toxic waste
# from these local contributions could forge proofs.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build/tmp
SNARK="npx --no-install snarkjs"
PTAU=build/tmp/pot14_final.ptau
ent() { od -An -tx1 -N32 /dev/urandom | tr -d " \n"; }

if [ ! -f "$PTAU" ]; then
  $SNARK powersoftau new bn128 14 build/tmp/pot14_0.ptau
  $SNARK powersoftau contribute build/tmp/pot14_0.ptau build/tmp/pot14_1.ptau --name="tranche local 1" -e="$(ent)"
  $SNARK powersoftau beacon build/tmp/pot14_1.ptau build/tmp/pot14_beacon.ptau "$(ent)" 10 -n="tranche beacon"
  $SNARK powersoftau prepare phase2 build/tmp/pot14_beacon.ptau "$PTAU"
fi

for c in bid_validity clear; do
  circom $c.circom --r1cs --wasm --sym -l ../node_modules -o build
  $SNARK groth16 setup build/$c.r1cs "$PTAU" build/tmp/${c}_0.zkey
  $SNARK zkey contribute build/tmp/${c}_0.zkey build/tmp/${c}_1.zkey --name="tranche local" -e="$(ent)"
  $SNARK zkey beacon build/tmp/${c}_1.zkey build/$c.zkey "$(ent)" 10 -n="tranche phase2 beacon"
  $SNARK zkey verify build/$c.r1cs "$PTAU" build/$c.zkey
  $SNARK zkey export verificationkey build/$c.zkey build/$c.vkey.json
  cp build/${c}_js/${c}.wasm build/$c.wasm
done
echo "setup done: build/*.wasm, build/*.zkey, build/*.vkey.json"
