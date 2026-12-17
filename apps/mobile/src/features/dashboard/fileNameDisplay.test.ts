// Survey's middle cut, pinned by Survey's own #1845 tests, so a long name
// keeps the same visible end on Walkthru's phone as on Survey's.
import assert from "node:assert/strict";
import { it } from "vitest";
import { splitFileNameMiddle } from "./fileNameDisplay";

it('#1845: sibling-aware split preserves sheet codes for underscore, space, and hyphen shared prefixes', () => {
  const underscored = [
    'Pass254_Alpine_Learning_export_QA_A01_Cover_Page.pdf',
    'Pass254_Alpine_Learning_export_QA_C01_Video_System_Diagram.pdf',
    'Site Notes.pdf',
  ];
  const uC01 = splitFileNameMiddle(underscored[1], underscored);
  assert.equal(uC01.head + uC01.tail, underscored[1]);
  assert.equal(uC01.head, 'Pass254_Alpine_Learning_export_QA');
  assert.equal(uC01.tail, '_C01_Video_System_Diagram.pdf');

  const spaced = [
    'Pass254 Alpine Learning export QA A01 Cover Page.pdf',
    'Pass254 Alpine Learning export QA C01 Video System Diagram.pdf',
  ];
  const sC01 = splitFileNameMiddle(spaced[1], spaced);
  assert.equal(sC01.head + sC01.tail, spaced[1]);
  assert.equal(sC01.head, 'Pass254 Alpine Learning export QA');
  assert.equal(sC01.tail, ' C01 Video System Diagram.pdf');

  const hyphenated = [
    'Pass254-Alpine-Learning-export-QA-A01-Cover-Page.pdf',
    'Pass254-Alpine-Learning-export-QA-C01-Video-System-Diagram.pdf',
  ];
  const hC01 = splitFileNameMiddle(hyphenated[1], hyphenated);
  assert.equal(hC01.head + hC01.tail, hyphenated[1]);
  assert.equal(hC01.head, 'Pass254-Alpine-Learning-export-QA');
  assert.equal(hC01.tail, '-C01-Video-System-Diagram.pdf');

  // Unrelated short file in the same project stays unsplit.
  assert.deepEqual(splitFileNameMiddle('Site Notes.pdf', underscored), {
    head: 'Site Notes.pdf',
    tail: '',
  });
});

it('#1845: sibling-aware split disambiguates files sharing both a job prefix and trailing dash suffix', () => {
  const permitSet = [
    'Pass254 Alpine Learning export QA - A01 Cover Page - Issued for Permit.pdf',
    'Pass254 Alpine Learning export QA - B01 First Floor Plan - Issued for Permit.pdf',
    'Pass254 Alpine Learning export QA - C01 Video System Diagram - Issued for Permit.pdf',
  ];
  const results = permitSet.map((name) => splitFileNameMiddle(name, permitSet));
  for (let i = 0; i < permitSet.length; i += 1) {
    assert.equal(results[i].head + results[i].tail, permitSet[i]);
    assert.equal(results[i].head, 'Pass254 Alpine Learning export QA');
  }
  assert.equal(results[0].tail, ' - A01 Cover Page - Issued for Permit.pdf');
  assert.equal(results[1].tail, ' - B01 First Floor Plan - Issued for Permit.pdf');
  assert.equal(results[2].tail, ' - C01 Video System Diagram - Issued for Permit.pdf');
});
