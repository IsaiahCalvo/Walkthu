type Result = { data: unknown; error: unknown };
export type QueryFixtures = Record<string, Result | ((columns: string) => Result)>;

export function query(tables: QueryFixtures, table: string) {
  const filters: ((row: Record<string, unknown>) => boolean)[] = [];
  let columns = "";
  let bounds: [number, number] | undefined;
  const answer = (): Result => {
    const entry = tables[table];
    const result = typeof entry === "function" ? entry(columns) : (entry ?? { data: [], error: null });
    if (result.error || result.data == null) return result;
    const matches = (row: Record<string, unknown>) => filters.every((filter) => filter(row));
    const data = Array.isArray(result.data)
      ? result.data.filter(matches).slice(bounds?.[0], bounds?.[1])
      : (matches(result.data as Record<string, unknown>) ? result.data : null);
    return { ...result, data };
  };
  const chain = {
    select: (picked: string) => ((columns = picked), chain),
    eq: () => chain,
    is: (column: string, value: null | boolean) => {
      filters.push((row) => (row[column] ?? null) === value);
      return chain;
    },
    not: (column: string, operator: string, value: null | boolean) => {
      if (operator !== "is") throw new Error(`Unsupported test filter: not.${operator}`);
      filters.push((row) => (row[column] ?? null) !== value);
      return chain;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return chain;
    },
    order: () => chain,
    range: (from: number, to: number) => ((bounds = [from, to + 1]), chain),
    maybeSingle: async () => answer(),
    then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(answer()).then(resolve, reject),
  };
  return chain;
}
