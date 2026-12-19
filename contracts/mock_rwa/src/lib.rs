#![no_std]
//! `tTBILL`: test token standing in for a tokenized T-bill fund share.
//! SEP-41 fungible token from OpenZeppelin Contracts for Stellar, 7 decimals,
//! minted by a single admin (the issuer). Testnet only.

use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env, MuxedAddress, String, Symbol};
use stellar_tokens::fungible::{Base, Compose, FungibleToken};

const ADMIN: Symbol = symbol_short!("admin");

#[contract]
pub struct MockRwa;

#[contractimpl]
impl MockRwa {
    pub fn __constructor(e: &Env, admin: Address, name: String, symbol: String) {
        Base::set_metadata(e, 7, name, symbol);
        e.storage().instance().set(&ADMIN, &admin);
    }

    /// Admin-only mint (the issuer creates fund shares).
    pub fn mint(e: &Env, to: Address, amount: i128) {
        let admin: Address = e.storage().instance().get(&ADMIN).unwrap();
        admin.require_auth();
        <Self as FungibleToken>::ContractType::mint(e, &to, amount);
    }

    pub fn admin(e: &Env) -> Address {
        e.storage().instance().get(&ADMIN).unwrap()
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for MockRwa {
    type ContractType = Compose<(Base,)>;
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn mint_and_transfer() {
        let e = Env::default();
        e.mock_all_auths();
        let admin = Address::generate(&e);
        let id = e.register(MockRwa, (admin.clone(), String::from_str(&e, "Lagoon T-Bill"), String::from_str(&e, "tTBILL")));
        let c = MockRwaClient::new(&e, &id);
        let a = Address::generate(&e);
        let b = Address::generate(&e);
        c.mint(&a, &100);
        c.transfer(&a, &b, &40);
        assert_eq!(c.balance(&a), 60);
        assert_eq!(c.balance(&b), 40);
        assert_eq!(c.decimals(), 7);
        assert_eq!(c.symbol(), String::from_str(&e, "tTBILL"));
    }
}
