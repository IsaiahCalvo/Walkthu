// SPDX-License-Identifier: MIT
import {calibration as rasterCalibration}from'../profiles.mjs';
export const PROFILES=Object.freeze({grid40:Object.freeze({width:240,height:240,kind:'native-floor-nearest-center-full512square-div256',nativeOutputProfile:'tracking-320x240',detectionGrid:40}),grid20:Object.freeze({width:240,height:240,kind:'native-floor-nearest-center-full512square-div256',nativeOutputProfile:'tracking-320x240',detectionGrid:20})});
export const COUNTS=Object.freeze({nominal:201,prefix:101,empty:1,frozen:2});
export function calibration(original,factor){if(!PROFILES[factor])throw Error('fixed-density-factor');return rasterCalibration(original,'tracking240');}
