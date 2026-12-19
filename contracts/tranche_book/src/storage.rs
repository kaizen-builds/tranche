//! Storage layout and TTL policy.
//!
//! Config lives in instance storage. Rounds, bids and results are persistent and
//! every write extends their TTL to cover `settle_by + 7 days`. Temporary storage
//! is never used for escrow or commitments.

use soroban_sdk::{contracttype, panic_with_error, Address, Env};

use crate::{
    errors::Error,
    types::{Bid, ClearResult, Config, Round},
};

pub const N_SLOTS: u32 = 8;
const DAY: u64 = 86_400;
/// Retention after settle_by, so refunds and claims stay possible.
pub const GRACE_SECS: u64 = 7 * DAY;
/// Conservative ledger close time used to convert seconds to ledgers.
/// Shorter than the real ~5-6 s, so we over-extend rather than under-extend.
const SECS_PER_LEDGER: u64 = 5;
const INSTANCE_TTL: u32 = 30 * 17_280; // ~30 days

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    NextRound,
    Round(u32),
    Bid(u32, u32),
    BidderSlot(u32, Address),
    Eligible(u32, Address),
    Result(u32),
}

pub fn bump_instance(env: &Env) {
    let max = env.storage().max_ttl();
    let to = INSTANCE_TTL.min(max);
    env.storage().instance().extend_ttl(to, to);
}

/// Ledgers needed for an entry to survive until `settle_by + GRACE_SECS`.
pub fn ttl_for(env: &Env, settle_by: u64) -> u32 {
    let now = env.ledger().timestamp();
    let until = settle_by.saturating_add(GRACE_SECS);
    let secs = until.saturating_sub(now);
    let ledgers = secs / SECS_PER_LEDGER + 1;
    let max = env.storage().max_ttl() as u64;
    ledgers.min(max) as u32
}

fn persist<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, val: &V, settle_by: u64) {
    let p = env.storage().persistent();
    p.set(key, val);
    let ttl = ttl_for(env, settle_by);
    p.extend_ttl(key, ttl, ttl);
}

pub fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

pub fn set_config(env: &Env, c: &Config) {
    env.storage().instance().set(&DataKey::Config, c);
}

pub fn next_round_id(env: &Env) -> u32 {
    let id: u32 = env.storage().instance().get(&DataKey::NextRound).unwrap_or(1);
    env.storage().instance().set(&DataKey::NextRound, &(id + 1));
    id
}

pub fn round(env: &Env, id: u32) -> Round {
    env.storage()
        .persistent()
        .get(&DataKey::Round(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::RoundNotFound))
}

pub fn save_round(env: &Env, r: &Round) {
    persist(env, &DataKey::Round(r.id), r, r.settle_by);
}

pub fn bid(env: &Env, round: u32, slot: u32) -> Option<Bid> {
    env.storage().persistent().get(&DataKey::Bid(round, slot))
}

pub fn save_bid(env: &Env, r: &Round, b: &Bid) {
    persist(env, &DataKey::Bid(r.id, b.slot), b, r.settle_by);
}

pub fn bidder_slot(env: &Env, round: u32, bidder: &Address) -> Option<u32> {
    env.storage().persistent().get(&DataKey::BidderSlot(round, bidder.clone()))
}

pub fn set_bidder_slot(env: &Env, r: &Round, bidder: &Address, slot: u32) {
    persist(env, &DataKey::BidderSlot(r.id, bidder.clone()), &slot, r.settle_by);
}

pub fn is_eligible(env: &Env, round: u32, who: &Address) -> bool {
    env.storage().persistent().get(&DataKey::Eligible(round, who.clone())).unwrap_or(false)
}

pub fn set_eligible(env: &Env, r: &Round, who: &Address, ok: bool) {
    let key = DataKey::Eligible(r.id, who.clone());
    if ok {
        persist(env, &key, &true, r.settle_by);
    } else {
        env.storage().persistent().remove(&key);
    }
}

pub fn result(env: &Env, round: u32) -> Option<ClearResult> {
    env.storage().persistent().get(&DataKey::Result(round))
}

pub fn save_result(env: &Env, r: &Round, res: &ClearResult) {
    persist(env, &DataKey::Result(r.id), res, r.settle_by);
}

/// Re-extend every entry of a round (used by state transitions that touch all bids).
pub fn bump_round_entries(env: &Env, r: &Round) {
    let ttl = ttl_for(env, r.settle_by);
    let p = env.storage().persistent();
    p.extend_ttl(&DataKey::Round(r.id), ttl, ttl);
    for slot in 0..r.slots_used {
        let k = DataKey::Bid(r.id, slot);
        if p.has(&k) {
            p.extend_ttl(&k, ttl, ttl);
        }
    }
}
