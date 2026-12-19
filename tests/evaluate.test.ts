import assert from "node:assert/strict";
import test from "node:test";
import { FIXTURES, evaluationPasses, runEvaluation } from "../src/evaluate.ts";

test("evaluation covers at least ten labeled transcripts", () => {
  assert.ok(FIXTURES.length >= 10);
  const result = runEvaluation();
  assert.equal(result.fixtures, FIXTURES.length);
  assert.ok(result.expectedActions >= 20);
});

test("evaluation gates pass on the labeled set", () => {
  const result = runEvaluation();
  assert.equal(evaluationPasses(result), true);
  assert.ok(result.actionPrecision >= 0.9);
  assert.ok(result.actionRecall >= 0.9);
  assert.ok(result.ownerAccuracy >= 0.9);
  assert.ok(result.dateAccuracy >= 0.9);
  assert.equal(result.citationCoverage, 1);
});

test("conflict fixtures are detected", () => {
  const conflictFixtures = FIXTURES.filter((fixture) => fixture.conflicts > 0);
  assert.ok(conflictFixtures.length >= 2);
  const result = runEvaluation(conflictFixtures);
  assert.equal(result.conflictRecall, 1);
});
