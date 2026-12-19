use soroban_sdk::{contracttype, Address, BytesN, Vec};

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Mode {
    /// Bids carry a Groth16 validity proof; clearing is proven by the settler.
    Zk = 0,
    /// Fallback: openings are revealed on-chain after close and cleared by the contract.
    Reveal = 1,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open = 0,
    Finalized = 1,
    Settled = 2,
    Cancelled = 3,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub verifier_bid: Address,
    pub verifier_clear: Address,
    pub usdc: Address,
    /// Baby Jubjub public keys, x || y (32 bytes each, big-endian). Bids are encrypted to them,
    /// and the bid proof shows the ciphertexts hold the committed opening.
    pub settler_pubkey: BytesN<64>,
    pub auditor_pubkey: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Round {
    pub id: u32,
    pub issuer: Address,
    pub asset: Address,
    /// 10^decimals of `asset`: base units per whole unit.
    pub asset_unit: i128,
    /// Whole asset units on sale.
    pub supply: i128,
    /// Minimum price, USDC base units per whole unit.
    pub reserve: i128,
    pub close_at: u64,
    /// Reveal mode: last second (exclusive) for reveals. Unused in Zk mode.
    pub reveal_until: u64,
    pub settle_by: u64,
    pub mode: Mode,
    pub status: Status,
    /// Slots ever used (bids are append-only; a withdrawn slot is not reused).
    pub slots_used: u32,
    /// Bids currently live (not withdrawn).
    pub active: u32,
    /// Reveal mode: number of live bids revealed so far.
    pub revealed: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Bid {
    pub bidder: Address,
    pub slot: u32,
    pub commitment: BytesN<32>,
    /// USDC base units held in escrow.
    pub escrow: i128,
    pub active: bool,
    /// Reveal mode only: opened values (zero until revealed).
    pub revealed: bool,
    pub price: i128,
    pub qty: i128,
    /// Asset allocation delivered (settle or claim). True when there is nothing to deliver.
    pub delivered: bool,
    /// USDC escrow refund (escrow - payment) paid.
    pub refunded: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClearResult {
    pub clearing_price: i128,
    /// Whole units per slot, length 8.
    pub alloc: Vec<i128>,
    pub sold: i128,
}
