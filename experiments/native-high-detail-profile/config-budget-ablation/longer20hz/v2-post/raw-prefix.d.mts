// SPDX-License-Identifier: MIT
// Declaration of the existing unchanged ordered JSONL comparison implementation.
import type { PathLike } from 'node:fs';

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject { [key: string]: JsonValue }
export interface RawPrefixRow extends JsonObject { input: JsonObject }

export interface PrefixComparison {
  status: 'completed';
  expected: number;
  exact: number;
  firstMismatch: number | null;
  passed: boolean;
  excludedFields: [
    'input.control',
    'emission/receipt steady timestamps',
    'module_instance_token',
    'owner_binding',
  ];
  contextScope: string;
}

export function normalized(row: RawPrefixRow): JsonObject;
export function lines(file: PathLike): Generator<string, void, unknown>;
export function comparePrefix(
  left: PathLike,
  right: PathLike,
  count: number,
  leftCount: number,
  rightCount: number,
): PrefixComparison;
export const COMPARISONS: [string, string, string, number, number, number][];
