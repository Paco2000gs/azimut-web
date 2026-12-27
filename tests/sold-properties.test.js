import test from 'node:test';
import assert from 'node:assert/strict';
import { availableProperties, isPropertySold } from '../src/constants/soldProperties.js';

test('archives only the Sotogrande Alto villa, preserving the rest in order', () => {
    const properties = [{id: 19}, {id: 22}, {id: 23}, {id: 122}];
    assert.deepEqual(availableProperties(properties), [properties[0], properties[2], properties[3]]);
    assert.equal(properties.length, 4);
    assert.equal(isPropertySold('22'), true);
    assert.equal(isPropertySold('122'), false);
});
