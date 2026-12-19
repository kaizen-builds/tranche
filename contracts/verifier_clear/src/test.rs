extern crate std;
use num_bigint::BigUint;
use soroban_sdk::{Bytes, Env, Vec, U256};

use crate::{Verifier, VerifierClient};

fn fixture(env: &Env) -> (Bytes, Vec<U256>) {
    let v: serde_json::Value = serde_json::from_str(include_str!("../../../circuits/build/fixtures/clear.json")).unwrap();
    let hex = v["proof"].as_str().unwrap();
    let raw: std::vec::Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
    let mut inputs = Vec::new(env);
    for x in v["public_inputs"].as_array().unwrap() {
        let n: BigUint = x.as_str().unwrap().parse().unwrap();
        let mut be = [0u8; 32];
        let b = n.to_bytes_be();
        be[32 - b.len()..].copy_from_slice(&b);
        inputs.push_back(U256::from_be_bytes(env, &Bytes::from_array(env, &be)));
    }
    (Bytes::from_slice(env, &raw), inputs)
}

#[test]
fn real_proof_verifies_and_any_flipped_input_fails() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let c = VerifierClient::new(&env, &env.register(Verifier, ()));
    let (proof, inputs) = fixture(&env);
    assert_eq!(inputs.len(), c.n_public());
    env.cost_estimate().budget().reset_default();
    assert!(c.verify(&proof, &inputs));
    let b = env.cost_estimate().budget();
    std::println!("verify cost (clear): cpu={} mem={}", b.cpu_instruction_cost(), b.memory_bytes_cost());
    for i in 0..inputs.len() {
        let mut t = inputs.clone();
        t.set(i, t.get(i).unwrap().add(&U256::from_u32(&env, 1)));
        assert!(!c.verify(&proof, &t), "input {i} flipped still verified");
    }
}

#[test]
fn malformed_calls_return_false() {
    let env = Env::default();
    let c = VerifierClient::new(&env, &env.register(Verifier, ()));
    let (proof, inputs) = fixture(&env);
    // wrong length proof
    assert!(!c.verify(&proof.slice(0..255), &inputs));
    // wrong input count
    let mut fewer = inputs.clone();
    fewer.pop_back();
    assert!(!c.verify(&proof, &fewer));
    // non-canonical input (x + r aliases x)
    let r = U256::from_be_bytes(&env, &Bytes::from_array(&env, &[
        0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
        0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
    ]));
    let mut alias = inputs.clone();
    alias.set(1, alias.get(1).unwrap().add(&r));
    assert!(!c.verify(&proof, &alias));
}

#[test]
fn proof_from_the_other_circuit_fails() {
    let env = Env::default();
    let c = VerifierClient::new(&env, &env.register(Verifier, ()));
    let (_, inputs) = fixture(&env);
    // A (G1) and C (G1) swapped: still valid points, wrong proof.
    let (proof, _) = fixture(&env);
    let mut swapped = Bytes::new(&env);
    swapped.append(&proof.slice(192..256));
    swapped.append(&proof.slice(64..192));
    swapped.append(&proof.slice(0..64));
    assert!(!c.verify(&swapped, &inputs));
}
