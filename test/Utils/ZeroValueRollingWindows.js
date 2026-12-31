"use strict";
const assert = require('assert');
const modules = process.env.TEST_DIST === '1' ? require('../../dist/index.js') : require('../../lib/index');
const { SD, BollingerBands, CCI, FixedSizeLinkedList } = modules;

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, 'expected ' + expected + ', got ' + actual);
}

function sd(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / values.length);
}

describe('Zero values in rolling windows', function () {
  it('iterates numeric zero and the values after it, including after shifting', function () {
    const list = new FixedSizeLinkedList(3);
    assert.deepEqual(Array.from(list.iterator()), []);
    [0, 1, 2].forEach(value => list.push(value));
    assert.deepEqual(Array.from(list.iterator()), [0, 1, 2]);
    list.push(0);
    list.push(3);
    assert.deepEqual(Array.from(list.iterator()), [2, 0, 3]);
  });

  it('produces equal SD for translated windows containing zero', function () {
    const result = SD.calculate({period: 3, values: [1, 0, 2]});
    assert.equal(result.length, 1);
    near(result[0], Math.sqrt(2/3));
    near(result[0], SD.calculate({period: 3, values: [101, 100, 102]})[0]);
  });

  [[-2, 1, 1, 3, 0, -3, 0, 0, 0], [5, 6, 7, -2, 1, 1]].forEach(values => {
    it('matches each SD window in batch and stream for ' + values, function () {
      const expected = values.slice(2).map((v, i) => sd(values.slice(i, i + 3)));
      const batch = SD.calculate({period: 3, values: values.slice()});
      assert.equal(batch.length, expected.length);
      expected.forEach((value, i) => near(batch[i], value));
      const stream = new SD({period: 3, values: []});
      values.forEach((value, i) => {
        const actual = stream.nextValue(value);
        if (i < 2) assert.strictEqual(actual, undefined);
        else near(actual, expected[i - 2]);
      });
    });
  });

  [[1, 0, 2], [-2, 1, 1, 3, -1, -2], [5, 6, 7, -2, 1, 1]].forEach(values => {
    it('calculates Bollinger bands for every full window of ' + values, function () {
      const check = (actual, i) => {
        const window = values.slice(i, i + 3);
        const mean = window.reduce((a, b) => a + b, 0) / 3;
        const offset = 2 * sd(window);
        near(actual.middle, mean);
        near(actual.upper, mean + offset);
        near(actual.lower, mean - offset);
        near(actual.pb, (window[2] - (mean - offset)) / (2 * offset));
      };
      const batch = BollingerBands.calculate({period: 3, stdDev: 2, values: values.slice()});
      assert.equal(batch.length, values.length - 2);
      batch.forEach(check);
      const stream = new BollingerBands({period: 3, stdDev: 2, values: []});
      values.forEach((value, i) => {
        const actual = stream.nextValue(value);
        if (i < 2) assert.strictEqual(actual, undefined);
        else check(actual, i - 2);
      });
    });
  });

  it('includes zero typical price in CCI mean deviation', function () {
    const values = [1, 0, 2, -2];
    const batch = CCI.calculate({period: 3, high: values.slice(), low: values.slice(), close: values.slice()});
    assert.equal(batch.length, 2);
    near(batch[0], 100);
    near(batch[1], -100);
    const stream = new CCI({period: 3, high: [], low: [], close: []});
    values.forEach((value, i) => {
      const actual = stream.nextValue({high: value, low: value, close: value});
      if (i < 2) assert.strictEqual(actual, undefined);
      else near(actual, batch[i - 2]);
    });
  });
});
