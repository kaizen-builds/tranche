pragma circom 2.1.6;

// Tranche: bid validity, proven in the investor's browser.
//
// Proves that a sealed bid commitment opens to (price, qty, salt) for this bidder
// and round, and that the hidden bid is valid and fully covered by its escrow,
// without revealing price or quantity.
//
// Public inputs are rebuilt by the contract from storage and the authenticated
// bidder; their order below is the order the verifier expects.

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

template BidValidity() {
    // ---- public (declaration order == public signal order)
    signal input commitment;
    signal input round_id;
    signal input addr_field;
    signal input escrow;
    signal input reserve;
    signal input supply;
    // ---- private
    signal input price;
    signal input qty;
    signal input salt;

    // Range checks: every compared value must fit the comparator width.
    component rPrice = Num2Bits(40);   rPrice.in <== price;
    component rQty = Num2Bits(40);     rQty.in <== qty;
    component rReserve = Num2Bits(40); rReserve.in <== reserve;
    component rSupply = Num2Bits(40);  rSupply.in <== supply;
    component rEscrow = Num2Bits(81);  rEscrow.in <== escrow;

    // C = Poseidon(price, qty, salt, addr_field, round_id)
    component h = Poseidon(5);
    h.inputs[0] <== price;
    h.inputs[1] <== qty;
    h.inputs[2] <== salt;
    h.inputs[3] <== addr_field;
    h.inputs[4] <== round_id;
    h.out === commitment;

    // price >= reserve
    component priceOk = GreaterEqThan(40);
    priceOk.in[0] <== price;
    priceOk.in[1] <== reserve;
    priceOk.out === 1;

    // 1 <= qty <= supply
    component qtyPos = IsZero();
    qtyPos.in <== qty;
    qtyPos.out === 0;
    component qtyOk = LessEqThan(40);
    qtyOk.in[0] <== qty;
    qtyOk.in[1] <== supply;
    qtyOk.out === 1;

    // price * qty <= escrow  (product < 2^80)
    signal cost;
    cost <== price * qty;
    component covered = LessEqThan(81);
    covered.in[0] <== cost;
    covered.in[1] <== escrow;
    covered.out === 1;
}

component main {public [commitment, round_id, addr_field, escrow, reserve, supply]} = BidValidity();
