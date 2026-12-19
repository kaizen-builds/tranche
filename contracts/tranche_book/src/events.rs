use soroban_sdk::{contractevent, Address, Bytes, BytesN, Vec};

use crate::types::Mode;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RoundCreated {
    #[topic]
    pub round: u32,
    pub issuer: Address,
    pub asset: Address,
    pub supply: i128,
    pub reserve: i128,
    pub close_at: u64,
    pub settle_by: u64,
    pub mode: Mode,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EligibilitySet {
    #[topic]
    pub round: u32,
    pub addrs: Vec<Address>,
    pub ok: bool,
}

/// Carries both ciphertexts so the settler and auditor need no off-chain database.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BidSealed {
    #[topic]
    pub round: u32,
    pub slot: u32,
    pub bidder: Address,
    pub commitment: BytesN<32>,
    pub escrow: i128,
    pub enc_settler: Bytes,
    pub enc_auditor: Bytes,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BidWithdrawn {
    #[topic]
    pub round: u32,
    pub slot: u32,
    pub bidder: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BidRevealed {
    #[topic]
    pub round: u32,
    pub slot: u32,
    pub price: i128,
    pub qty: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Cleared {
    #[topic]
    pub round: u32,
    pub clearing_price: i128,
    pub alloc: Vec<i128>,
    pub sold: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Settled {
    #[topic]
    pub round: u32,
    pub issuer_proceeds: i128,
    pub unsold: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claimed {
    #[topic]
    pub round: u32,
    pub slot: u32,
    pub bidder: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RoundCancelled {
    #[topic]
    pub round: u32,
}
