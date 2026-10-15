export type TableTabTarget =
  | { kind: "cell"; row: number; column: number }
  | { kind: "append-row"; row: number; column: number }
  | { kind: "leave" }
  | { kind: "invalid" };

/** Native model coordinates, independent of virtualized cell markup. */
export function tableTabTarget(rows: number, columns: number, row: number, column: number, backward: boolean): TableTabTarget {
  if (![rows,columns,row,column].every(Number.isInteger) || rows<1 || columns<1 || rows>1000 || columns>1000 || rows*columns>100_000 || row<0 || row>=rows || column<0 || column>=columns) return {kind:"invalid"};
  const next=row*columns+column+(backward ? -1 : 1);
  if(next<0)return {kind:"leave"};
  if(next>=rows*columns)return rows<1000 && (rows+1)*columns<=100_000 ? {kind:"append-row",row:rows,column:0} : {kind:"leave"};
  return {kind:"cell",row:Math.floor(next/columns),column:next%columns};
}
