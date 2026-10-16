// SPDX-License-Identifier: MIT
// Sensitivity candidate only: preserve exact backend files, modify frontend grid once.
export function splitGrid32Files(providedFiles){
 if(!providedFiles||Object.keys(providedFiles).sort().join()!=='calibration.json,config.json'||Object.values(providedFiles).some(x=>typeof x!=='string'))throw Error('exact-provided-files');
 const calibration=JSON.parse(providedFiles['calibration.json']),config=JSON.parse(providedFiles['config.json']);
 if(calibration.value0?.intrinsics?.[0]?.camera_type!=='ds'||calibration.value0?.resolution?.[0]?.join()!=='240,240'||config.value0?.['config.optical_flow_detection_grid_size']!==40||config.value0?.['config.vio_max_iterations']!==7)throw Error('unchanged-provided-DS240-config7-grid40-base');
 const needle=/"config\.optical_flow_detection_grid_size"\s*:\s*40(?=\s*[,}])/g;if((providedFiles['config.json'].match(needle)??[]).length!==1)throw Error('exact-single-grid-field');const frontendConfig=providedFiles['config.json'].replace(needle,match=>match.replace(/40$/,'32'));
 return Object.freeze({profile:'provided-public-flow-grid32-sensitivity/v1',frontendFiles:Object.freeze({...providedFiles,'config.json':frontendConfig}),backendFiles:Object.freeze({...providedFiles}),nativeQualified:false,geometricVerification:null});
}
