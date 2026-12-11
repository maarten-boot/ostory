// F-14: elkjs (EPL-2.0) is not shipped. Mermaid's `layout: elk` gets this stub and fails with a clear message.
export default class ELK {
  layout(): Promise<never> {
    return Promise.reject(new Error("ELK layout is not available in Ost-ory (use the default layout)"));
  }
}
