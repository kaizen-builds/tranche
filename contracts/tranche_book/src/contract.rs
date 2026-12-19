use soroban_sdk::{
    contract, contractclient, contractimpl, panic_with_error, token, Address, Bytes, BytesN, Env, Vec, U256,
};

use crate::{
    clearing::{self, BidIn},
    crypto,
    errors::Error,
    events,
    storage::{self, N_SLOTS},
    types::{Bid, ClearResult, Config, Mode, Round, Status},
};

/// Interface of the generated Groth16 verifier contracts (verifier_bid, verifier_clear).
#[contractclient(name = "VerifierClient")]
#[allow(dead_code)]
pub trait Verifier {
    fn verify(env: Env, proof: Bytes, public_inputs: Vec<U256>) -> bool;
}

/// Prices and quantities must fit the circuits' 40-bit range checks.
const MAX_40: i128 = 1 << 40;
const MAX_CIPHERTEXT: u32 = 256;
/// Zk mode ciphertext: E.x, E.y and three masked values (see packages/core/src/seal.ts).
const ENC_FIELDS: u32 = 5;

#[contract]
pub struct TrancheBook;

fn fail(env: &Env, e: Error) -> ! {
    panic_with_error!(env, e)
}

/// A malformed proof (bad curve point) traps inside the verifier; `try_verify`
/// turns that into a clean `BadProof` instead of an opaque host error.
fn verified(env: &Env, verifier: &Address, proof: &Bytes, inputs: &Vec<U256>) -> bool {
    matches!(VerifierClient::new(env, verifier).try_verify(proof, inputs), Ok(Ok(true)))
}

fn now(env: &Env) -> u64 {
    env.ledger().timestamp()
}

fn usdc(env: &Env) -> token::Client<'_> {
    token::Client::new(env, &storage::config(env).usdc)
}

#[contractimpl]
impl TrancheBook {
    pub fn __constructor(
        env: Env,
        admin: Address,
        verifier_bid: Address,
        verifier_clear: Address,
        usdc: Address,
        settler_pubkey: BytesN<64>,
        auditor_pubkey: BytesN<64>,
    ) {
        let mut probe = soroban_sdk::Vec::new(&env);
        if !crypto::push_fields(&env, &Bytes::from(settler_pubkey.clone()), 2, &mut probe)
            || !crypto::push_fields(&env, &Bytes::from(auditor_pubkey.clone()), 2, &mut probe)
        {
            fail(&env, Error::InvalidParams);
        }
        storage::set_config(
            &env,
            &Config { admin, verifier_bid, verifier_clear, usdc, settler_pubkey, auditor_pubkey },
        );
        storage::bump_instance(&env);
    }

    // ------------------------------------------------------------------ issuer

    /// Open a round and escrow `supply` whole units of `asset` from the issuer.
    #[allow(clippy::too_many_arguments)]
    pub fn create_round(
        env: Env,
        issuer: Address,
        asset: Address,
        supply: i128,
        reserve: i128,
        close_at: u64,
        reveal_until: u64,
        settle_by: u64,
        mode: Mode,
    ) -> u32 {
        issuer.require_auth();
        let t = now(&env);
        if supply <= 0
            || supply >= MAX_40
            || reserve <= 0
            || reserve >= MAX_40
            || close_at <= t
            || reveal_until < close_at
            || settle_by <= reveal_until
        {
            fail(&env, Error::InvalidParams);
        }
        let asset_token = token::Client::new(&env, &asset);
        let decimals = asset_token.decimals();
        if decimals > 18 {
            fail(&env, Error::InvalidParams);
        }
        let asset_unit = 10i128.pow(decimals);

        let id = storage::next_round_id(&env);
        let round = Round {
            id,
            issuer: issuer.clone(),
            asset: asset.clone(),
            asset_unit,
            supply,
            reserve,
            close_at,
            reveal_until,
            settle_by,
            mode,
            status: Status::Open,
            slots_used: 0,
            active: 0,
            revealed: 0,
        };
        storage::save_round(&env, &round);
        storage::bump_instance(&env);
        asset_token.transfer(&issuer, &env.current_contract_address(), &(supply * asset_unit));
        events::RoundCreated { round: id, issuer, asset, supply, reserve, close_at, settle_by, mode }.publish(&env);
        id
    }

    /// Issuer-managed allowlist. Kept behind `is_eligible` so an identity-registry
    /// check (e.g. OpenZeppelin RWA identity) can replace it without touching bids.
    pub fn set_eligible(env: Env, round: u32, addrs: Vec<Address>, ok: bool) {
        let r = storage::round(&env, round);
        r.issuer.require_auth();
        if r.status != Status::Open {
            fail(&env, Error::AlreadyFinalized);
        }
        for a in addrs.iter() {
            storage::set_eligible(&env, &r, &a, ok);
        }
        events::EligibilitySet { round, addrs, ok }.publish(&env);
    }

    pub fn is_eligible(env: Env, round: u32, who: Address) -> bool {
        storage::is_eligible(&env, round, &who)
    }

    // ------------------------------------------------------------------ bidders

    /// Place a sealed bid. In Zk mode `proof` is a Groth16 proof that the hidden
    /// (price, qty, salt) open `commitment` for this bidder and round, that
    /// price >= reserve, 1 <= qty <= supply and price * qty <= escrow, and that
    /// `enc_settler` / `enc_auditor` (160 bytes each) encrypt exactly that opening
    /// to the book's settler and auditor keys (verifiable encryption).
    #[allow(clippy::too_many_arguments)]
    pub fn submit_bid(
        env: Env,
        round: u32,
        bidder: Address,
        commitment: BytesN<32>,
        escrow: i128,
        proof: Bytes,
        enc_settler: Bytes,
        enc_auditor: Bytes,
    ) -> u32 {
        bidder.require_auth();
        let mut r = storage::round(&env, round);
        if r.status != Status::Open || now(&env) >= r.close_at {
            fail(&env, Error::RoundClosed);
        }
        if !storage::is_eligible(&env, round, &bidder) {
            fail(&env, Error::NotEligible);
        }
        if storage::bidder_slot(&env, round, &bidder).is_some() {
            fail(&env, Error::DuplicateBid);
        }
        if r.slots_used >= N_SLOTS {
            fail(&env, Error::Full);
        }
        if escrow <= 0 {
            fail(&env, Error::InsufficientEscrow);
        }
        if !crypto::is_canonical(&commitment)
            || enc_settler.len() > MAX_CIPHERTEXT
            || enc_auditor.len() > MAX_CIPHERTEXT
        {
            fail(&env, Error::InvalidParams);
        }

        if r.mode == Mode::Zk {
            let cfg = storage::config(&env);
            let mut inputs = soroban_sdk::vec![
                &env,
                crypto::to_u256(&env, &commitment),
                U256::from_u32(&env, round),
                crypto::addr_field(&env, &bidder),
                crypto::from_i128(&env, escrow),
                crypto::from_i128(&env, r.reserve),
                crypto::from_i128(&env, r.supply),
            ];
            let ok = crypto::push_fields(&env, &Bytes::from(cfg.settler_pubkey.clone()), 2, &mut inputs)
                && crypto::push_fields(&env, &Bytes::from(cfg.auditor_pubkey.clone()), 2, &mut inputs)
                && crypto::push_fields(&env, &enc_settler, ENC_FIELDS, &mut inputs)
                && crypto::push_fields(&env, &enc_auditor, ENC_FIELDS, &mut inputs);
            if !ok {
                fail(&env, Error::InvalidParams);
            }
            if !verified(&env, &cfg.verifier_bid, &proof, &inputs) {
                fail(&env, Error::BadProof);
            }
        }

        let slot = r.slots_used;
        r.slots_used += 1;
        r.active += 1;
        let b = Bid {
            bidder: bidder.clone(),
            slot,
            commitment: commitment.clone(),
            escrow,
            active: true,
            revealed: false,
            price: 0,
            qty: 0,
            delivered: false,
            refunded: false,
        };
        storage::save_bid(&env, &r, &b);
        storage::set_bidder_slot(&env, &r, &bidder, slot);
        storage::save_round(&env, &r);
        usdc(&env).transfer(&bidder, &env.current_contract_address(), &escrow);
        events::BidSealed { round, slot, bidder, commitment, escrow, enc_settler, enc_auditor }.publish(&env);
        slot
    }

    /// Withdraw before close. The slot stays used (slot order is submission order)
    /// and the address may not bid again in this round.
    pub fn withdraw_bid(env: Env, round: u32, bidder: Address) {
        bidder.require_auth();
        let mut r = storage::round(&env, round);
        if r.status != Status::Open || now(&env) >= r.close_at {
            fail(&env, Error::RoundClosed);
        }
        let slot = storage::bidder_slot(&env, round, &bidder).unwrap_or_else(|| fail(&env, Error::BidNotFound));
        let mut b = storage::bid(&env, round, slot).unwrap();
        if !b.active {
            fail(&env, Error::BidNotFound);
        }
        b.active = false;
        b.delivered = true;
        b.refunded = true;
        r.active -= 1;
        storage::save_bid(&env, &r, &b);
        storage::save_round(&env, &r);
        usdc(&env).transfer(&env.current_contract_address(), &bidder, &b.escrow);
        events::BidWithdrawn { round, slot, bidder }.publish(&env);
    }

    // ------------------------------------------------------------------ reveal mode

    /// Open a bid on-chain (Reveal mode). Anyone holding the opening may call it,
    /// e.g. the bidder or the settler.
    pub fn reveal(env: Env, round: u32, bidder: Address, price: i128, qty: i128, salt: U256) {
        let mut r = storage::round(&env, round);
        if r.mode != Mode::Reveal {
            fail(&env, Error::WrongMode);
        }
        if r.status != Status::Open {
            fail(&env, Error::AlreadyFinalized);
        }
        let t = now(&env);
        if t < r.close_at {
            fail(&env, Error::RoundOpen);
        }
        if t >= r.reveal_until {
            fail(&env, Error::LateReveal);
        }
        let slot = storage::bidder_slot(&env, round, &bidder).unwrap_or_else(|| fail(&env, Error::BidNotFound));
        let mut b = storage::bid(&env, round, slot).unwrap();
        if !b.active {
            fail(&env, Error::BidNotFound);
        }
        if b.revealed {
            fail(&env, Error::AlreadyRevealed);
        }
        if price < 0 || qty < 0 || price >= MAX_40 || qty >= MAX_40 {
            fail(&env, Error::BadReveal);
        }
        let c = crypto::commitment(&env, price, qty, &salt, &crypto::addr_field(&env, &bidder), round);
        if c != crypto::to_u256(&env, &b.commitment) {
            fail(&env, Error::BadReveal);
        }
        if price.checked_mul(qty).is_none_or(|v| v > b.escrow) {
            fail(&env, Error::InsufficientEscrow);
        }
        b.revealed = true;
        b.price = price;
        b.qty = qty;
        r.revealed += 1;
        storage::save_bid(&env, &r, &b);
        storage::save_round(&env, &r);
        events::BidRevealed { round, slot, price, qty }.publish(&env);
    }

    /// Clear a Reveal-mode round on-chain with the shared rule. Allowed after
    /// `reveal_until`, or as soon as every live bid has been revealed.
    pub fn finalize_reveal(env: Env, round: u32) -> ClearResult {
        let mut r = storage::round(&env, round);
        if r.mode != Mode::Reveal {
            fail(&env, Error::WrongMode);
        }
        Self::check_finalizable(&env, &r);
        let t = now(&env);
        if t < r.reveal_until && r.revealed < r.active {
            fail(&env, Error::RoundOpen);
        }
        let mut bids: [Option<BidIn>; clearing::N_SLOTS] = [None; clearing::N_SLOTS];
        for slot in 0..r.slots_used {
            if let Some(b) = storage::bid(&env, round, slot) {
                if b.active && b.revealed {
                    bids[slot as usize] = Some(BidIn { price: b.price, qty: b.qty });
                }
            }
        }
        let c = clearing::clear(r.supply, r.reserve, &bids);
        let mut alloc = Vec::new(&env);
        for a in c.alloc {
            alloc.push_back(a);
        }
        let res = ClearResult { clearing_price: c.clearing_price, alloc, sold: c.sold };
        Self::store_result(&env, &mut r, &res);
        res
    }

    // ------------------------------------------------------------------ zk mode

    /// Finalize a Zk-mode round with the settler's clearing proof. The contract
    /// builds every public input from its own storage except the claimed result.
    pub fn finalize(env: Env, round: u32, clearing_price: i128, alloc: Vec<i128>, proof: Bytes) -> ClearResult {
        let mut r = storage::round(&env, round);
        if r.mode != Mode::Zk {
            fail(&env, Error::WrongMode);
        }
        Self::check_finalizable(&env, &r);
        if alloc.len() != N_SLOTS || clearing_price < 0 || clearing_price >= MAX_40 {
            fail(&env, Error::InvalidParams);
        }

        let mut inputs: Vec<U256> = Vec::new(&env);
        inputs.push_back(U256::from_u32(&env, round));
        inputs.push_back(crypto::from_i128(&env, r.supply));
        inputs.push_back(crypto::from_i128(&env, r.reserve));
        let mut commitments: Vec<U256> = Vec::new(&env);
        let mut escrows = [0i128; N_SLOTS as usize];
        for slot in 0..N_SLOTS {
            match storage::bid(&env, round, slot).filter(|b| b.active) {
                Some(b) => {
                    inputs.push_back(U256::from_u32(&env, 1));
                    commitments.push_back(crypto::to_u256(&env, &b.commitment));
                    escrows[slot as usize] = b.escrow;
                }
                None => {
                    inputs.push_back(U256::from_u32(&env, 0));
                    commitments.push_back(U256::from_u32(&env, 0));
                }
            }
        }
        inputs.append(&commitments);
        inputs.push_back(crypto::from_i128(&env, clearing_price));
        let mut sold: i128 = 0;
        for (i, a) in alloc.iter().enumerate() {
            if !(0..MAX_40).contains(&a) {
                fail(&env, Error::InvalidParams);
            }
            // Defence in depth: the circuits already imply this.
            if a * clearing_price > escrows[i] {
                fail(&env, Error::InsufficientEscrow);
            }
            sold += a;
            inputs.push_back(crypto::from_i128(&env, a));
        }
        if sold > r.supply {
            fail(&env, Error::InvalidParams);
        }

        let cfg = storage::config(&env);
        if !verified(&env, &cfg.verifier_clear, &proof, &inputs) {
            fail(&env, Error::BadProof);
        }
        let res = ClearResult { clearing_price, alloc, sold };
        Self::store_result(&env, &mut r, &res);
        res
    }

    // ------------------------------------------------------------------ settlement

    /// Push settlement: asset to winners, payment to the issuer, escrow change back
    /// to every bidder, unsold supply back to the issuer. Callable by anyone.
    /// A transfer that fails (e.g. the account cannot receive) is skipped and left
    /// for `claim`; the issuer is paid regardless because the funds are escrowed here.
    pub fn settle(env: Env, round: u32) -> i128 {
        let mut r = storage::round(&env, round);
        match r.status {
            Status::Finalized => {}
            Status::Settled => fail(&env, Error::AlreadySettled),
            _ => fail(&env, Error::NotFinalized),
        }
        let res = storage::result(&env, round).unwrap();
        let me = env.current_contract_address();
        let asset = token::Client::new(&env, &r.asset);
        let cash = usdc(&env);
        let mut proceeds: i128 = 0;

        for slot in 0..r.slots_used {
            let Some(mut b) = storage::bid(&env, round, slot) else { continue };
            if !b.active {
                continue;
            }
            let alloc = res.alloc.get(slot).unwrap_or(0);
            let pay = alloc * res.clearing_price;
            proceeds += pay;
            if !b.delivered {
                b.delivered = alloc == 0 || asset.try_transfer(&me, &b.bidder, &(alloc * r.asset_unit)).is_ok();
            }
            if b.delivered && !b.refunded {
                let change = b.escrow - pay;
                b.refunded = change == 0 || cash.try_transfer(&me, &b.bidder, &change).is_ok();
            }
            storage::save_bid(&env, &r, &b);
        }

        if proceeds > 0 {
            cash.transfer(&me, &r.issuer, &proceeds);
        }
        let unsold = r.supply - res.sold;
        if unsold > 0 {
            asset.transfer(&me, &r.issuer, &(unsold * r.asset_unit));
        }
        r.status = Status::Settled;
        storage::save_round(&env, &r);
        events::Settled { round, issuer_proceeds: proceeds, unsold }.publish(&env);
        proceeds
    }

    /// Pull fallback for a bidder whose push transfer failed, or who wants their
    /// allocation before anyone calls `settle`.
    pub fn claim(env: Env, round: u32, bidder: Address) {
        let r = storage::round(&env, round);
        if r.status != Status::Finalized && r.status != Status::Settled {
            fail(&env, Error::NotFinalized);
        }
        let slot = storage::bidder_slot(&env, round, &bidder).unwrap_or_else(|| fail(&env, Error::BidNotFound));
        let mut b = storage::bid(&env, round, slot).unwrap();
        if !b.active || (b.delivered && b.refunded) {
            fail(&env, Error::AlreadySettled);
        }
        let res = storage::result(&env, round).unwrap();
        let alloc = res.alloc.get(slot).unwrap_or(0);
        let pay = alloc * res.clearing_price;
        let me = env.current_contract_address();
        if !b.delivered {
            if alloc > 0 {
                token::Client::new(&env, &r.asset).transfer(&me, &bidder, &(alloc * r.asset_unit));
            }
            b.delivered = true;
        }
        if !b.refunded {
            let change = b.escrow - pay;
            if change > 0 {
                usdc(&env).transfer(&me, &bidder, &change);
            }
            b.refunded = true;
        }
        storage::save_bid(&env, &r, &b);
        events::Claimed { round, slot, bidder }.publish(&env);
    }

    /// Safety valve: nobody finalized before `settle_by`. Everyone gets their full
    /// escrow back and the issuer gets the asset back. Callable by anyone.
    pub fn cancel_expired(env: Env, round: u32) {
        let mut r = storage::round(&env, round);
        if r.status != Status::Open {
            fail(&env, Error::AlreadyFinalized);
        }
        if now(&env) < r.settle_by {
            fail(&env, Error::NotExpired);
        }
        let me = env.current_contract_address();
        let cash = usdc(&env);
        for slot in 0..r.slots_used {
            let Some(mut b) = storage::bid(&env, round, slot) else { continue };
            if b.active && !b.refunded {
                cash.transfer(&me, &b.bidder, &b.escrow);
                b.refunded = true;
                b.delivered = true;
                storage::save_bid(&env, &r, &b);
            }
        }
        token::Client::new(&env, &r.asset).transfer(&me, &r.issuer, &(r.supply * r.asset_unit));
        r.status = Status::Cancelled;
        storage::save_round(&env, &r);
        events::RoundCancelled { round }.publish(&env);
    }

    // ------------------------------------------------------------------ views

    pub fn get_config(env: Env) -> Config {
        storage::config(&env)
    }

    pub fn get_round(env: Env, round: u32) -> Round {
        storage::round(&env, round)
    }

    pub fn get_bid(env: Env, round: u32, slot: u32) -> Option<Bid> {
        storage::bid(&env, round, slot)
    }

    pub fn get_result(env: Env, round: u32) -> Option<ClearResult> {
        storage::result(&env, round)
    }

    /// Next round id that `create_round` will assign.
    pub fn next_round(env: Env) -> u32 {
        env.storage().instance().get(&storage::DataKey::NextRound).unwrap_or(1)
    }
}

impl TrancheBook {
    fn check_finalizable(env: &Env, r: &Round) {
        if r.status != Status::Open {
            fail(env, Error::AlreadyFinalized);
        }
        let t = now(env);
        if t < r.close_at {
            fail(env, Error::RoundOpen);
        }
        if t >= r.settle_by {
            fail(env, Error::Expired);
        }
    }

    fn store_result(env: &Env, r: &mut Round, res: &ClearResult) {
        r.status = Status::Finalized;
        storage::save_result(env, r, res);
        storage::save_round(env, r);
        storage::bump_round_entries(env, r);
        storage::bump_instance(env);
        events::Cleared {
            round: r.id,
            clearing_price: res.clearing_price,
            alloc: res.alloc.clone(),
            sold: res.sold,
        }
        .publish(env);
    }
}
