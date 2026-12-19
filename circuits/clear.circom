pragma circom 2.1.6;

// Tranche: clearing proof, produced by the settler.
//
// Proves that (p_star, alloc[8]) is THE result of the Tranche clearing rule
// (README "How it works"; same rule as packages/clearing and the Rust contract)
// over the hidden bids that open the on-chain commitments C[8]. Verification
// needs no sorting: every slot is compared with p_star directly.
//
//   valid_i  = active_i && price_i >= reserve && 1 <= qty_i <= supply
//   under    = sum(valid_i * qty_i) <= supply
//   under:     alloc_i = valid_i * qty_i,  p_star = min valid price (0 if none)
//   otherwise: demand(> p_star) < supply <= demand(>= p_star)
//              alloc_i = qty_i above p_star, 0 below, and bids AT p_star share
//              supply - demand(> p_star) in slot order (running remainder)

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

template Clear(N) {
    // ---- public (declaration order == public signal order; the contract builds the same list)
    signal input round_id;
    signal input supply;
    signal input reserve;
    signal input active[N];
    signal input C[N];
    signal input p_star;
    signal input alloc[N];
    // ---- private
    signal input price[N];
    signal input qty[N];
    signal input salt[N];
    signal input addr[N];

    var W = 44; // comparator width for sums of up to 8 values < 2^40

    component rSupply = Num2Bits(40);  rSupply.in <== supply;
    component rReserve = Num2Bits(40); rReserve.in <== reserve;
    component rP = Num2Bits(40);       rP.in <== p_star;

    component rPrice[N];
    component rQty[N];
    component h[N];
    component geRes[N];
    component qZero[N];
    component leSup[N];
    component gtP[N];
    component eqP[N];

    signal valid[N];
    signal v1[N];
    signal v2[N];
    signal vgt[N];
    signal veq[N];
    signal vlt[N];
    signal gtQty[N];
    signal eqQty[N];
    signal validQty[N];

    var demandGt = 0;
    var demandEq = 0;
    var total = 0;
    var nEq = 0;
    var nLt = 0;

    for (var i = 0; i < N; i++) {
        active[i] * (1 - active[i]) === 0;

        rPrice[i] = Num2Bits(40); rPrice[i].in <== price[i];
        rQty[i] = Num2Bits(40);   rQty[i].in <== qty[i];

        // An active slot must open its on-chain commitment.
        h[i] = Poseidon(5);
        h[i].inputs[0] <== price[i];
        h[i].inputs[1] <== qty[i];
        h[i].inputs[2] <== salt[i];
        h[i].inputs[3] <== addr[i];
        h[i].inputs[4] <== round_id;
        (h[i].out - C[i]) * active[i] === 0;

        // Validity, as in the shared rule.
        geRes[i] = GreaterEqThan(40); geRes[i].in[0] <== price[i]; geRes[i].in[1] <== reserve;
        qZero[i] = IsZero();          qZero[i].in <== qty[i];
        leSup[i] = LessEqThan(40);    leSup[i].in[0] <== qty[i]; leSup[i].in[1] <== supply;
        v1[i] <== active[i] * geRes[i].out;
        v2[i] <== v1[i] * (1 - qZero[i].out);
        valid[i] <== v2[i] * leSup[i].out;

        // Position relative to p_star.
        gtP[i] = GreaterThan(40); gtP[i].in[0] <== price[i]; gtP[i].in[1] <== p_star;
        eqP[i] = IsEqual();       eqP[i].in[0] <== price[i]; eqP[i].in[1] <== p_star;
        vgt[i] <== valid[i] * gtP[i].out;
        veq[i] <== valid[i] * eqP[i].out;
        vlt[i] <== valid[i] - vgt[i] - veq[i];

        gtQty[i] <== vgt[i] * qty[i];
        eqQty[i] <== veq[i] * qty[i];
        validQty[i] <== valid[i] * qty[i];

        demandGt += gtQty[i];
        demandEq += eqQty[i];
        total += validQty[i];
        nEq += veq[i];
        nLt += vlt[i];
    }

    // ---- which branch of the rule applies
    component isUnder = LessEqThan(W);
    isUnder.in[0] <== total;
    isUnder.in[1] <== supply;
    signal under <== isUnder.out;
    signal over <== 1 - under;

    component noneValid = IsZero();
    noneValid.in <== total;
    signal anyValid <== 1 - noneValid.out;

    component noEq = IsZero();
    noEq.in <== nEq;

    // ---- oversubscribed: demand(> p*) < supply <= demand(>= p*)
    component gtBelowS = LessThan(W);
    gtBelowS.in[0] <== demandGt;
    gtBelowS.in[1] <== supply;
    over * (1 - gtBelowS.out) === 0;

    component geReachesS = GreaterEqThan(W);
    geReachesS.in[0] <== demandGt + demandEq;
    geReachesS.in[1] <== supply;
    over * (1 - geReachesS.out) === 0;

    // ---- undersubscribed: p* is the lowest valid price, or 0 when nothing is valid
    signal underAny <== under * anyValid;
    underAny * nLt === 0;          // no valid bid strictly below p*
    underAny * noEq.out === 0;     // some valid bid exactly at p*
    signal underNone <== under * noneValid.out;
    underNone * p_star === 0;

    // ---- ties at p*: slot-order fill with a running remainder
    // In the undersubscribed branch demandGt <= total <= supply, so rem >= 0 there too.
    signal rem[N + 1];
    signal take[N];
    signal minQR[N];
    signal minA[N];
    component qLtR[N];
    rem[0] <== supply - demandGt;
    for (var i = 0; i < N; i++) {
        qLtR[i] = LessThan(W);
        qLtR[i].in[0] <== qty[i];
        qLtR[i].in[1] <== rem[i];
        // min(qty, rem) = rem + c * (qty - rem)
        minA[i] <== qLtR[i].out * (qty[i] - rem[i]);
        minQR[i] <== rem[i] + minA[i];
        take[i] <== veq[i] * minQR[i];
        rem[i + 1] <== rem[i] - take[i];
    }

    // ---- the claimed allocation is exactly the rule's allocation
    signal overAlloc[N];
    signal pick[N];
    for (var i = 0; i < N; i++) {
        overAlloc[i] <== gtQty[i] + take[i];
        // alloc = under ? validQty : overAlloc
        pick[i] <== under * (validQty[i] - overAlloc[i]);
        alloc[i] === overAlloc[i] + pick[i];
    }
}

component main {public [round_id, supply, reserve, active, C, p_star, alloc]} = Clear(8);
