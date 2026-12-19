#![no_std]
//! # tranche_book
//!
//! Confidential book-building for a tokenized real-world-asset tranche.
//! See the repository README for the protocol and `docs/decisions.md` for design notes.

pub mod clearing;
pub mod crypto;
mod contract;
mod errors;
mod events;
mod storage;
mod types;

pub use contract::{TrancheBook, TrancheBookClient};
pub use errors::Error;
pub use types::*;

#[cfg(test)]
mod test;
