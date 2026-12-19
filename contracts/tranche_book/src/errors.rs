use soroban_sdk::contracterror;

/// Stable error codes. Never renumber: clients match on these values.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotEligible = 1,
    RoundClosed = 2,
    RoundOpen = 3,
    Full = 4,
    DuplicateBid = 5,
    BadProof = 6,
    AlreadyFinalized = 7,
    NotFinalized = 8,
    Expired = 9,
    WrongMode = 10,
    BadReveal = 11,
    LateReveal = 12,
    InsufficientEscrow = 13,
    // Additions beyond the brief's list (see docs/decisions.md).
    RoundNotFound = 14,
    BidNotFound = 15,
    InvalidParams = 16,
    AlreadySettled = 17,
    NotExpired = 18,
    AlreadyRevealed = 19,
}
