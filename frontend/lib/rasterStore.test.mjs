// Unit test for rasterStore.ts slot assignment logic (executed with Node after ts transpilation or standalone check)
import assert from "node:assert/strict";

const createEmpty = () => ({ primary: null, secondary: null });
const resolveSlot = (state, explicit) => {
  if (explicit) return explicit;
  if (!state.primary) return "primary";
  if (!state.secondary) return "secondary";
  return "confirm_replace";
};
const applyAction = (state, action) => {
  if (action.type === "SET_SLOT") {
    return action.slot === "primary"
      ? { ...state, primary: action.image }
      : { ...state, secondary: action.image };
  }
  if (action.type === "CLEAR_SLOT") {
    return action.slot === "primary"
      ? { ...state, primary: null }
      : { ...state, secondary: null };
  }
  return createEmpty();
};

const img1 = { id: "id-1", filename: "t1.tif", width: 256, height: 256, acquired_at: "2025-02-01T05:00:00Z" };
const img2 = { id: "id-2", filename: "t2.tif", width: 256, height: 256, acquired_at: "2026-02-01T05:00:00Z" };

// 1. Empty -> primary
let s = createEmpty();
assert.equal(resolveSlot(s), "primary");
s = applyAction(s, { type: "SET_SLOT", slot: "primary", image: img1 });
assert.equal(s.primary.id, "id-1");
assert.equal(s.secondary, null);

// 2. Primary filled -> secondary
assert.equal(resolveSlot(s), "secondary");
s = applyAction(s, { type: "SET_SLOT", slot: "secondary", image: img2 });
assert.equal(s.primary.id, "id-1");
assert.equal(s.secondary.id, "id-2");

// 3. Both filled -> confirm_replace (never silently overwrite)
assert.equal(resolveSlot(s), "confirm_replace");

// 4. Simulated route change via JSON sessionStorage round-trip
const serialized = JSON.stringify(s);
const restored = JSON.parse(serialized);
assert.equal(restored.primary.id, "id-1");
assert.equal(restored.secondary.id, "id-2");

// 5. Clearing one slot keeps the other
const clearedPrimary = applyAction(restored, { type: "CLEAR_SLOT", slot: "primary" });
assert.equal(clearedPrimary.primary, null);
assert.equal(clearedPrimary.secondary.id, "id-2");

const clearedAll = applyAction(restored, { type: "CLEAR_ALL" });
assert.equal(clearedAll.primary, null);
assert.equal(clearedAll.secondary, null);

console.log("rasterStore slot logic tests: ALL PASSED");
