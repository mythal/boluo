// quickjs-wasi reads Symbol.dispose while its classes are defined. Without it, every script error
// in older browsers would turn into a different one.
if (!Reflect.has(Symbol, 'dispose')) {
  Object.defineProperty(Symbol, 'dispose', { value: Symbol('Symbol.dispose') });
}

export {};
