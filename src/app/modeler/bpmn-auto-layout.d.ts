declare module "bpmn-auto-layout" {
  /** Auto-layout a BPMN 2.0 XML document, generating missing DI (LTR). */
  export function layoutProcess(xml: string): Promise<string>;
}
