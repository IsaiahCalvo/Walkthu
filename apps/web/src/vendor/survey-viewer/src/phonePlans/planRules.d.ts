export type PhoneApp = "survey" | "walkthru";
export type PhoneStore = {
  call(method: string, args?: Record<string, unknown>): Promise<Record<string, unknown>>;
  onChange(listener: () => void): () => void;
};
export type PlansApi = {
  invoke(name: string, body: unknown): Promise<Record<string, unknown>>;
  portal(): Promise<string>;
};
export function productIds(app: PhoneApp): string[];
export function plansApi(supabase: { functions: { invoke(name: string, options: { body: never }): Promise<unknown> } }, portal: () => Promise<string>): PlansApi;
export function followPhoneStore(options: {
  app: PhoneApp;
  store: PhoneStore;
  api: PlansApi;
  onPlan?: () => void;
  onOpen: (open: boolean) => void;
}): () => void;
