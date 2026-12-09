import { exclusive, read, write } from "./mobile/store";
import Decimal from "decimal.js";
import { parseAmount } from "./invoice-totals";

export const movementTypes = [
  "Opening balance",
  "Receipt",
  "Dispatch",
  "Increase adjustment",
  "Decrease adjustment",
] as const;
export type MovementType = (typeof movementTypes)[number];
export type Movement = {
  id: string;
  productId: string;
  unit: string;
  type: MovementType;
  quantity: string;
  note: string;
  recordedAt: string;
};
const key = "offline-billing:portfolio:v1:stock";
const StockQuantity = Decimal.clone({ precision: 40 });

export function readMovements(): Movement[] {
  return JSON.parse(read(key) ?? "[]");
}

function signed(movement: Movement) {
  const amount = new StockQuantity(movement.quantity);
  return movement.type === "Dispatch" || movement.type === "Decrease adjustment"
    ? amount.negated()
    : amount;
}

export function balance(movements: Movement[], productId: string) {
  return movements
    .filter((m) => m.productId === productId)
    .reduce(
      (total, movement) => total.plus(signed(movement)),
      new StockQuantity(0),
    );
}

export function validateMovement(movements: Movement[], movement: Movement) {
  const amount = parseAmount(movement.quantity, 6);
  if (!amount?.gt(0))
    throw Error("Enter a positive quantity with up to six decimal places.");
  if (!movementTypes.includes(movement.type))
    throw Error("Select a movement type.");
  if (!movement.unit)
    throw Error("Set the product unit before recording stock.");
  if (movement.type.includes("adjustment") && !movement.note.trim())
    throw Error("Enter a reason for the adjustment.");
  const prior = movements.filter((m) => m.productId === movement.productId);
  if (prior.some((m) => m.unit !== movement.unit))
    throw Error("Stock movements must use the product's original stock unit.");
  if (movement.type === "Opening balance" && prior.length)
    throw Error("An opening balance can only be the first movement.");
  if (balance(prior, movement.productId).plus(signed(movement)).lt(0))
    throw Error("This movement would make stock negative.");
}

// Serialize local writes across tabs so dispatches are checked against the latest balance.
export async function withStockLock<T>(action: () => T): Promise<T> {
  return exclusive("stock", action);
}

export function appendMovement(movement: Movement) {
  const movements = readMovements();
  validateMovement(movements, movement);
  return write(key, JSON.stringify([...movements, movement]));
}
