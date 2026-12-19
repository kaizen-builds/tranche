//! Commitment scheme shared with `packages/core` and the circuits.
//!
//! `C = Poseidon(price, qty, salt, addr_field, round_id)` over BN254 (circomlib params).
//! `addr_field` = first 31 bytes of `sha256(ScVal XDR of bidder)`, big-endian.

use soroban_poseidon::poseidon_hash;
use soroban_sdk::{crypto::bn254::Bn254Fr, xdr::ToXdr, Address, Bytes, BytesN, Env, U256};

/// BN254 scalar field modulus r, big-endian.
pub const FIELD_R_BE: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

pub fn addr_field(env: &Env, addr: &Address) -> U256 {
    let digest = env.crypto().sha256(&addr.clone().to_xdr(env)).to_array();
    let mut be = [0u8; 32];
    be[1..].copy_from_slice(&digest[..31]);
    U256::from_be_bytes(env, &Bytes::from_array(env, &be))
}

/// True when the 32 big-endian bytes encode an integer < r.
pub fn is_canonical(b: &BytesN<32>) -> bool {
    b.to_array() < FIELD_R_BE
}

/// Splits `b` into 32-byte big-endian field elements and appends them to `out`.
/// Returns false if the length is not `32 * n` or an element is not `< r`.
pub fn push_fields(env: &Env, b: &Bytes, n: u32, out: &mut soroban_sdk::Vec<U256>) -> bool {
    if b.len() != 32 * n {
        return false;
    }
    for i in 0..n {
        let chunk = b.slice(32 * i..32 * (i + 1));
        let mut arr = [0u8; 32];
        chunk.copy_into_slice(&mut arr);
        if arr >= FIELD_R_BE {
            return false;
        }
        out.push_back(U256::from_be_bytes(env, &chunk));
    }
    true
}

pub fn to_u256(env: &Env, b: &BytesN<32>) -> U256 {
    U256::from_be_bytes(env, &Bytes::from(b.clone()))
}

pub fn from_i128(env: &Env, x: i128) -> U256 {
    assert!(x >= 0);
    U256::from_u128(env, x as u128)
}

pub fn commitment(env: &Env, price: i128, qty: i128, salt: &U256, addr: &U256, round_id: u32) -> U256 {
    let inputs = soroban_sdk::vec![
        env,
        from_i128(env, price),
        from_i128(env, qty),
        salt.clone(),
        addr.clone(),
        U256::from_u32(env, round_id),
    ];
    poseidon_hash::<6, Bn254Fr>(env, &inputs)
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use num_bigint::BigUint;
    use soroban_sdk::String as SString;

    fn u256(env: &Env, dec: &str) -> U256 {
        let n: BigUint = dec.parse().unwrap();
        let mut be = [0u8; 32];
        let bytes = n.to_bytes_be();
        be[32 - bytes.len()..].copy_from_slice(&bytes);
        U256::from_be_bytes(env, &Bytes::from_array(env, &be))
    }

    fn vectors() -> serde_json::Value {
        serde_json::from_str(include_str!("../../../vectors/crypto.json")).unwrap()
    }

    /// Gate 1: Rust Poseidon == circomlib Poseidon.
    #[test]
    fn poseidon5_parity_with_circomlib() {
        let env = Env::default();
        for v in vectors()["poseidon5"].as_array().unwrap() {
            let ins: std::vec::Vec<U256> = v["inputs"].as_array().unwrap().iter().map(|x| u256(&env, x.as_str().unwrap())).collect();
            let mut sv = soroban_sdk::Vec::new(&env);
            for x in ins {
                sv.push_back(x);
            }
            let got = poseidon_hash::<6, Bn254Fr>(&env, &sv);
            assert_eq!(got, u256(&env, v["output"].as_str().unwrap()));
        }
    }

    #[test]
    fn addr_field_parity_with_js() {
        let env = Env::default();
        for v in vectors()["addrs"].as_array().unwrap() {
            let a = Address::from_string(&SString::from_str(&env, v["address"].as_str().unwrap()));
            assert_eq!(addr_field(&env, &a), u256(&env, v["addr_field"].as_str().unwrap()));
        }
    }

    #[test]
    fn commitment_parity_with_js() {
        let env = Env::default();
        for v in vectors()["commitments"].as_array().unwrap() {
            let a = Address::from_string(&SString::from_str(&env, v["bidder"].as_str().unwrap()));
            let c = commitment(
                &env,
                v["price"].as_str().unwrap().parse().unwrap(),
                v["qty"].as_str().unwrap().parse().unwrap(),
                &u256(&env, v["salt"].as_str().unwrap()),
                &addr_field(&env, &a),
                v["round_id"].as_u64().unwrap() as u32,
            );
            assert_eq!(c, u256(&env, v["commitment"].as_str().unwrap()));
        }
    }

    #[test]
    fn canonical_check() {
        let env = Env::default();
        assert!(is_canonical(&BytesN::from_array(&env, &[0u8; 32])));
        assert!(!is_canonical(&BytesN::from_array(&env, &FIELD_R_BE)));
        assert!(!is_canonical(&BytesN::from_array(&env, &[0xffu8; 32])));
    }
}
