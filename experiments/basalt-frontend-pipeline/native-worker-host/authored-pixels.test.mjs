// SPDX-License-Identifier: MIT
import test from'node:test';import assert from'node:assert/strict';import{authoredPixels}from'./authored-pixels.mjs';
test('browser Uint8/Base64 adapter equals original Node fixture for all four rasters',()=>{for(const[w,h]of[[160,120],[240,240]])for(const n of[1,2]){const expected=Buffer.alloc(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)expected[y*w+x]=((Math.floor((x+n)/5)^Math.floor(y/5))*71+x*13+y*23)&255;assert.equal(authoredPixels(w,h,n),expected.toString('base64'));}});
