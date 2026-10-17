// SPDX-License-Identifier: MIT
// Saved provided-profile config15 only; source admission remains actual independent creation.
import {copyOwned,object,need}from '../../../../packages/shared/src/indoor/basalt-geometric-quality-packet';
import {POLICY,SOFTWARE,type PolicyOptions}from '../policy';
import type {PublicContext}from '../usability';
export const EXPECTED_MAXIMUM_INDEX=15 as const;
export function config15Options(model:Readonly<{files:unknown;processing:unknown}>,admission:unknown,context:PublicContext):PolicyOptions{
 const files=object(copyOwned(model.files),'calibration.json config.json');
 need(typeof files['config.json']==='string','actual-config15-text');
 const cfg=object(JSON.parse(files['config.json']));need(cfg.value0?.['config.vio_max_iterations']===EXPECTED_MAXIMUM_INDEX,'independent-config15-declaration');
 need(context.authority==='provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1'&&(context.sourceStep===1||context.sourceStep===2),'provided-public-context-only');
 return{enabled:true,policy:POLICY,owner:context.owner,declaration:context.declaration,admission,files,processing:model.processing,software:SOFTWARE,expectedMaximumIndex:EXPECTED_MAXIMUM_INDEX,isCurrent:()=>true};
}
