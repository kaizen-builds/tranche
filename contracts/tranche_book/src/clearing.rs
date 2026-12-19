//! The Tranche clearing rule. Mirrors `packages/clearing/src/index.ts` and
//! `circuits/clear.circom`; all three are tested against `vectors/clearing.json`.
//!
//! Units: `qty` in whole asset units, `price` in USDC base units per whole unit.

pub const N_SLOTS: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BidIn {
    pub price: i128,
    pub qty: i128,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Clearing {
    /// 0 when there is no valid bid.
    pub clearing_price: i128,
    pub alloc: [i128; N_SLOTS],
    pub sold: i128,
}

fn is_valid(b: &Option<BidIn>, supply: i128, reserve: i128) -> Option<BidIn> {
    match b {
        Some(b) if b.price >= reserve && b.qty >= 1 && b.qty <= supply => Some(*b),
        _ => None,
    }
}

/// Compute the uniform clearing price and the per-slot allocation.
pub fn clear(supply: i128, reserve: i128, bids: &[Option<BidIn>; N_SLOTS]) -> Clearing {
    let mut valid = [None; N_SLOTS];
    let mut total: i128 = 0;
    let mut min_price: Option<i128> = None;
    for i in 0..N_SLOTS {
        valid[i] = is_valid(&bids[i], supply, reserve);
        if let Some(b) = valid[i] {
            total += b.qty;
            min_price = Some(match min_price {
                Some(m) if m <= b.price => m,
                _ => b.price,
            });
        }
    }
    let mut alloc = [0i128; N_SLOTS];

    let Some(min_price) = min_price else {
        return Clearing { clearing_price: 0, alloc, sold: 0 };
    };

    // Undersubscribed: everyone filled at the lowest valid price.
    if total <= supply {
        for i in 0..N_SLOTS {
            if let Some(b) = valid[i] {
                alloc[i] = b.qty;
            }
        }
        return Clearing { clearing_price: min_price, alloc, sold: total };
    }

    // Highest bid price p with demand(price >= p) >= supply.
    let mut p_star: i128 = 0;
    for b in valid.iter().flatten() {
        if b.price <= p_star {
            continue;
        }
        let demand_ge: i128 = valid.iter().flatten().filter(|c| c.price >= b.price).map(|c| c.qty).sum();
        if demand_ge >= supply {
            p_star = b.price;
        }
    }

    let mut remaining = supply;
    for i in 0..N_SLOTS {
        if let Some(b) = valid[i] {
            if b.price > p_star {
                alloc[i] = b.qty;
                remaining -= b.qty;
            }
        }
    }
    // Ties at p* share the remainder in slot order.
    for i in 0..N_SLOTS {
        if let Some(b) = valid[i] {
            if b.price == p_star {
                let take = if b.qty < remaining { b.qty } else { remaining };
                alloc[i] = take;
                remaining -= take;
            }
        }
    }
    Clearing { clearing_price: p_star, alloc, sold: supply }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use std::string::String;

    fn parse(v: &serde_json::Value) -> i128 {
        v.as_str().unwrap().parse().unwrap()
    }

    #[test]
    fn shared_vectors() {
        check(include_str!("../../../vectors/clearing.json"), 10);
    }

    /// Property test across implementations: random books cleared by the TS rule.
    #[test]
    fn random_vectors_match_ts() {
        check(include_str!("../../../vectors/clearing-random.json"), 1000);
    }

    fn check(raw: &str, min_cases: usize) {
        let doc: serde_json::Value = serde_json::from_str(raw).unwrap();
        let cases = doc["cases"].as_array().unwrap();
        assert!(cases.len() >= min_cases);
        for (n, c) in cases.iter().enumerate() {
            let name: String = c["name"].as_str().map(String::from).unwrap_or_else(|| std::format!("random #{n}"));
            let mut bids = [None; N_SLOTS];
            for (i, b) in c["bids"].as_array().unwrap().iter().enumerate() {
                if !b.is_null() {
                    bids[i] = Some(BidIn { price: parse(&b["price"]), qty: parse(&b["qty"]) });
                }
            }
            let r = clear(parse(&c["supply"]), parse(&c["reserve"]), &bids);
            let e = &c["expected"];
            assert_eq!(r.clearing_price, parse(&e["clearingPrice"]), "{name}: price");
            for i in 0..N_SLOTS {
                assert_eq!(r.alloc[i], parse(&e["alloc"][i]), "{name}: alloc[{i}]");
            }
            assert_eq!(r.sold, parse(&e["sold"]), "{name}: sold");
        }
    }
}
