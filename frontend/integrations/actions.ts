// Owned by the application. Visual publication preserves this file.
export type ActionContext = {element: HTMLElement; form: HTMLFormElement | null; data: FormData | null; event: Event; signal?: AbortSignal; item?: {key?:string;identity:string|null;collection:string;fields:Record<string,string|number|boolean>}};
export type BusinessAction = (context: ActionContext) => unknown | Promise<unknown>;
// Implement handlers here, calling your authenticated API/services.
// Never put database credentials in this client module.
export const actions: Record<string, BusinessAction> = {};
