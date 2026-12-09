import test from "node:test";
import assert from "node:assert/strict";
import { balance, validateMovement, type Movement } from "../src/lib/stock";

const opening: Movement = {
  id: "opening",
  productId: "thinner",
  unit: "LTR",
  type: "Opening balance",
  quantity: "0.300001",
  note: "",
  recordedAt: "2026-12-07T08:00:00Z",
};

test("local stock preserves decimal quantities and isolates products", () => {
  const dispatch: Movement = {
    ...opening,
    id: "out",
    type: "Dispatch",
    quantity: "0.1",
  };
  validateMovement([], opening);
  validateMovement([opening], dispatch);
  assert.equal(
    balance(
      [opening, dispatch, { ...opening, productId: "other" }],
      "thinner",
    ).toFixed(),
    "0.200001",
  );
  assert.equal(balance([opening, dispatch], "unknown").toFixed(), "0");
});

test("stock rejects negatives, incompatible units, duplicate openings and unexplained adjustments", () => {
  assert.throws(
    () =>
      validateMovement([opening], {
        ...opening,
        type: "Dispatch",
        quantity: "0.31",
      }),
    /negative/,
  );
  assert.throws(
    () =>
      validateMovement([opening], { ...opening, type: "Receipt", unit: "KG" }),
    /original stock unit/,
  );
  assert.throws(() => validateMovement([opening], opening), /first movement/);
  assert.throws(
    () =>
      validateMovement([opening], { ...opening, type: "Increase adjustment" }),
    /reason/,
  );
  assert.throws(
    () => validateMovement([], { ...opening, quantity: "0.0000001" }),
    /six decimal/,
  );
});
