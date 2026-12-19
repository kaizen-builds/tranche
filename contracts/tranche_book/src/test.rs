#![cfg(test)]
extern crate std;

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{storage::Persistent as _, Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Bytes, BytesN, Env, Vec, U256,
};

use crate::{crypto, storage::DataKey, Error, Mode, Status, TrancheBook, TrancheBookClient};

fn se(e: Error) -> soroban_sdk::Error {
    e.into()
}

// ---------------------------------------------------------------- mock verifier

/// Stands in for a generated Groth16 verifier. Returns the stored flag and
/// records the public inputs of the last call so tests can inspect them.
#[contract]
pub struct MockVerifier;

#[contractimpl]
impl MockVerifier {
    pub fn set_ok(env: Env, ok: bool) {
        env.storage().instance().set(&symbol_short!("ok"), &ok);
    }
    pub fn verify(env: Env, _proof: Bytes, public_inputs: Vec<U256>) -> bool {
        env.storage().instance().set(&symbol_short!("last"), &public_inputs);
        env.storage().instance().get(&symbol_short!("ok")).unwrap_or(true)
    }
    pub fn last(env: Env) -> Vec<U256> {
        env.storage().instance().get(&symbol_short!("last")).unwrap()
    }
}

// ---------------------------------------------------------------- fixture

const UNIT: i128 = 10_000_000; // 7 decimals for both tTBILL (SAC here) and USDC
const T0: u64 = 1_800_000_000;
const CLOSE: u64 = T0 + 3_600;
const REVEAL_UNTIL: u64 = CLOSE + 3_600;
const SETTLE_BY: u64 = REVEAL_UNTIL + 3_600;

fn usd(x: f64) -> i128 {
    (x * UNIT as f64).round() as i128
}

struct Fx<'a> {
    env: Env,
    book: TrancheBookClient<'a>,
    usdc: TokenClient<'a>,
    asset: TokenClient<'a>,
    issuer: Address,
    vbid: MockVerifierClient<'a>,
    vclear: MockVerifierClient<'a>,
}

struct B {
    who: Address,
    price: i128,
    qty: i128,
    salt: U256,
    escrow: i128,
}

fn setup<'a>() -> Fx<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = T0;
        l.sequence_number = 100;
        l.max_entry_ttl = 6_312_000; // ~1 year
    });
    let admin = Address::generate(&env);
    let issuer = Address::generate(&env);
    let usdc_sac = env.register_stellar_asset_contract_v2(admin.clone());
    let asset_sac = env.register_stellar_asset_contract_v2(issuer.clone());
    StellarAssetClient::new(&env, &asset_sac.address()).mint(&issuer, &(1_000_000 * UNIT));
    let vbid = env.register(MockVerifier, ());
    let vclear = env.register(MockVerifier, ());
    let book = env.register(
        TrancheBook,
        (
            admin.clone(),
            vbid.clone(),
            vclear.clone(),
            usdc_sac.address(),
            BytesN::from_array(&env, &[1u8; 64]),
            BytesN::from_array(&env, &[2u8; 64]),
        ),
    );
    Fx {
        book: TrancheBookClient::new(&env, &book),
        usdc: TokenClient::new(&env, &usdc_sac.address()),
        asset: TokenClient::new(&env, &asset_sac.address()),
        vbid: MockVerifierClient::new(&env, &vbid),
        vclear: MockVerifierClient::new(&env, &vclear),
        issuer,
        env,
    }
}

impl<'a> Fx<'a> {
    fn round(&self, mode: Mode, supply: i128) -> u32 {
        self.book.create_round(&self.issuer, &self.asset.address, &supply, &usd(0.95), &CLOSE, &REVEAL_UNTIL, &SETTLE_BY, &mode)
    }

    fn bidder(&self, round: u32, price: i128, qty: i128, escrow: i128) -> B {
        let who = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.usdc.address).mint(&who, &(10_000 * UNIT));
        self.book.set_eligible(&round, &vec![&self.env, who.clone()], &true);
        let salt = U256::from_u128(&self.env, 0xdead_beef_0000 + qty as u128 * 7 + price as u128);
        B { who, price, qty, salt, escrow }
    }

    fn commit(&self, round: u32, b: &B) -> BytesN<32> {
        let c = crypto::commitment(&self.env, b.price, b.qty, &b.salt, &crypto::addr_field(&self.env, &b.who), round);
        let mut arr = [0u8; 32];
        c.to_be_bytes().copy_into_slice(&mut arr);
        BytesN::from_array(&self.env, &arr)
    }

    fn submit(&self, round: u32, b: &B) -> u32 {
        let enc = Bytes::from_array(&self.env, &[7u8; 160]);
        self.book.submit_bid(&round, &b.who, &self.commit(round, b), &b.escrow, &Bytes::new(&self.env), &enc, &enc)
    }

    fn reveal(&self, round: u32, b: &B) {
        self.book.reveal(&round, &b.who, &b.price, &b.qty, &b.salt);
    }

    fn at(&self, t: u64) {
        self.env.ledger().with_mut(|l| {
            let dt = t.saturating_sub(l.timestamp);
            l.timestamp = t;
            l.sequence_number += (dt / 5) as u32;
        });
    }

    /// The README story: 8 bidders, supply 1000, reserve 0.95.
    fn story(&self, round: u32) -> std::vec::Vec<B> {
        let book = [(1.02, 300), (1.01, 250), (1.00, 300), (0.99, 400), (0.98, 200), (0.97, 500), (0.96, 100), (0.95, 300)];
        book.iter()
            .map(|(p, q)| {
                let price = usd(*p);
                // escrow rounded up to the next 50 USDC bucket, so change is exercised
                let exact = price * q;
                let bucket = 50 * UNIT;
                let escrow = exact.div_euclid(bucket) * bucket + if exact % bucket == 0 { 0 } else { bucket };
                let b = self.bidder(round, price, *q, escrow);
                self.submit(round, &b);
                b
            })
            .collect()
    }
}

// ---------------------------------------------------------------- happy path

#[test]
fn story_reveal_mode_settles_to_the_base_unit() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    assert_eq!(f.asset.balance(&f.book.address), 1000 * UNIT);
    let issuer_asset_before = f.asset.balance(&f.issuer);
    let bids = f.story(r);
    let before: std::vec::Vec<i128> = bids.iter().map(|b| f.usdc.balance(&b.who)).collect();

    f.at(CLOSE);
    for b in &bids {
        f.reveal(r, b);
    }
    // all revealed: may finalize before reveal_until
    let res = f.book.finalize_reveal(&r);
    assert_eq!(res.clearing_price, usd(0.99));
    assert_eq!(res.alloc, vec![&f.env, 300, 250, 300, 150, 0, 0, 0, 0]);
    assert_eq!(res.sold, 1000);

    let proceeds = f.book.settle(&r);
    assert_eq!(proceeds, 990 * UNIT);
    assert_eq!(f.usdc.balance(&f.issuer), 990 * UNIT);
    let allocs = [300i128, 250, 300, 150, 0, 0, 0, 0];
    for (i, b) in bids.iter().enumerate() {
        assert_eq!(f.asset.balance(&b.who), allocs[i] * UNIT, "asset slot {i}");
        // net USDC change is exactly the payment, escrow change fully refunded
        assert_eq!(f.usdc.balance(&b.who), before[i] + b.escrow - allocs[i] * usd(0.99), "usdc slot {i}");
        // before[] was measured after escrow left the account
        assert_eq!(before[i] + b.escrow, 10_000 * UNIT);
    }
    assert_eq!(f.usdc.balance(&f.book.address), 0);
    assert_eq!(f.asset.balance(&f.book.address), 0);
    assert_eq!(f.asset.balance(&f.issuer), issuer_asset_before);
    assert_eq!(f.book.get_round(&r).status, Status::Settled);
}

#[test]
fn undersubscribed_returns_unsold_supply_to_issuer() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let a = f.bidder(r, usd(1.02), 300, 400 * UNIT);
    let b = f.bidder(r, usd(1.00), 200, 200 * UNIT);
    f.submit(r, &a);
    f.submit(r, &b);
    let issuer_asset = f.asset.balance(&f.issuer);
    f.at(CLOSE);
    f.reveal(r, &a);
    f.reveal(r, &b);
    let res = f.book.finalize_reveal(&r);
    assert_eq!(res.clearing_price, usd(1.00));
    f.book.settle(&r);
    assert_eq!(f.asset.balance(&f.issuer), issuer_asset + 500 * UNIT);
    assert_eq!(f.usdc.balance(&f.issuer), 500 * UNIT);
}

#[test]
fn unrevealed_bid_is_ignored_and_fully_refunded() {
    let f = setup();
    let r = f.round(Mode::Reveal, 100);
    let a = f.bidder(r, usd(1.00), 100, 100 * UNIT);
    let b = f.bidder(r, usd(1.50), 100, 150 * UNIT);
    f.submit(r, &a);
    f.submit(r, &b);
    f.at(CLOSE);
    f.reveal(r, &a);
    // b never reveals: cannot finalize early...
    assert_eq!(f.book.try_finalize_reveal(&r), Err(Ok(se(Error::RoundOpen))));
    // ...but can after the window
    f.at(REVEAL_UNTIL);
    let res = f.book.finalize_reveal(&r);
    assert_eq!(res.alloc.get(1).unwrap(), 0);
    f.book.settle(&r);
    assert_eq!(f.usdc.balance(&b.who), 10_000 * UNIT);
    assert_eq!(f.asset.balance(&a.who), 100 * UNIT);
}

// ---------------------------------------------------------------- bid rules

#[test]
fn ineligible_bidder_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.book.set_eligible(&r, &vec![&f.env, b.who.clone()], &false);
    let enc = Bytes::new(&f.env);
    let res = f.book.try_submit_bid(&r, &b.who, &f.commit(r, &b), &b.escrow, &enc, &enc, &enc);
    assert_eq!(res, Err(Ok(se(Error::NotEligible))));
    assert!(!f.book.is_eligible(&r, &b.who));
}

#[test]
fn bid_at_close_is_refused_one_second_before_is_accepted() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let early = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    let late = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.at(CLOSE - 1);
    f.submit(r, &early);
    f.at(CLOSE);
    let enc = Bytes::new(&f.env);
    let res = f.book.try_submit_bid(&r, &late.who, &f.commit(r, &late), &late.escrow, &enc, &enc, &enc);
    assert_eq!(res, Err(Ok(se(Error::RoundClosed))));
}

#[test]
fn ninth_bid_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    for _ in 0..8 {
        let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
        f.submit(r, &b);
    }
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    let enc = Bytes::new(&f.env);
    assert_eq!(f.book.try_submit_bid(&r, &b.who, &f.commit(r, &b), &b.escrow, &enc, &enc, &enc), Err(Ok(se(Error::Full))));
}

#[test]
fn duplicate_bid_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.submit(r, &b);
    let enc = Bytes::new(&f.env);
    assert_eq!(f.book.try_submit_bid(&r, &b.who, &f.commit(r, &b), &b.escrow, &enc, &enc, &enc), Err(Ok(se(Error::DuplicateBid))));
}

#[test]
fn non_canonical_commitment_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    let enc = Bytes::new(&f.env);
    let bad = BytesN::from_array(&f.env, &[0xff; 32]);
    assert_eq!(f.book.try_submit_bid(&r, &b.who, &bad, &b.escrow, &enc, &enc, &enc), Err(Ok(se(Error::InvalidParams))));
}

#[test]
fn withdraw_only_before_close_and_refunds_escrow() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let a = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.submit(r, &a);
    f.submit(r, &b);
    f.book.withdraw_bid(&r, &a.who);
    assert_eq!(f.usdc.balance(&a.who), 10_000 * UNIT);
    assert_eq!(f.book.get_round(&r).active, 1);
    // cannot re-bid after withdrawing (slots are append-only)
    let enc = Bytes::new(&f.env);
    assert_eq!(f.book.try_submit_bid(&r, &a.who, &f.commit(r, &a), &a.escrow, &enc, &enc, &enc), Err(Ok(se(Error::DuplicateBid))));
    f.at(CLOSE);
    assert_eq!(f.book.try_withdraw_bid(&r, &b.who), Err(Ok(se(Error::RoundClosed))));
}

// ---------------------------------------------------------------- reveal rules

#[test]
fn wrong_reveal_any_field_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 20 * UNIT);
    f.submit(r, &b);
    f.at(CLOSE);
    let bk = &f.book;
    assert_eq!(bk.try_reveal(&r, &b.who, &(b.price + 1), &b.qty, &b.salt), Err(Ok(se(Error::BadReveal))));
    assert_eq!(bk.try_reveal(&r, &b.who, &b.price, &(b.qty + 1), &b.salt), Err(Ok(se(Error::BadReveal))));
    let salt2 = U256::from_u32(&f.env, 1).add(&b.salt);
    assert_eq!(bk.try_reveal(&r, &b.who, &b.price, &b.qty, &salt2), Err(Ok(se(Error::BadReveal))));
    // someone else's address: commitment is bound to the bidder
    let other = f.bidder(r, usd(1.0), 10, 20 * UNIT);
    assert_eq!(bk.try_reveal(&r, &other.who, &b.price, &b.qty, &b.salt), Err(Ok(se(Error::BidNotFound))));
    f.reveal(r, &b);
}

#[test]
fn reveal_timing_and_second_reveal() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let a = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.submit(r, &a);
    f.submit(r, &b);
    assert_eq!(f.book.try_reveal(&r, &a.who, &a.price, &a.qty, &a.salt), Err(Ok(se(Error::RoundOpen))));
    f.at(CLOSE);
    f.reveal(r, &a);
    assert_eq!(f.book.try_reveal(&r, &a.who, &a.price, &a.qty, &a.salt), Err(Ok(se(Error::AlreadyRevealed))));
    f.at(REVEAL_UNTIL);
    assert_eq!(f.book.try_reveal(&r, &b.who, &b.price, &b.qty, &b.salt), Err(Ok(se(Error::LateReveal))));
}

#[test]
fn reveal_with_too_little_escrow_is_refused() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT - 1);
    f.submit(r, &b);
    f.at(CLOSE);
    assert_eq!(f.book.try_reveal(&r, &b.who, &b.price, &b.qty, &b.salt), Err(Ok(se(Error::InsufficientEscrow))));
}

// ---------------------------------------------------------------- finalize / settle

#[test]
fn finalize_twice_is_refused_and_settle_needs_finalize() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.submit(r, &b);
    assert_eq!(f.book.try_settle(&r), Err(Ok(se(Error::NotFinalized))));
    f.at(CLOSE);
    f.reveal(r, &b);
    f.book.finalize_reveal(&r);
    assert_eq!(f.book.try_finalize_reveal(&r), Err(Ok(se(Error::AlreadyFinalized))));
    f.book.settle(&r);
    assert_eq!(f.book.try_settle(&r), Err(Ok(se(Error::AlreadySettled))));
    assert_eq!(f.book.try_claim(&r, &b.who), Err(Ok(se(Error::AlreadySettled))));
}

#[test]
fn wrong_mode_entrypoints_are_refused() {
    let f = setup();
    let rz = f.round(Mode::Zk, 1000);
    let rr = f.round(Mode::Reveal, 1000);
    f.at(CLOSE);
    let alloc = vec![&f.env, 0i128, 0, 0, 0, 0, 0, 0, 0];
    assert_eq!(f.book.try_finalize(&rr, &0, &alloc, &Bytes::new(&f.env)), Err(Ok(se(Error::WrongMode))));
    assert_eq!(f.book.try_finalize_reveal(&rz), Err(Ok(se(Error::WrongMode))));
}

#[test]
fn claim_before_settle_then_settle_skips_claimed_bidder() {
    let f = setup();
    let r = f.round(Mode::Reveal, 100);
    let a = f.bidder(r, usd(1.0), 60, 100 * UNIT);
    let b = f.bidder(r, usd(1.1), 60, 100 * UNIT);
    f.submit(r, &a);
    f.submit(r, &b);
    f.at(CLOSE);
    f.reveal(r, &a);
    f.reveal(r, &b);
    let res = f.book.finalize_reveal(&r); // p* = 1.00, b 60, a 40
    assert_eq!(res.alloc, vec![&f.env, 40, 60, 0, 0, 0, 0, 0, 0]);
    f.book.claim(&r, &a.who);
    assert_eq!(f.asset.balance(&a.who), 40 * UNIT);
    assert_eq!(f.usdc.balance(&a.who), 10_000 * UNIT - 40 * UNIT);
    f.book.settle(&r);
    assert_eq!(f.asset.balance(&a.who), 40 * UNIT); // not paid twice
    assert_eq!(f.asset.balance(&b.who), 60 * UNIT);
    assert_eq!(f.usdc.balance(&f.issuer), 100 * UNIT);
    assert_eq!(f.usdc.balance(&f.book.address), 0);
}

#[test]
fn cancel_expired_refunds_everyone_and_returns_asset() {
    let f = setup();
    let issuer_asset = f.asset.balance(&f.issuer);
    let r = f.round(Mode::Zk, 1000);
    let bids: std::vec::Vec<B> = (0..3).map(|i| f.bidder(r, usd(1.0), 10 + i, 50 * UNIT)).collect();
    for b in &bids {
        f.submit(r, b);
    }
    f.at(SETTLE_BY - 1);
    assert_eq!(f.book.try_cancel_expired(&r), Err(Ok(se(Error::NotExpired))));
    f.at(SETTLE_BY);
    let alloc = vec![&f.env, 0i128, 0, 0, 0, 0, 0, 0, 0];
    assert_eq!(f.book.try_finalize(&r, &0, &alloc, &Bytes::new(&f.env)), Err(Ok(se(Error::Expired))));
    f.book.cancel_expired(&r);
    for b in &bids {
        assert_eq!(f.usdc.balance(&b.who), 10_000 * UNIT);
    }
    assert_eq!(f.asset.balance(&f.issuer), issuer_asset);
    assert_eq!(f.book.get_round(&r).status, Status::Cancelled);
    assert_eq!(f.book.try_cancel_expired(&r), Err(Ok(se(Error::AlreadyFinalized))));
}

#[test]
fn create_round_validates_parameters() {
    let f = setup();
    let a = &f.asset.address;
    let bk = &f.book;
    let i = &f.issuer;
    assert_eq!(bk.try_create_round(i, a, &0, &1, &CLOSE, &REVEAL_UNTIL, &SETTLE_BY, &Mode::Zk), Err(Ok(se(Error::InvalidParams))));
    assert_eq!(bk.try_create_round(i, a, &(1 << 40), &1, &CLOSE, &REVEAL_UNTIL, &SETTLE_BY, &Mode::Zk), Err(Ok(se(Error::InvalidParams))));
    assert_eq!(bk.try_create_round(i, a, &10, &1, &T0, &REVEAL_UNTIL, &SETTLE_BY, &Mode::Zk), Err(Ok(se(Error::InvalidParams))));
    assert_eq!(bk.try_create_round(i, a, &10, &1, &CLOSE, &(CLOSE - 1), &SETTLE_BY, &Mode::Zk), Err(Ok(se(Error::InvalidParams))));
    assert_eq!(bk.try_create_round(i, a, &10, &1, &CLOSE, &REVEAL_UNTIL, &REVEAL_UNTIL, &Mode::Zk), Err(Ok(se(Error::InvalidParams))));
}

// ---------------------------------------------------------------- zk mode wiring

#[test]
fn zk_submit_passes_contract_built_public_inputs_and_rejects_bad_proof() {
    let f = setup();
    let r = f.round(Mode::Zk, 1000);
    let b = f.bidder(r, usd(1.0), 10, 12 * UNIT);
    f.submit(r, &b);
    let last = f.vbid.last();
    assert_eq!(last.len(), 20);
    let c = f.commit(r, &b);
    assert_eq!(last.get(0).unwrap(), crypto::to_u256(&f.env, &c));
    assert_eq!(last.get(1).unwrap(), U256::from_u32(&f.env, r));
    assert_eq!(last.get(2).unwrap(), crypto::addr_field(&f.env, &b.who));
    assert_eq!(last.get(3).unwrap(), U256::from_u128(&f.env, b.escrow as u128));
    assert_eq!(last.get(4).unwrap(), U256::from_u128(&f.env, usd(0.95) as u128));
    assert_eq!(last.get(5).unwrap(), U256::from_u32(&f.env, 1000));
    // settler key x, y, auditor key x, y, then the two ciphertexts (5 elements each)
    assert_eq!(last.get(6).unwrap(), U256::from_be_bytes(&f.env, &Bytes::from_array(&f.env, &[1u8; 32])));
    assert_eq!(last.get(9).unwrap(), U256::from_be_bytes(&f.env, &Bytes::from_array(&f.env, &[2u8; 32])));
    for i in 10..20 {
        assert_eq!(last.get(i).unwrap(), U256::from_be_bytes(&f.env, &Bytes::from_array(&f.env, &[7u8; 32])));
    }

    // a ciphertext of the wrong length or with an element >= r is refused before the verifier
    let b3 = f.bidder(r, usd(1.0), 10, 12 * UNIT);
    let short = Bytes::from_array(&f.env, &[7u8; 96]);
    let fat = Bytes::from_array(&f.env, &[0xffu8; 160]);
    let none = Bytes::new(&f.env);
    assert_eq!(f.book.try_submit_bid(&r, &b3.who, &f.commit(r, &b3), &b3.escrow, &none, &short, &short), Err(Ok(se(Error::InvalidParams))));
    assert_eq!(f.book.try_submit_bid(&r, &b3.who, &f.commit(r, &b3), &b3.escrow, &none, &fat, &fat), Err(Ok(se(Error::InvalidParams))));

    f.vbid.set_ok(&false);
    let b2 = f.bidder(r, usd(1.0), 10, 12 * UNIT);
    let enc = Bytes::from_array(&f.env, &[7u8; 160]);
    assert_eq!(f.book.try_submit_bid(&r, &b2.who, &f.commit(r, &b2), &b2.escrow, &Bytes::new(&f.env), &enc, &enc), Err(Ok(se(Error::BadProof))));
    // nothing moved
    assert_eq!(f.usdc.balance(&b2.who), 10_000 * UNIT);
}

#[test]
fn zk_finalize_builds_28_public_inputs_and_rejects_bad_proof() {
    let f = setup();
    let r = f.round(Mode::Zk, 1000);
    let bids = f.story(r);
    f.book.withdraw_bid(&r, &bids[7].who); // slot 7 inactive
    let alloc = vec![&f.env, 300i128, 250, 300, 150, 0, 0, 0, 0];
    let proof = Bytes::from_array(&f.env, &[0u8; 256]);
    assert_eq!(f.book.try_finalize(&r, &usd(0.99), &alloc, &proof), Err(Ok(se(Error::RoundOpen))));
    f.at(CLOSE);

    f.vclear.set_ok(&false);
    assert_eq!(f.book.try_finalize(&r, &usd(0.99), &alloc, &proof), Err(Ok(se(Error::BadProof))));
    f.vclear.set_ok(&true);
    // alloc that would overdraw an escrow is refused before the verifier even runs
    let greedy = vec![&f.env, 1000i128, 0, 0, 0, 0, 0, 0, 0];
    assert_eq!(f.book.try_finalize(&r, &usd(0.99), &greedy, &proof), Err(Ok(se(Error::InsufficientEscrow))));

    let res = f.book.finalize(&r, &usd(0.99), &alloc, &proof);
    assert_eq!(res.sold, 1000);
    let pi = f.vclear.last();
    assert_eq!(pi.len(), 28);
    let one = U256::from_u32(&f.env, 1);
    let zero = U256::from_u32(&f.env, 0);
    assert_eq!(pi.get(0).unwrap(), U256::from_u32(&f.env, r));
    assert_eq!(pi.get(1).unwrap(), U256::from_u32(&f.env, 1000));
    for s in 0..7 {
        assert_eq!(pi.get(3 + s).unwrap(), one);
        assert_eq!(pi.get(11 + s).unwrap(), crypto::to_u256(&f.env, &f.commit(r, &bids[s as usize])));
    }
    assert_eq!(pi.get(10).unwrap(), zero); // active[7]
    assert_eq!(pi.get(18).unwrap(), zero); // C[7]
    assert_eq!(pi.get(19).unwrap(), U256::from_u128(&f.env, usd(0.99) as u128));
    assert_eq!(pi.get(23).unwrap(), U256::from_u32(&f.env, 150));
    assert_eq!(f.book.try_finalize(&r, &usd(0.99), &alloc, &proof), Err(Ok(se(Error::AlreadyFinalized))));

    f.book.settle(&r);
    assert_eq!(f.usdc.balance(&f.issuer), 990 * UNIT);
    assert_eq!(f.usdc.balance(&f.book.address), 0);
}

// ---------------------------------------------------------------- storage TTL

#[test]
fn ttl_covers_settle_by_plus_grace() {
    let f = setup();
    let r = f.round(Mode::Reveal, 1000);
    let b = f.bidder(r, usd(1.0), 10, 10 * UNIT);
    f.submit(r, &b);
    // Seconds from now until settle_by + 7 days, in (conservative 5 s) ledgers.
    let need = ((SETTLE_BY + 7 * 86_400 - T0) / 5) as u32;
    let ttl_of = |k: DataKey| f.env.as_contract(&f.book.address, || f.env.storage().persistent().get_ttl(&k));
    assert!(ttl_of(DataKey::Round(r)) >= need);
    assert!(ttl_of(DataKey::Bid(r, 0)) >= need);

    // Jump far ahead in sequence (but still before settle_by in time) and write again:
    // the entry is re-extended from the new ledger.
    f.env.ledger().with_mut(|l| l.sequence_number += 50_000);
    assert!(ttl_of(DataKey::Round(r)) < need);
    f.at(CLOSE);
    f.reveal(r, &b);
    assert!(ttl_of(DataKey::Bid(r, 0)) >= ((SETTLE_BY + 7 * 86_400 - CLOSE) / 5) as u32);
}
