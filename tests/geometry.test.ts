import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { geometry } from "../apps/client/art/geometry";
import { cars } from "../packages/game-data";

test("vehicle strips match the metric grid and deployed copies", () => {
  assert.equal(new Set(geometry.map((s) => s.model)).size, cars.length);
  for (const spec of geometry) {
    const { model, columns, rows, layers, height, len, span } = spec;
    const strip = readFileSync(`assets/vehicles/${model}.png`);
    assert.equal(strip.readUInt32BE(16), columns * layers, model + " width");
    assert.equal(strip.readUInt32BE(20), rows, model + " length");
    assert.ok(
      strip.equals(readFileSync(`apps/client/public/${model}.png`)),
      model,
    );
    const unit = height / layers;
    assert.ok(Math.abs(columns - span / unit) <= 0.5, model);
    assert.ok(Math.abs(rows - len / unit) <= 0.5, model);
    assert.ok(
      spec.rear * len > spec.radius && (1 - spec.front) * len > spec.radius,
      model,
    );
    assert.ok(spec.rear < 0.5 && spec.front > 0.5, model);
  }
});
